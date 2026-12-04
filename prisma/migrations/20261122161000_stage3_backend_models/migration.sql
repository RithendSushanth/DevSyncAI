CREATE TYPE "ProjectRole" AS ENUM ('OWNER', 'ADMIN', 'MEMBER', 'VIEWER');
CREATE TYPE "IndexStatus" AS ENUM ('IDLE', 'QUEUED', 'RUNNING', 'SUCCEEDED', 'FAILED');
CREATE TYPE "AuditAction" AS ENUM ('PROJECT_CREATED', 'PROJECT_ARCHIVED', 'PROJECT_MEMBER_ADDED', 'REPOSITORY_INDEX_STARTED', 'REPOSITORY_INDEX_SUCCEEDED', 'REPOSITORY_INDEX_FAILED', 'AI_QUESTION_ASKED', 'AI_ANSWER_SAVED');

ALTER TABLE "Project"
  ADD COLUMN "defaultBranch" TEXT,
  ADD COLUMN "indexedCommitSha" TEXT,
  ADD COLUMN "indexStatus" "IndexStatus" NOT NULL DEFAULT 'IDLE',
  ADD COLUMN "indexError" TEXT,
  ADD COLUMN "lastIndexStartedAt" TIMESTAMP(3),
  ADD COLUMN "lastIndexedAt" TIMESTAMP(3);

ALTER TABLE "UserToProject"
  ADD COLUMN "role" "ProjectRole" NOT NULL DEFAULT 'MEMBER';

ALTER TABLE "SourceCodeEmbeddings"
  ADD COLUMN "language" TEXT,
  ADD COLUMN "branch" TEXT,
  ADD COLUMN "commitSha" TEXT,
  ADD COLUMN "startLine" INTEGER,
  ADD COLUMN "endLine" INTEGER,
  ADD COLUMN "chunkType" TEXT,
  ADD COLUMN "chunkHash" TEXT;

CREATE TABLE "RepositoryIndexJob" (
  "id" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "projectId" TEXT NOT NULL,
  "status" "IndexStatus" NOT NULL DEFAULT 'QUEUED',
  "branch" TEXT,
  "commitSha" TEXT,
  "startedAt" TIMESTAMP(3),
  "completedAt" TIMESTAMP(3),
  "error" TEXT,
  "filesDiscovered" INTEGER NOT NULL DEFAULT 0,
  "filesIndexed" INTEGER NOT NULL DEFAULT 0,
  "filesFailed" INTEGER NOT NULL DEFAULT 0,
  CONSTRAINT "RepositoryIndexJob_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "AuditLog" (
  "id" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "projectId" TEXT,
  "userId" TEXT NOT NULL,
  "action" "AuditAction" NOT NULL,
  "metadata" JSONB,
  CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "RepositoryIndexJob"
  ADD CONSTRAINT "RepositoryIndexJob_projectId_fkey"
  FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "AuditLog"
  ADD CONSTRAINT "AuditLog_projectId_fkey"
  FOREIGN KEY ("projectId") REFERENCES "Project"("id") ON DELETE CASCADE ON UPDATE CASCADE;

DELETE FROM "Commit" a
USING "Commit" b
WHERE a.ctid < b.ctid
  AND a."projectId" = b."projectId"
  AND a."commitHash" = b."commitHash";

CREATE UNIQUE INDEX "Commit_projectId_commitHash_key" ON "Commit"("projectId", "commitHash");
CREATE INDEX "RepositoryIndexJob_projectId_status_idx" ON "RepositoryIndexJob"("projectId", "status");
CREATE INDEX "AuditLog_projectId_createdAt_idx" ON "AuditLog"("projectId", "createdAt");
CREATE INDEX "AuditLog_userId_createdAt_idx" ON "AuditLog"("userId", "createdAt");
CREATE INDEX "SourceCodeEmbeddings_projectId_fileName_idx" ON "SourceCodeEmbeddings"("projectId", "fileName");
CREATE INDEX "SourceCodeEmbeddings_projectId_chunkHash_idx" ON "SourceCodeEmbeddings"("projectId", "chunkHash");
