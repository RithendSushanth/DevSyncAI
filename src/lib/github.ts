import { db } from "@/server/db";
import { Octokit } from "@octokit/rest";
import { aiSummariseCommit } from "./gemini";
import { parseGitHubRepositoryUrl } from "./github-url";
import { createServerLogger } from "./server-logger";

const octokit = new Octokit({ auth: process.env.GITHUB_TOKEN });

type CommitResponse = {
  commitMessage: string;
  commitHash: string;
  commitAuthorName: string;
  commitAuthorAvatar: string;
  commitDate: string;
};

export const getCommitHashes = async (
  githubUrl: string,
): Promise<CommitResponse[]> => {
  const repository = parseGitHubRepositoryUrl(githubUrl);
  const { data } = await octokit.repos.listCommits({
    owner: repository.owner,
    repo: repository.repo,
    per_page: 100,
  });

  return data.slice(0, 10).map((commit) => ({
    commitHash: commit.sha,
    commitMessage: commit.commit.message ?? "",
    commitAuthorName: commit.commit.author?.name ?? commit.author?.login ?? "",
    commitAuthorAvatar: commit.author?.avatar_url ?? "",
    commitDate: commit.commit.author?.date ?? "",
  }));
};

export const pollCommits = async (projectId: string) => {
  const logger = createServerLogger({ projectId, jobType: "commit_sync" });
  const elapsed = logger.startTimer();
  logger.info("github.commit_sync_started");
  const project = await db.project.findUnique({
    where: { id: projectId },
    select: { githubUrl: true },
  });

  if (!project?.githubUrl) {
    throw new Error("Project or GitHub repository not found");
  }

  const repository = parseGitHubRepositoryUrl(project.githubUrl);
  const commitHashes = await getCommitHashes(repository.url);
  const processed = await db.commit.findMany({
    where: { projectId },
    select: { commitHash: true },
  });
  const processedHashes = new Set(processed.map((commit) => commit.commitHash));
  const unprocessedCommits = commitHashes.filter(
    (commit) => !processedHashes.has(commit.commitHash),
  );

  const summaryResponses = await Promise.allSettled(
    unprocessedCommits.map((commit) =>
      summariseCommitDiff(repository, commit.commitHash),
    ),
  );

  if (unprocessedCommits.length === 0) {
    logger.info("github.commit_sync_succeeded", {
      processed: 0,
      durationMs: elapsed(),
    });
    return { count: 0 };
  }

  const commits = await db.commit.createMany({
    data: unprocessedCommits.map((commit, index) => {
      const summaryResponse = summaryResponses[index];
      return {
        projectId,
        commitHash: commit.commitHash,
        commitMessage: commit.commitMessage,
        commitAuthorName: commit.commitAuthorName,
        commitAuthorAvatar: commit.commitAuthorAvatar,
        commitDate: commit.commitDate,
        summary:
          summaryResponse?.status === "fulfilled" ? summaryResponse.value : "",
      };
    }),
  });

  logger.info("github.commit_sync_succeeded", {
    processed: unprocessedCommits.length,
    durationMs: elapsed(),
  });
  return commits;
};

export const summarizeMissingProjectCommits = async (
  projectId: string,
  take: number,
) => {
  const project = await db.project.findUnique({
    where: { id: projectId },
    select: { githubUrl: true },
  });

  if (!project?.githubUrl) {
    throw new Error("Project or GitHub repository not found");
  }

  const repository = parseGitHubRepositoryUrl(project.githubUrl);
  const missingSummaries = await db.commit.findMany({
    where: { projectId, summary: "" },
    select: { id: true, commitHash: true },
    orderBy: { createdAt: "desc" },
    take,
  });
  let summarized = 0;
  let failed = 0;

  for (let index = 0; index < missingSummaries.length; index += 2) {
    const batch = missingSummaries.slice(index, index + 2);
    const results = await Promise.allSettled(
      batch.map(async (commit) => {
        const summary = await summariseCommitDiff(
          repository,
          commit.commitHash,
        );
        if (!summary.trim()) {
          throw new Error(
            `AI returned an empty summary for commit ${commit.commitHash}`,
          );
        }

        await db.commit.updateMany({
          where: { id: commit.id, summary: "" },
          data: { summary },
        });
      }),
    );

    for (const result of results) {
      if (result.status === "fulfilled") summarized++;
      else failed++;
    }
  }

  if (missingSummaries.length > 0 && summarized === 0) {
    throw new Error(
      `Could not summarize any of the ${missingSummaries.length} selected commits`,
    );
  }

  return {
    processed: missingSummaries.length,
    summarized,
    failed,
    remaining: await db.commit.count({ where: { projectId, summary: "" } }),
  };
};

async function summariseCommitDiff(
  repository: ReturnType<typeof parseGitHubRepositoryUrl>,
  commitHash: string,
) {
  if (!/^[0-9a-f]{7,64}$/i.test(commitHash)) {
    throw new Error("Invalid GitHub commit SHA");
  }

  const { data } = await octokit.repos.getCommit({
    owner: repository.owner,
    repo: repository.repo,
    ref: commitHash,
  });
  const diff =
    data.files
      ?.map((file) => {
        const name = file.filename;
        return `File: ${name}\nStatus: ${file.status}\nChanges: ${file.changes}\n\n${file.patch ?? "[GitHub did not provide a patch for this file]"}`;
      })
      .join("\n\n") ?? "";

  if (!diff) {
    throw new Error(`GitHub returned no file changes for commit ${commitHash}`);
  }

  return await aiSummariseCommit(diff);
}
