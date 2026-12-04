export interface FormattedError {
  title: string;
  summary: string;
  hint?: string;
  raw?: string;
}

const MAX_RAW_LENGTH = 1500;

function extractRawMessage(error: unknown): string {
  if (typeof error === "string") return error.trim();
  if (error instanceof Error) return error.message.trim();
  if (
    error &&
    typeof error === "object" &&
    "message" in error &&
    typeof error.message === "string"
  ) {
    return error.message.trim();
  }
  return "An unexpected error occurred.";
}

export function formatUserFriendlyError(error: unknown): FormattedError {
  const raw = extractRawMessage(error);
  const lower = raw.toLowerCase();
  const truncatedRaw =
    raw.length > MAX_RAW_LENGTH ? `${raw.slice(0, MAX_RAW_LENGTH)}…` : raw;

  // 1. Repository indexing partial/full failure with Gemini embedding quota (429)
  const fileFailMatch = raw.match(/(\d+)\s+of\s+(\d+)\s+repository files failed to index/i);
  const retryMatch = raw.match(/retry in\s+([0-9.]+)s/i);
  const retrySeconds = retryMatch?.[1]
    ? Math.ceil(Number(retryMatch[1]))
    : null;

  if (
    lower.includes("429") ||
    lower.includes("quota") ||
    lower.includes("rate limit") ||
    lower.includes("free_tier_tokens")
  ) {
    if (lower.includes("embedding")) {
      const prefix = fileFailMatch
        ? `${fileFailMatch[1]} of ${fileFailMatch[2]} files failed to index because the `
        : "The ";
      return {
        title: "Embedding rate limit exceeded",
        summary: `${prefix}Gemini embedding API hit its free-tier token quota (30,000 tokens/min).`,
        hint: retrySeconds
          ? `Wait about ${retrySeconds} seconds and click Re-index, or upgrade your Gemini API tier.`
          : "Wait a minute and click Re-index, or check your Gemini API plan and quota.",
        raw: truncatedRaw,
      };
    }

    return {
      title: "API rate limit exceeded",
      summary: "Too many requests were sent to the upstream AI or GitHub API.",
      hint: retrySeconds
        ? `Please wait ~${retrySeconds} seconds and try again.`
        : "Wait a short moment and retry, or check your API quota limits.",
      raw: truncatedRaw,
    };
  }

  // 2. OpenRouter credit / token cap (402)
  if (
    lower.includes("402") ||
    lower.includes("more credits") ||
    lower.includes("insufficient credits") ||
    lower.includes("can only afford")
  ) {
    return {
      title: "Provider credit limit reached",
      summary:
        "The OpenRouter request exceeded your API key's remaining credits or token limit.",
      hint: "Check your OpenRouter key spend limit at openrouter.ai/settings/keys or use the Gemini fallback.",
      raw: truncatedRaw,
    };
  }

  // 3. Authentication / API key issues (401 / 403)
  if (
    lower.includes("401") ||
    lower.includes("api key") ||
    lower.includes("api_key") ||
    lower.includes("unauthorized") ||
    lower.includes("invalid key")
  ) {
    return {
      title: "API authentication failed",
      summary: "The request was rejected due to a missing or invalid API key.",
      hint: "Verify OPENROUTER_API_KEY, GEMINI_API_KEY, and GITHUB_TOKEN in your environment configuration.",
      raw: truncatedRaw,
    };
  }

  // 4. GitHub repository access / 404
  if (
    lower.includes("not found") ||
    lower.includes("404") ||
    lower.includes("repository not found")
  ) {
    return {
      title: "Repository unavailable",
      summary:
        "GitHub returned Not Found (404) for this repository or commit reference.",
      hint: "Confirm the repository URL is correct and public, or configure a server-side GITHUB_TOKEN for private repositories.",
      raw: truncatedRaw,
    };
  }

  // 5. Network / Database connectivity
  if (
    lower.includes("p1001") ||
    lower.includes("can't reach database") ||
    lower.includes("econnrefused") ||
    lower.includes("etimedout") ||
    lower.includes("fetch failed")
  ) {
    return {
      title: "Service connection failed",
      summary:
        "Could not reach the database or upstream network service in time.",
      hint: "Check your network connectivity and DATABASE_URL settings, then retry.",
      raw: truncatedRaw,
    };
  }

  // 6. Permission / Role errors
  if (
    lower.includes("role does not permit") ||
    lower.includes("do not have access") ||
    lower.includes("forbidden")
  ) {
    return {
      title: "Permission required",
      summary: raw,
      hint: "Ask a repository owner or administrator to grant you the required role.",
    };
  }

  // 7. Generic compact formatting for long technical strings
  if (raw.length > 220) {
    const firstSentence =
      raw
        .split(/(?:\.\s+|\n|;\s+)/)
        .find((part) => part.trim().length > 12)
        ?.trim() ?? raw.slice(0, 220);

    return {
      title: "Operation could not complete",
      summary: firstSentence.endsWith(".")
        ? firstSentence
        : `${firstSentence}.`,
      raw: truncatedRaw,
    };
  }

  return {
    title: "Something went wrong",
    summary: raw || "An unexpected error occurred.",
  };
}
