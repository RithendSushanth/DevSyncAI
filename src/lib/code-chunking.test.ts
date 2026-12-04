import assert from "node:assert/strict";
import test from "node:test";
import {
  canonicalHash,
  detectLanguage,
  MAX_SOURCE_FILE_BYTES,
  shouldIgnoreFile,
  splitCodeIntoChunks,
} from "./code-chunking";

test("detects common source and configuration languages", () => {
  const examples = [
    ["src/app.tsx", "typescript"],
    ["src/index.mjs", "javascript"],
    ["src/main.py", "python"],
    ["src/App.java", "java"],
    ["src/main.go", "go"],
    ["src/lib.rs", "rust"],
    ["src/main.c", "c"],
    ["src/header.hpp", "cpp"],
    ["src/App.cs", "csharp"],
    ["src/script.rb", "ruby"],
    ["src/index.php", "php"],
    ["README.md", "markdown"],
    ["config.json", "json"],
    ["config.yaml", "yaml"],
    ["config.toml", "toml"],
    [".env.example", "ini"],
    ["Dockerfile", "dockerfile"],
  ] as const;

  for (const [filePath, expectedLanguage] of examples) {
    assert.equal(detectLanguage(filePath), expectedLanguage, filePath);
  }
  assert.equal(detectLanguage("assets/image.png"), null);
});

test("excludes binaries, generated/build/vendor files, lockfiles, and oversized files", () => {
  const ignoredPaths = [
    "assets/logo.png",
    "dist/app.js",
    "vendor/library/main.go",
    "node_modules/package/index.js",
    "src/bundle.min.js",
    "src/client.generated.ts",
    "package-lock.json",
    "Cargo.lock",
    "README.unknown",
  ];

  for (const filePath of ignoredPaths) {
    assert.equal(shouldIgnoreFile(filePath), true, filePath);
  }
  assert.equal(shouldIgnoreFile("src/index.ts", MAX_SOURCE_FILE_BYTES), false);
  assert.equal(shouldIgnoreFile(".env"), true);
  assert.equal(shouldIgnoreFile(".env.production"), true);
  assert.equal(shouldIgnoreFile(".env.example"), false);
  assert.equal(
    shouldIgnoreFile("src/index.ts", MAX_SOURCE_FILE_BYTES + 1),
    true,
  );
  assert.equal(shouldIgnoreFile("src\\vendor\\index.ts"), true);
});

test("splits at line boundaries with contiguous one-based line metadata", () => {
  const source = Array.from(
    { length: 11 },
    (_, index) => `line ${index + 1}`,
  ).join("\n");
  const chunks = splitCodeIntoChunks("src/sample.ts", source, { maxLines: 4 });

  assert.deepEqual(
    chunks.map(({ startLine, endLine }) => [startLine, endLine]),
    [
      [1, 4],
      [5, 8],
      [9, 11],
    ],
  );
  assert.equal(chunks.map(({ content }) => content).join("\n"), source);
  assert.deepEqual(
    chunks.map(({ chunkIndex }) => chunkIndex),
    [0, 1, 2],
  );
});

test("prefers symbol boundaries and attaches symbol metadata", () => {
  const source = [
    "export function first() {",
    "  return 1;",
    "}",
    "",
    "export function second() {",
    "  return 2;",
    "}",
    "",
    "export function third() {",
    "  return 3;",
    "}",
  ].join("\n");
  const chunks = splitCodeIntoChunks("src/functions.ts", source, {
    maxLines: 6,
  });

  assert.equal(chunks[0]?.endLine, 4);
  assert.equal(chunks[0]?.symbol, "first");
  assert.equal(chunks[1]?.startLine, 5);
  assert.equal(chunks[1]?.symbol, "second");
  assert.equal(chunks[2]?.symbol, "third");
});

test("uses Markdown headings as section boundaries", () => {
  const source = [
    "# One",
    "content",
    "content",
    "content",
    "## Two",
    "content",
    "content",
    "content",
  ].join("\n");
  const chunks = splitCodeIntoChunks("README.md", source, { maxLines: 5 });

  assert.equal(chunks[0]?.endLine, 4);
  assert.equal(chunks[1]?.symbol, "Two");
});

test("canonical hashes are stable across line endings and include chunk hashes", () => {
  assert.equal(
    canonicalHash("first\nsecond\n"),
    canonicalHash("first\r\nsecond\r\n"),
  );

  const chunks = splitCodeIntoChunks(
    "src/hash.py",
    "def greet():\r\n    return 'hi'\r\n",
  );
  assert.equal(chunks.length, 1);
  assert.equal(chunks[0]?.hash, canonicalHash(chunks[0]?.content ?? ""));
  assert.equal(chunks[0]?.startLine, 1);
  assert.equal(chunks[0]?.endLine, 2);
});

test("rejects invalid chunk limits and ignores oversized source content", () => {
  assert.throws(
    () =>
      splitCodeIntoChunks("src/index.ts", "const value = 1;", { maxLines: 0 }),
    RangeError,
  );
  assert.deepEqual(
    splitCodeIntoChunks("src/large.ts", "x".repeat(MAX_SOURCE_FILE_BYTES + 1)),
    [],
  );
});

test("keeps chunks within the character limit, including very long lines", () => {
  const chunks = splitCodeIntoChunks(
    "src/long.ts",
    `const value = "${"x".repeat(80)}";\nconst next = true;`,
    { maxCharacters: 20 },
  );

  assert.ok(chunks.every(({ content }) => content.length <= 20));
  assert.ok(
    chunks
      .slice(0, -1)
      .every(({ startLine, endLine }) => startLine === endLine),
  );
  assert.equal(chunks.at(-1)?.startLine, 2);
});
