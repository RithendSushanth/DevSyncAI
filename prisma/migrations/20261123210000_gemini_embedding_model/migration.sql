ALTER TABLE "Project" ADD COLUMN "embeddingModel" TEXT;

UPDATE "Project" AS project
SET "embeddingModel" = 'text-embedding-004'
WHERE EXISTS (
  SELECT 1
  FROM "SourceCodeEmbeddings" AS embedding
  WHERE embedding."projectId" = project."id"
);
