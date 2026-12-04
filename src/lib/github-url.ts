export type GitHubRepository = {
  owner: string;
  repo: string;
  url: string;
};

export function parseGitHubRepositoryUrl(input: string): GitHubRepository {
  let parsed: URL;
  try {
    parsed = new URL(input);
  } catch {
    throw new Error("Invalid GitHub repository URL");
  }

  if (parsed.protocol !== "https:" || parsed.hostname !== "github.com") {
    throw new Error("Only HTTPS GitHub.com repository URLs are allowed");
  }

  if (parsed.search || parsed.hash || parsed.username || parsed.password) {
    throw new Error("GitHub repository URLs must not contain credentials, query parameters, or fragments");
  }

  const segments = parsed.pathname.split("/").filter(Boolean);
  if (segments.length !== 2) {
    throw new Error("GitHub repository URL must use /owner/repository format");
  }

  const owner = segments[0]!;
  let repo = segments[1]!;
  if (repo.endsWith(".git")) repo = repo.slice(0, -4);

  const validSegment = /^[A-Za-z0-9](?:[A-Za-z0-9._-]*[A-Za-z0-9])?$/;
  if (!validSegment.test(owner) || !validSegment.test(repo)) {
    throw new Error("Invalid GitHub owner or repository name");
  }

  return {
    owner,
    repo,
    url: `https://github.com/${owner}/${repo}`,
  };
}
