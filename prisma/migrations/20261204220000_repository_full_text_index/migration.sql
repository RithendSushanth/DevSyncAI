CREATE INDEX IF NOT EXISTS "SourceCodeEmbeddings_project_fts_idx"
ON "SourceCodeEmbeddings"
USING GIN (
  to_tsvector(
    'simple',
    coalesce("fileName", '') || ' ' || coalesce("summary", '') || ' ' || coalesce("sourceCode", '')
  )
);
