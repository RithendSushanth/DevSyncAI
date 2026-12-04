import { Octokit } from "@octokit/rest";

import { db } from "@/server/db";

import { recordAuditEvent } from "./audit-logger";
import { aiSummarisePullRequest } from "./gemini";
import { parseGitHubRepositoryUrl } from "./github-url";
import { createServerLogger } from "./server-logger";

const octokit = new Octokit({ auth: process.env.GITHUB_TOKEN });

export async function syncPullRequests(
  projectId: string,
  limit = 30,
  actorUserId = "system",
) {
  const logger = createServerLogger({
    projectId,
    jobType: "pull_request_sync",
  });
  const elapsed = logger.startTimer();
  logger.info("github.pull_request_sync_started", { limit });
  const project = await db.project.findUnique({
    where: { id: projectId },
    select: { githubUrl: true },
  });
  if (!project?.githubUrl)
    throw new Error("Project or GitHub repository not found");

  const repository = parseGitHubRepositoryUrl(project.githubUrl);
  await recordAuditEvent(db, {
    projectId,
    userId: actorUserId,
    action: "PULL_REQUEST_SYNC_STARTED",
  });

  try {
    const pullRequests = await octokit.paginate(
      octokit.pulls.list,
      {
        owner: repository.owner,
        repo: repository.repo,
        state: "all",
        sort: "updated",
        direction: "desc",
        per_page: 100,
      },
      (response) => response.data,
    );

    let processed = 0;
    for (const pr of pullRequests.slice(0, Math.min(limit, 100))) {
      const detail = await octokit.pulls.get({
        owner: repository.owner,
        repo: repository.repo,
        pull_number: pr.number,
      });
      const files = await octokit.paginate(
        octokit.pulls.listFiles,
        {
          owner: repository.owner,
          repo: repository.repo,
          pull_number: pr.number,
          per_page: 100,
        },
        (response) => response.data,
      );

      const filePayload = files.slice(0, 30).map((file) => ({
        filename: file.filename,
        status: file.status,
        additions: file.additions,
        deletions: file.deletions,
        changes: file.changes,
        patch: file.patch,
        previousFilename: file.previous_filename,
      }));

      let aiSummary: string | null = null;
      try {
        aiSummary = await aiSummarisePullRequest({
          title: detail.data.title,
          body: detail.data.body ?? "",
          files: filePayload.map((file) => ({
            filename: file.filename,
            status: file.status,
            changes: file.changes,
            patch: file.patch,
          })),
        });
      } catch (error) {
        logger.warn("github.pull_request_summary_failed", {
          prNumber: pr.number,
          error,
        });
      }

      const aiReview = {
        summaryAvailable: Boolean(aiSummary),
        changedFileCount: files.length,
        filesWithPatches: files.filter((file) => Boolean(file.patch)).length,
        highLevel:
          "This is an AI-assisted review of retrieved PR metadata and patches, not an executed security or test scan.",
      };

      const record = await db.pullRequest.upsert({
        where: { projectId_number: { projectId, number: pr.number } },
        create: {
          projectId,
          number: pr.number,
          title: detail.data.title,
          body: detail.data.body,
          state: detail.data.state,
          draft: detail.data.draft ?? false,
          headBranch: detail.data.head?.ref ?? "unknown",
          baseBranch: detail.data.base?.ref ?? "unknown",
          authorLogin: detail.data.user?.login,
          authorAvatar: detail.data.user?.avatar_url,
          htmlUrl: detail.data.html_url,
          mergeableState: detail.data.mergeable_state,
          additions: detail.data.additions,
          deletions: detail.data.deletions,
          changedFiles: detail.data.changed_files,
          aiSummary,
          aiReview,
        },
        update: {
          title: detail.data.title,
          body: detail.data.body,
          state: detail.data.state,
          draft: detail.data.draft ?? false,
          headBranch: detail.data.head?.ref ?? "unknown",
          baseBranch: detail.data.base?.ref ?? "unknown",
          authorLogin: detail.data.user?.login,
          authorAvatar: detail.data.user?.avatar_url,
          htmlUrl: detail.data.html_url,
          mergeableState: detail.data.mergeable_state,
          additions: detail.data.additions,
          deletions: detail.data.deletions,
          changedFiles: detail.data.changed_files,
          aiSummary,
          aiReview,
          syncedAt: new Date(),
        },
      });

      await db.pullRequestFile.deleteMany({
        where: { pullRequestId: record.id },
      });
      if (filePayload.length > 0) {
        await db.pullRequestFile.createMany({
          data: filePayload.map((file) => ({
            pullRequestId: record.id,
            filename: file.filename,
            status: file.status,
            additions: file.additions,
            deletions: file.deletions,
            changes: file.changes,
            patch: file.patch ?? null,
            previousFilename: file.previousFilename ?? null,
          })),
        });
      }
      processed++;
    }

    await recordAuditEvent(db, {
      projectId,
      userId: actorUserId,
      action: "PULL_REQUEST_SYNC_SUCCEEDED",
      metadata: { processed },
    });
    logger.info("github.pull_request_sync_succeeded", {
      processed,
      durationMs: elapsed(),
    });
    return { processed };
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "Pull request sync failed";
    await recordAuditEvent(db, {
      projectId,
      userId: actorUserId,
      action: "PULL_REQUEST_SYNC_FAILED",
      metadata: { message },
    });
    logger.error("github.pull_request_sync_failed", {
      error,
      durationMs: elapsed(),
    });
    throw error;
  }
}
