CREATE TABLE "RepositoryFile" (
  "id" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  "projectId" TEXT NOT NULL,
  "path" TEXT NOT NULL,
  "blobSha" TEXT NOT NULL,
  "branch" TEXT NOT NULL,
  "commitSha" TEXT NOT NULL,
  "language" TEXT,
  "byteSize" INTEGER NOT NULL,
  "summary" TEXT,
  "indexedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "RepositoryFile_pkey" PRIMARY KEY ("id")
);

ALTER TABLE "SourceCodeEmbeddings"
  ADD COLUMN "repositoryFileId" TEXT;

ALTER TABLE "RepositoryFile"
  ADD CONSTRAINT "RepositoryFile_projectId_fkey"
  FOREIGN KEY ("projectId") REFERENCES "Project"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "SourceCodeEmbeddings"
  ADD CONSTRAINT "SourceCodeEmbeddings_repositoryFileId_fkey"
  FOREIGN KEY ("repositoryFileId") REFERENCES "RepositoryFile"("id")
  ON DELETE CASCADE ON UPDATE CASCADE;

CREATE UNIQUE INDEX "RepositoryFile_projectId_branch_path_key"
  ON "RepositoryFile"("projectId", "branch", "path");
CREATE INDEX "RepositoryFile_projectId_blobSha_idx"
  ON "RepositoryFile"("projectId", "blobSha");
