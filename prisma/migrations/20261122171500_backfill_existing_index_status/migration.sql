UPDATE "Project" project
SET
  "indexStatus" = 'SUCCEEDED',
  "lastIndexedAt" = COALESCE(project."updatedAt", project."createdAt")
WHERE project."indexStatus" = 'IDLE'
  AND EXISTS (
    SELECT 1
    FROM "SourceCodeEmbeddings" embedding
    WHERE embedding."projectId" = project."id"
  );
