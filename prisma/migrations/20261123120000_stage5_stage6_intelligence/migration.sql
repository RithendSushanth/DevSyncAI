ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'PULL_REQUEST_SYNC_STARTED';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'PULL_REQUEST_SYNC_SUCCEEDED';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'PULL_REQUEST_SYNC_FAILED';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'AI_AGENT_RUN_STARTED';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'AI_AGENT_RUN_SUCCEEDED';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'AI_AGENT_RUN_FAILED';
ALTER TYPE "AuditAction" ADD VALUE IF NOT EXISTS 'AI_AGENT_CHANGE_APPROVED';

CREATE TABLE "PullRequest" (
  "id" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "projectId" TEXT NOT NULL,
  "number" INTEGER NOT NULL,
  "title" TEXT NOT NULL,
  "body" TEXT,
  "state" TEXT NOT NULL,
  "draft" BOOLEAN NOT NULL DEFAULT false,
  "headBranch" TEXT NOT NULL,
  "baseBranch" TEXT NOT NULL,
  "authorLogin" TEXT,
  "authorAvatar" TEXT,
  "htmlUrl" TEXT NOT NULL,
  "mergeableState" TEXT,
  "additions" INTEGER NOT NULL DEFAULT 0,
  "deletions" INTEGER NOT NULL DEFAULT 0,
  "changedFiles" INTEGER NOT NULL DEFAULT 0,
  "aiSummary" TEXT,
  "aiReview" JSONB,
  "syncedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "PullRequest_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "PullRequestFile" (
  "id" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "pullRequestId" TEXT NOT NULL,
  "filename" TEXT NOT NULL,
  "status" TEXT NOT NULL,
  "additions" INTEGER NOT NULL DEFAULT 0,
  "deletions" INTEGER NOT NULL DEFAULT 0,
  "changes" INTEGER NOT NULL DEFAULT 0,
  "patch" TEXT,
  "previousFilename" TEXT,
  CONSTRAINT "PullRequestFile_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "PullRequest_projectId_number_key" ON "PullRequest"("projectId", "number");
CREATE INDEX "PullRequest_projectId_updatedAt_idx" ON "PullRequest"("projectId", "updatedAt");
CREATE UNIQUE INDEX "PullRequestFile_pullRequestId_filename_key" ON "PullRequestFile"("pullRequestId", "filename");
CREATE INDEX "PullRequestFile_pullRequestId_idx" ON "PullRequestFile"("pullRequestId");

ALTER TABLE "PullRequest"
  ADD CONSTRAINT "PullRequest_projectId_fkey"
  FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "PullRequestFile"
  ADD CONSTRAINT "PullRequestFile_pullRequestId_fkey"
  FOREIGN KEY ("pullRequestId") REFERENCES "PullRequest"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE INDEX IF NOT EXISTS "SourceCodeEmbeddings_project_vector_hnsw_idx"
  ON "SourceCodeEmbeddings" USING hnsw ("summaryEmbeddings" vector_cosine_ops)
  WHERE "summaryEmbeddings" IS NOT NULL;
