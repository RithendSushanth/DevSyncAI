import type { PrismaClient } from "@prisma/client";

export type RetrievedCodeChunk = {
  id: string;
  fileName: string;
  sourceCode: string;
  summary: string;
  language: string | null;
  branch: string | null;
  commitSha: string | null;
  startLine: number | null;
  endLine: number | null;
  similarity: number;
  keywordRank: number;
  score: number;
};

type SearchRow = Omit<RetrievedCodeChunk, "score">;

const tokenize = (query: string) =>
  [...new Set(query.toLowerCase().match(/[a-z0-9_.$/-]{2,}/g) ?? [])].slice(
    0,
    12,
  );

const lexicalTokens = (value: string) =>
  new Set(value.toLowerCase().match(/[a-z0-9_.$/-]{2,}/g) ?? []);

export function rerankRetrievedChunks(
  chunks: RetrievedCodeChunk[],
  query: string,
  limit = 8,
): RetrievedCodeChunk[] {
  const safeLimit = Math.min(Math.max(Math.floor(limit), 1), 20);
  if (chunks.length === 0) return [];

  const queryTokens = lexicalTokens(query);
  const candidates = chunks.map((chunk) => {
    const textTokens = lexicalTokens(
      `${chunk.fileName} ${chunk.summary} ${chunk.sourceCode}`,
    );
    let overlap = 0;
    for (const token of queryTokens) if (textTokens.has(token)) overlap++;

    const overlapScore = queryTokens.size
      ? overlap / Math.sqrt(queryTokens.size)
      : 0;
    const sourceLengthPenalty =
      chunk.sourceCode.length > 30_000
        ? 0.08
        : chunk.sourceCode.length < 40
          ? 0.03
          : 0;

    return {
      chunk,
      rerankScore:
        chunk.score * 0.58 +
        chunk.similarity * 0.22 +
        Math.min(chunk.keywordRank, 1) * 0.12 +
        overlapScore * 0.08 -
        sourceLengthPenalty,
    };
  });

  candidates.sort((left, right) => right.rerankScore - left.rerankScore);
  const selected: typeof candidates = [];
  while (selected.length < safeLimit && candidates.length > 0) {
    if (selected.length === 0) {
      const [chosen] = candidates.splice(0, 1);
      if (chosen) selected.push(chosen);
      continue;
    }
    let bestIndex = 0;
    let bestScore = Number.NEGATIVE_INFINITY;

    candidates.forEach((candidate, index) => {
      if (selected.length === 0) {
        bestIndex = 0;
        bestScore = candidate.rerankScore;
        return;
      }

      const candidateTokens = lexicalTokens(
        `${candidate.chunk.fileName} ${candidate.chunk.sourceCode}`,
      );
      let largestOverlap = 0;
      for (const selectedCandidate of selected) {
        const selectedTokens = lexicalTokens(
          `${selectedCandidate.chunk.fileName} ${selectedCandidate.chunk.sourceCode}`,
        );
        let overlap = 0;
        for (const token of candidateTokens) {
          if (selectedTokens.has(token)) overlap++;
        }
        largestOverlap = Math.max(
          largestOverlap,
          candidateTokens.size ? overlap / Math.sqrt(candidateTokens.size) : 0,
        );
      }

      const mmrScore = candidate.rerankScore * 0.72 - largestOverlap * 0.28;
      if (mmrScore > bestScore) {
        bestScore = mmrScore;
        bestIndex = index;
      }
    });

    const [chosen] = candidates.splice(bestIndex, 1);
    if (chosen) selected.push(chosen);
  }

  return selected.map(({ chunk, rerankScore }) => ({
    ...chunk,
    score: rerankScore,
  }));
}

export async function retrieveRepositoryContext(
  db: PrismaClient,
  projectId: string,
  query: string,
  embedding: number[],
  limit = 8,
): Promise<RetrievedCodeChunk[]> {
  if (
    embedding.length !== 768 ||
    embedding.some((value) => !Number.isFinite(value))
  ) {
    throw new Error("The query embedding must contain 768 finite values");
  }
  const safeLimit = Number.isFinite(limit)
    ? Math.min(Math.max(Math.floor(limit), 1), 20)
    : 8;

  const vector = `[${embedding.join(",")}]`;
  const terms = tokenize(query);
  const keywordQuery = terms.join(" ");

  const [semanticRows, keywordRows] = await Promise.all([
    db.$queryRaw<SearchRow[]>`
      SELECT
        "id",
        "fileName",
        "sourceCode",
        "summary",
        "language",
        "branch",
        "commitSha",
        "startLine",
        "endLine",
        (1 - ("summaryEmbeddings" <=> ${vector}::vector))::float8 AS "similarity",
        0::float8 AS "keywordRank"
      FROM "SourceCodeEmbeddings"
      WHERE "projectId" = ${projectId}
        AND "summaryEmbeddings" IS NOT NULL
      ORDER BY "summaryEmbeddings" <=> ${vector}::vector
      LIMIT ${safeLimit * 3}
    `,
    terms.length
      ? db.$queryRaw<SearchRow[]>`
          SELECT
            "id",
            "fileName",
            "sourceCode",
            "summary",
            "language",
            "branch",
            "commitSha",
            "startLine",
            "endLine",
            0::float8 AS "similarity",
            ts_rank_cd(
              to_tsvector('simple', coalesce("fileName", '') || ' ' || coalesce("summary", '') || ' ' || coalesce("sourceCode", '')),
              plainto_tsquery('simple', ${keywordQuery})
            )::float8 AS "keywordRank"
          FROM "SourceCodeEmbeddings"
          WHERE "projectId" = ${projectId}
            AND to_tsvector('simple', coalesce("fileName", '') || ' ' || coalesce("summary", '') || ' ' || coalesce("sourceCode", ''))
              @@ plainto_tsquery('simple', ${keywordQuery})
          ORDER BY "keywordRank" DESC
          LIMIT ${safeLimit * 3}
        `
      : Promise.resolve([]),
  ]);

  const combined = new Map<string, RetrievedCodeChunk>();
  const addRankedRows = (rows: SearchRow[]) => {
    rows.forEach((row, index) => {
      const current = combined.get(row.id);
      const reciprocalRank = 1 / (60 + index + 1);
      if (current) {
        current.similarity = Math.max(current.similarity, row.similarity);
        current.keywordRank = Math.max(current.keywordRank, row.keywordRank);
        current.score += reciprocalRank;
      } else {
        combined.set(row.id, {
          ...row,
          score: reciprocalRank,
        });
      }
    });
  };

  addRankedRows(semanticRows);
  addRankedRows(keywordRows);

  const fused = [...combined.values()].sort(
    (left, right) => right.score - left.score,
  );
  return rerankRetrievedChunks(fused, query, safeLimit);
}
