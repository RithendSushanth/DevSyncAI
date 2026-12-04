import { randomUUID } from "node:crypto";

import { Octokit } from "@octokit/rest";
import { Prisma } from "@prisma/client";

import { db } from "@/server/db";

import {
  detectLanguage,
  shouldIgnoreFile,
  splitCodeIntoChunks,
} from "./code-chunking";

import {
  EMBEDDING_DIMENSIONS,
  GEMINI_EMBEDDING_MODEL,
  generateEmbeddingsForTask,
  generateFileSummary,
} from "./gemini";
import { recordAuditEvent } from "./audit-logger";
import { parseGitHubRepositoryUrl } from "./github-url";
import { createServerLogger } from "./server-logger";

const MAX_REPOSITORY_FILES = 2_000;
const REPOSITORY_INDEX_CONCURRENCY = 4;
const REPOSITORY_CHUNK_INSERT_BATCH_SIZE = 500;
const INDEX_STALE_AFTER_MS = 60 * 60 * 1000;

type GitHubRepository = ReturnType<typeof parseGitHubRepositoryUrl>;

type ErrorRecord = Record<string, unknown>;

const TRANSIENT_NETWORK_ERROR_CODES = new Set([
  "ECONNRESET",
  "ETIMEDOUT",
  "ECONNREFUSED",
  "EAI_AGAIN",
  "UND_ERR_SOCKET",
]);

function isRecord(value: unknown): value is ErrorRecord {
  return value !== null && typeof value === "object";
}

function isTransientNetworkError(error: unknown) {
  if (!(error instanceof Error)) return false;
  if (error.name === "TimeoutError" || error.name === "AbortError") {
    return true;
  }
  if (error instanceof TypeError && error.message === "fetch failed") {
    return true;
  }
  const cause = isRecord(error.cause) ? error.cause : undefined;
  return (
    typeof cause?.code === "string" &&
    TRANSIENT_NETWORK_ERROR_CODES.has(cause.code)
  );
}

function getErrorHeaders(error: unknown): ErrorRecord | undefined {
  if (!isRecord(error)) return undefined;
  const response = isRecord(error.response) ? error.response : undefined;
  const candidates = [
    isRecord(response?.headers) ? response.headers : undefined,
    isRecord(error.responseHeaders) ? error.responseHeaders : undefined,
    isRecord(error.headers) ? error.headers : undefined,
  ];
  return candidates.find((candidate) => candidate !== undefined);
}

function getNestedErrors(error: unknown): unknown[] {
  if (!isRecord(error)) return [];
  const errors = Array.isArray(error.errors) ? error.errors : [];
  return [error.lastError, error.cause, ...errors].filter(
    (nested) => nested !== undefined && nested !== error,
  );
}

function getErrorStatus(error: unknown, depth = 0): number | undefined {
  if (depth > 4 || !isRecord(error)) return undefined;
  const status =
    typeof error.status === "number"
      ? error.status
      : typeof error.statusCode === "number"
        ? error.statusCode
        : undefined;
  if (status && status >= 400 && status <= 599) return status;

  const message =
    error instanceof Error && typeof error.message === "string"
      ? error.message
      : undefined;
  const statusMatches = message?.match(/\((\d{3})\)/g) ?? [];
  const messageStatus = statusMatches
    .map((match) => Number(match.slice(1, -1)))
    .reverse()
    .find((candidate) => candidate >= 400 && candidate <= 599);
  if (messageStatus) return Number(messageStatus);

  for (const nested of getNestedErrors(error)) {
    const nestedStatus = getErrorStatus(nested, depth + 1);
    if (nestedStatus) return nestedStatus;
  }
  return undefined;
}

function shouldRetry(error: unknown) {
  if (isTransientNetworkError(error)) return true;
  if (!isRecord(error)) return false;
  if (error.isRetryable === true) return true;
  if (error.isRetryable === false) return false;

  const status = getErrorStatus(error);
  if (!status) return false;
  const headers = getErrorHeaders(error);
  const retryAfter = headers && "retry-after" in headers;
  const remaining =
    headers && "x-ratelimit-remaining" in headers
      ? headers["x-ratelimit-remaining"]
      : undefined;

  return (
    status === 408 ||
    status === 429 ||
    status >= 500 ||
    (status === 403 && (retryAfter || remaining === "0"))
  );
}

function getRetryDelay(error: unknown, attempt: number): number | null {
  const headers = getErrorHeaders(error);
  const retryAfter =
    headers && "retry-after" in headers ? Number(headers["retry-after"]) : NaN;
  if (Number.isFinite(retryAfter) && retryAfter > 0) {
    const delay = retryAfter * 1000;
    return delay <= 30_000 ? delay : null;
  }
  const reset =
    headers && "x-ratelimit-reset" in headers
      ? Number(headers["x-ratelimit-reset"])
      : NaN;
  if (Number.isFinite(reset)) {
    const delay = Math.max(reset * 1000 - Date.now(), 250);
    return delay <= 30_000 ? delay : null;
  }
  const baseDelay = 250 * 2 ** (attempt - 1);
  const jitter = 0.8 + Math.random() * 0.4;
  return Math.round(baseDelay * jitter);
}

async function retryRequest<T>(
  operation: () => Promise<T>,
  description: string,
) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      return await operation();
    } catch (error) {
      if (attempt === 3 || !shouldRetry(error)) throw error;
      const delay = getRetryDelay(error, attempt);
      if (delay === null) {
        createServerLogger().warn("external.retry_skipped", {
          description,
          attempt,
          reason: "Retry-After or rate-limit reset exceeds the retry window",
        });
        throw error;
      }
      createServerLogger().warn("external.retry_scheduled", {
        description,
        attempt,
      });
      await new Promise((resolve) => setTimeout(resolve, delay));
    }
  }
  throw new Error(`Retry limit exceeded for ${description}`);
}

async function fetchRepositoryMetadata(githubUrl: string) {
  const repository = parseGitHubRepositoryUrl(githubUrl);
  const octokit = new Octokit({ auth: process.env.GITHUB_TOKEN });
  const { data } = await retryRequest(
    () =>
      octokit.repos.get({
        owner: repository.owner,
        repo: repository.repo,
      }),
    "GitHub repository metadata",
  );
  const branch = data.default_branch || "main";
  const commit = await retryRequest(
    () =>
      octokit.repos.getBranch({
        owner: repository.owner,
        repo: repository.repo,
        branch,
      }),
    "GitHub default branch",
  );

  return {
    repository,
    branch,
    commitSha: commit.data.commit.sha,
    octokit,
  };
}

async function fetchRepositoryTree(
  octokit: Octokit,
  repository: GitHubRepository,
  commitSha: string,
) {
  const { data } = await retryRequest(
    () =>
      octokit.git.getTree({
        owner: repository.owner,
        repo: repository.repo,
        tree_sha: commitSha,
        recursive: "true",
      }),
    "GitHub repository tree",
  );

  if (data.truncated) {
    throw new Error(
      "GitHub truncated this repository's file tree. Indexing was stopped to avoid reporting incomplete results.",
    );
  }

  const files = data.tree.filter(
    (entry) =>
      entry.type === "blob" &&
      entry.path &&
      entry.sha &&
      typeof entry.size === "number" &&
      !shouldIgnoreFile(entry.path, entry.size),
  );

  if (files.length > MAX_REPOSITORY_FILES) {
    throw new Error(
      `This repository has ${files.length} eligible files; the current per-index limit is ${MAX_REPOSITORY_FILES}. No files were indexed.`,
    );
  }

  return files.map((file) => ({
    path: file.path!,
    blobSha: file.sha!,
    byteSize: file.size!,
  }));
}

async function fetchBlobText(
  octokit: Octokit,
  repository: GitHubRepository,
  blobSha: string,
) {
  const { data } = await retryRequest(
    () =>
      octokit.git.getBlob({
        owner: repository.owner,
        repo: repository.repo,
        file_sha: blobSha,
      }),
    "GitHub repository file",
  );

  if (data.encoding !== "base64") {
    throw new Error(`Unsupported GitHub blob encoding: ${data.encoding}`);
  }

  const content = Buffer.from(data.content, "base64").toString("utf8");
  if (content.includes("\0")) return null;
  return content;
}

async function mapWithConcurrency<T>(
  values: T[],
  concurrency: number,
  worker: (value: T) => Promise<void>,
) {
  let nextIndex = 0;
  const workers = Array.from(
    { length: Math.min(concurrency, values.length) },
    async () => {
      while (nextIndex < values.length) {
        const index = nextIndex++;
        const value = values[index];
        if (value !== undefined) await worker(value);
      }
    },
  );
  await Promise.all(workers);
}

type StoredChunkVector = {
  chunkHash: string | null;
  embedding: string | null;
};

function parseStoredVector(value: string | null): number[] | undefined {
  if (!value || !value.startsWith("[") || !value.endsWith("]")) {
    return undefined;
  }
  const vector = value
    .slice(1, -1)
    .split(",")
    .map((component) => Number(component));
  if (
    vector.length !== EMBEDDING_DIMENSIONS ||
    vector.some((component) => !Number.isFinite(component))
  ) {
    return undefined;
  }
  return vector;
}

function buildChunkSummary(
  fileSummary: string,
  symbol: string | undefined,
  filePath: string,
  startLine: number,
  endLine: number,
) {
  return [
    fileSummary,
    symbol ? `Symbol: ${symbol}.` : "",
    `${filePath}:${startLine}-${endLine}`,
  ]
    .filter(Boolean)
    .join(" ")
    .slice(0, 2000);
}

export async function indexGithubRepo(
  projectId: string,
  githubUrl: string,
  actorUserId = "system",
) {
  const logger = createServerLogger({ projectId, jobType: "repository_index" });
  const elapsed = logger.startTimer();
  const startedAt = new Date();
  let claimed = false;
  let jobId: string | undefined;

  try {
    const staleCutoff = new Date(startedAt.getTime() - INDEX_STALE_AFTER_MS);
    const claim = await db.project.updateMany({
      where: {
        id: projectId,
        OR: [
          { indexStatus: { not: "RUNNING" } },
          { lastIndexHeartbeatAt: { lt: staleCutoff } },
          {
            AND: [
              { lastIndexHeartbeatAt: null },
              { lastIndexStartedAt: { lt: staleCutoff } },
            ],
          },
          {
            AND: [{ lastIndexHeartbeatAt: null }, { lastIndexStartedAt: null }],
          },
        ],
      },
      data: {
        indexStatus: "RUNNING",
        lastIndexStartedAt: startedAt,
        lastIndexHeartbeatAt: startedAt,
        indexError: null,
      },
    });
    if (claim.count === 0) {
      const project = await db.project.findUnique({
        where: { id: projectId },
        select: { id: true },
      });
      if (!project) throw new Error("Project not found");
      throw new Error(
        "Repository indexing is already running for this project.",
      );
    }
    claimed = true;

    const job = await db.repositoryIndexJob.create({
      data: { projectId, status: "RUNNING", startedAt },
    });
    jobId = job.id;

    logger.info("repository_index.started", {
      githubUrl: parseGitHubRepositoryUrl(githubUrl).url,
    });
    await recordAuditEvent(db, {
      projectId,
      userId: actorUserId,
      action: "REPOSITORY_INDEX_STARTED",
    });

    const metadata = await fetchRepositoryMetadata(githubUrl);
    const projectState = await db.project.findUnique({
      where: { id: projectId },
      select: {
        embeddingModel: true,
        indexedCommitSha: true,
        defaultBranch: true,
      },
    });
    if (!projectState) throw new Error("Project not found");

    if (
      projectState.indexedCommitSha === metadata.commitSha &&
      projectState.embeddingModel === GEMINI_EMBEDDING_MODEL &&
      projectState.defaultBranch === metadata.branch
    ) {
      const filesIndexed = await db.repositoryFile.count({
        where: { projectId, branch: metadata.branch },
      });
      const completedAt = new Date();
      await db.repositoryIndexJob.update({
        where: { id: job.id },
        data: {
          status: "SUCCEEDED",
          completedAt,
          filesDiscovered: filesIndexed,
          filesIndexed,
          filesFailed: 0,
          branch: metadata.branch,
          commitSha: metadata.commitSha,
        },
      });
      await db.project.update({
        where: { id: projectId },
        data: {
          indexStatus: "SUCCEEDED",
          lastIndexedAt: completedAt,
          lastIndexHeartbeatAt: null,
          indexError: null,
        },
      });
      await recordAuditEvent(db, {
        projectId,
        userId: actorUserId,
        action: "REPOSITORY_INDEX_SUCCEEDED",
        metadata: {
          filesIndexed,
          filesFailed: 0,
          filesDiscovered: filesIndexed,
          unchanged: true,
        },
      });
      logger.info("repository_index.unchanged", {
        filesIndexed,
        durationMs: elapsed(),
      });
      return { filesIndexed, filesFailed: 0 };
    }

    const files = await fetchRepositoryTree(
      metadata.octokit,
      metadata.repository,
      metadata.commitSha,
    );

    if (projectState.embeddingModel !== GEMINI_EMBEDDING_MODEL) {
      await db.$transaction(async (transaction) => {
        await transaction.sourceCodeEmbeddings.deleteMany({
          where: { projectId },
        });
        await transaction.repositoryFile.deleteMany({
          where: { projectId },
        });
        await transaction.project.update({
          where: { id: projectId },
          data: { embeddingModel: GEMINI_EMBEDDING_MODEL },
        });
      });
    }

    const existingFiles = await db.repositoryFile.findMany({
      where: { projectId },
      select: { id: true, path: true, blobSha: true, branch: true },
    });
    const currentBranchFiles = existingFiles.filter(
      (file) => file.branch === metadata.branch,
    );
    const indexedByPath = new Map(
      currentBranchFiles.map((file) => [file.path, file]),
    );
    const changedFiles = files.filter(
      (file) => indexedByPath.get(file.path)?.blobSha !== file.blobSha,
    );

    await db.repositoryIndexJob.update({
      where: { id: job.id },
      data: {
        filesDiscovered: files.length,
        branch: metadata.branch,
        commitSha: metadata.commitSha,
      },
    });

    let filesIndexed = files.length - changedFiles.length;
    let filesFailed = 0;
    let completedFiles = 0;
    const failures: string[] = [];

    await mapWithConcurrency(
      changedFiles,
      REPOSITORY_INDEX_CONCURRENCY,
      async (file) => {
        try {
          const source = await fetchBlobText(
            metadata.octokit,
            metadata.repository,
            file.blobSha,
          );
          if (source === null) {
            throw new Error("Blob contains binary data and cannot be indexed");
          }
          if (shouldIgnoreFile(file.path, Buffer.byteLength(source))) {
            throw new Error("File content is not eligible for indexing");
          }

          const chunks = splitCodeIntoChunks(file.path, source);
          const language = detectLanguage(file.path);
          const existingFile = indexedByPath.get(file.path);
          const cachedVectors =
            chunks.length > 0
              ? await db.$queryRaw<StoredChunkVector[]>`
                SELECT DISTINCT ON ("chunkHash")
                  "chunkHash",
                  "summaryEmbeddings"::text AS "embedding"
                FROM "SourceCodeEmbeddings"
                WHERE "projectId" = ${projectId}
                  AND "chunkHash" IN (${Prisma.join(chunks.map((chunk) => Prisma.sql`${chunk.hash}`))})
                  AND "summaryEmbeddings" IS NOT NULL
                ORDER BY "chunkHash", "id"
              `
              : [];
          const embeddingsByHash = new Map<string, number[]>();
          for (const cachedVector of cachedVectors) {
            if (!cachedVector.chunkHash) continue;
            const vector = parseStoredVector(cachedVector.embedding);
            if (vector) {
              embeddingsByHash.set(cachedVector.chunkHash, vector);
            } else {
              logger.warn("repository_index.cached_embedding_invalid", {
                fileName: file.path,
                chunkHash: cachedVector.chunkHash,
              });
            }
          }

          const missingChunks = new Map(
            chunks
              .filter((chunk) => !embeddingsByHash.has(chunk.hash))
              .map((chunk) => [chunk.hash, chunk]),
          );
          const [fileSummary, newEmbeddings] = await Promise.all([
            retryRequest(
              () =>
                generateFileSummary(file.path, source, {
                  throwOnError: true,
                }),
              "repository file summary",
            ),
            generateEmbeddingsForTask(
              [...missingChunks.values()].map((chunk) => chunk.content),
              "RETRIEVAL_DOCUMENT",
            ),
          ]);
          if (newEmbeddings.length !== missingChunks.size) {
            throw new Error(
              `Gemini returned ${newEmbeddings.length} embeddings for ${missingChunks.size} new chunks in ${file.path}.`,
            );
          }
          [...missingChunks.keys()].forEach((chunkHash, index) => {
            const embedding = newEmbeddings[index];
            if (!embedding) {
              throw new Error(
                `Gemini returned no embedding for chunk ${chunkHash} in ${file.path}.`,
              );
            }
            embeddingsByHash.set(chunkHash, embedding);
          });
          const embeddedChunks = chunks.map((chunk) => {
            const embedding = embeddingsByHash.get(chunk.hash);
            if (!embedding) {
              throw new Error(
                `No embedding is available for chunk ${chunk.hash} in ${file.path}.`,
              );
            }
            return { ...chunk, embedding };
          });

          await db.$transaction(async (transaction) => {
            const repositoryFile = await transaction.repositoryFile.upsert({
              where: {
                projectId_branch_path: {
                  projectId,
                  branch: metadata.branch,
                  path: file.path,
                },
              },
              create: {
                projectId,
                path: file.path,
                blobSha: file.blobSha,
                branch: metadata.branch,
                commitSha: metadata.commitSha,
                language,
                byteSize: file.byteSize,
                summary: fileSummary || null,
                indexedAt: new Date(),
              },
              update: {
                blobSha: file.blobSha,
                commitSha: metadata.commitSha,
                language,
                byteSize: file.byteSize,
                summary: fileSummary || null,
                indexedAt: new Date(),
              },
            });

            await transaction.sourceCodeEmbeddings.deleteMany({
              where: { repositoryFileId: repositoryFile.id },
            });

            if (embeddedChunks.length === 0) return;

            for (
              let offset = 0;
              offset < embeddedChunks.length;
              offset += REPOSITORY_CHUNK_INSERT_BATCH_SIZE
            ) {
              const batch = embeddedChunks.slice(
                offset,
                offset + REPOSITORY_CHUNK_INSERT_BATCH_SIZE,
              );
              const values = Prisma.join(
                batch.map((chunk) => {
                  const vector = `[${chunk.embedding.join(",")}]`;
                  return Prisma.sql`(
                  ${randomUUID()},
                  ${projectId},
                  ${repositoryFile.id},
                  ${file.path},
                  ${chunk.content},
                  ${buildChunkSummary(fileSummary, chunk.symbol, file.path, chunk.startLine, chunk.endLine)},
                  ${language},
                  ${metadata.branch},
                  ${metadata.commitSha},
                  ${chunk.startLine},
                  ${chunk.endLine},
                  ${"code"},
                  ${chunk.hash},
                  ${vector}::vector
                )`;
                }),
              );
              await transaction.$executeRaw(Prisma.sql`
                INSERT INTO "SourceCodeEmbeddings" (
                  "id",
                  "projectId",
                  "repositoryFileId",
                  "fileName",
                  "sourceCode",
                  "summary",
                  "language",
                  "branch",
                  "commitSha",
                  "startLine",
                  "endLine",
                  "chunkType",
                  "chunkHash",
                  "summaryEmbeddings"
                ) VALUES ${values};
              `);
            }
          });
          filesIndexed++;
        } catch (error) {
          filesFailed++;
          const message =
            error instanceof Error
              ? error.message
              : "Unknown file indexing error";
          failures.push(`${file.path}: ${message}`);
          logger.error("repository_index.file_failed", {
            fileName: file.path,
            error,
          });
        } finally {
          completedFiles++;
          if (
            jobId &&
            (completedFiles % 25 === 0 ||
              completedFiles === changedFiles.length)
          ) {
            try {
              const heartbeatAt = new Date();
              await db.$transaction([
                db.repositoryIndexJob.update({
                  where: { id: jobId },
                  data: { filesIndexed, filesFailed },
                }),
                db.project.update({
                  where: { id: projectId },
                  data: { lastIndexHeartbeatAt: heartbeatAt },
                }),
              ]);
            } catch (error) {
              logger.warn("repository_index.progress_update_failed", {
                completedFiles,
                error,
              });
            }
          }
        }
      },
    );

    await db.repositoryIndexJob.update({
      where: { id: job.id },
      data: { filesIndexed, filesFailed },
    });

    const unchangedIds = files
      .filter((file) => indexedByPath.get(file.path)?.blobSha === file.blobSha)
      .map((file) => indexedByPath.get(file.path)?.id)
      .filter((id): id is string => Boolean(id));
    if (unchangedIds.length > 0) {
      await db.repositoryFile.updateMany({
        where: { id: { in: unchangedIds } },
        data: { commitSha: metadata.commitSha },
      });
      await db.sourceCodeEmbeddings.updateMany({
        where: { repositoryFileId: { in: unchangedIds } },
        data: { commitSha: metadata.commitSha },
      });
    }

    const indexedPaths = new Set(files.map((file) => file.path));
    const staleFiles = existingFiles.filter(
      (file) => file.branch !== metadata.branch || !indexedPaths.has(file.path),
    );
    if (staleFiles.length > 0) {
      await db.repositoryFile.deleteMany({
        where: { id: { in: staleFiles.map((file) => file.id) } },
      });
    }
    await db.sourceCodeEmbeddings.deleteMany({
      where: { projectId, repositoryFileId: null },
    });

    if (filesFailed > 0) {
      const uniqueFailures = Array.from(
        new Set(
          failures.map((item) => {
            const firstLine = item.split("\n")[0] ?? item;
            return firstLine.length > 180
              ? `${firstLine.slice(0, 177)}…`
              : firstLine;
          }),
        ),
      );
      const message = `${filesFailed} of ${files.length} repository files failed to index. ${uniqueFailures.slice(0, 2).join(" | ")}`;
      throw new Error(message.slice(0, 800));
    }

    const completedAt = new Date();
    await db.repositoryIndexJob.update({
      where: { id: job.id },
      data: { status: "SUCCEEDED", completedAt, filesIndexed, filesFailed },
    });
    await db.project.update({
      where: { id: projectId },
      data: {
        defaultBranch: metadata.branch,
        indexedCommitSha: metadata.commitSha,
        indexStatus: "SUCCEEDED",
        lastIndexedAt: completedAt,
        lastIndexHeartbeatAt: null,
        indexError: null,
      },
    });
    await recordAuditEvent(db, {
      projectId,
      userId: actorUserId,
      action: "REPOSITORY_INDEX_SUCCEEDED",
      metadata: { filesIndexed, filesFailed, filesDiscovered: files.length },
    });

    logger.info("repository_index.succeeded", {
      filesIndexed,
      filesFailed,
      filesDiscovered: files.length,
      durationMs: elapsed(),
    });
    return { filesIndexed, filesFailed };
  } catch (error) {
    if (!claimed) {
      logger.warn("repository_index.claim_rejected", { error });
      throw error;
    }

    const message =
      error instanceof Error ? error.message : "Repository indexing failed";
    try {
      if (jobId) {
        await db.repositoryIndexJob.update({
          where: { id: jobId },
          data: { status: "FAILED", completedAt: new Date(), error: message },
        });
      }
      await db.project.update({
        where: { id: projectId },
        data: {
          indexStatus: "FAILED",
          lastIndexHeartbeatAt: null,
          indexError: message,
        },
      });
      await recordAuditEvent(db, {
        projectId,
        userId: actorUserId,
        action: "REPOSITORY_INDEX_FAILED",
        metadata: { message },
      });
    } catch (cleanupError) {
      logger.error("repository_index.failure_record_failed", {
        error,
        cleanupError,
      });
    }
    logger.error("repository_index.failed", { error, durationMs: elapsed() });
    throw error;
  }
}
