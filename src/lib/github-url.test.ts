import assert from "node:assert/strict";
import test from "node:test";
import { parseGitHubRepositoryUrl } from "./github-url";

test("accepts a canonical GitHub repository URL", () => {
  assert.deepEqual(parseGitHubRepositoryUrl("https://github.com/RithendSushanth/DevSyncAI"), {
    owner: "RithendSushanth",
    repo: "DevSyncAI",
    url: "https://github.com/RithendSushanth/DevSyncAI",
  });
});

test("rejects non-GitHub hosts", () => {
  assert.throws(() => parseGitHubRepositoryUrl("http://127.0.0.1/repo"), /HTTPS GitHub\.com/);
});

test("rejects credentials and query parameters", () => {
  assert.throws(() => parseGitHubRepositoryUrl("https://github.com/owner/repo?tab=readme"), /credentials/);
  assert.throws(() => parseGitHubRepositoryUrl("https://user@github.com/owner/repo"), /credentials/);
});
