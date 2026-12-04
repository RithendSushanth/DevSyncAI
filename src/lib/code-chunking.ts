import { createHash } from "node:crypto";

export type CodeLanguage =
  | "typescript"
  | "javascript"
  | "python"
  | "java"
  | "go"
  | "rust"
  | "c"
  | "cpp"
  | "csharp"
  | "ruby"
  | "php"
  | "markdown"
  | "json"
  | "yaml"
  | "toml"
  | "ini"
  | "xml"
  | "html"
  | "css"
  | "sql"
  | "shell"
  | "dockerfile";

export interface CodeChunk {
  filePath: string;
  language: CodeLanguage;
  content: string;
  startLine: number;
  endLine: number;
  chunkIndex: number;
  hash: string;
  symbol?: string;
}

export interface SplitCodeOptions {
  maxLines?: number;
  maxCharacters?: number;
}

export const MAX_SOURCE_FILE_BYTES = 1_000_000;

const LANGUAGE_BY_EXTENSION: Record<string, CodeLanguage> = {
  ".ts": "typescript",
  ".tsx": "typescript",
  ".mts": "typescript",
  ".cts": "typescript",
  ".js": "javascript",
  ".jsx": "javascript",
  ".mjs": "javascript",
  ".cjs": "javascript",
  ".py": "python",
  ".java": "java",
  ".go": "go",
  ".rs": "rust",
  ".c": "c",
  ".h": "c",
  ".cc": "cpp",
  ".cpp": "cpp",
  ".cxx": "cpp",
  ".hh": "cpp",
  ".hpp": "cpp",
  ".hxx": "cpp",
  ".cs": "csharp",
  ".rb": "ruby",
  ".php": "php",
  ".md": "markdown",
  ".mdx": "markdown",
  ".json": "json",
  ".jsonc": "json",
  ".yaml": "yaml",
  ".yml": "yaml",
  ".toml": "toml",
  ".ini": "ini",
  ".cfg": "ini",
  ".conf": "ini",
  ".properties": "ini",
  ".xml": "xml",
  ".html": "html",
  ".htm": "html",
  ".css": "css",
  ".scss": "css",
  ".less": "css",
  ".sql": "sql",
  ".sh": "shell",
  ".bash": "shell",
  ".zsh": "shell",
};

const LOCKFILES = new Set([
  "bun.lock",
  "bun.lockb",
  "cargo.lock",
  "composer.lock",
  "gemfile.lock",
  "go.sum",
  "npm-shrinkwrap.json",
  "package-lock.json",
  "pipfile.lock",
  "poetry.lock",
  "pnpm-lock.yaml",
  "podfile.lock",
  "yarn.lock",
]);

const EXCLUDED_DIRECTORIES = new Set([
  ".git",
  ".next",
  ".nuxt",
  ".pytest_cache",
  ".venv",
  "__pycache__",
  "__generated__",
  "build",
  "coverage",
  "dist",
  "generated",
  "node_modules",
  "out",
  "target",
  "vendor",
  "venv",
]);

const BINARY_EXTENSIONS = new Set([
  ".7z",
  ".a",
  ".bin",
  ".class",
  ".dll",
  ".dylib",
  ".exe",
  ".gif",
  ".gz",
  ".ico",
  ".jar",
  ".jpeg",
  ".jpg",
  ".o",
  ".pdf",
  ".png",
  ".pyc",
  ".so",
  ".tar",
  ".wasm",
  ".webp",
  ".zip",
]);

const SOURCE_FILENAMES: Record<string, CodeLanguage> = {
  containerfile: "dockerfile",
  dockerfile: "dockerfile",
  justfile: "shell",
  makefile: "shell",
};

export function detectLanguage(filePath: string): CodeLanguage | null {
  const fileName = getFileName(filePath).toLowerCase();
  const namedLanguage = SOURCE_FILENAMES[fileName];
  if (namedLanguage) return namedLanguage;
  if (fileName === ".env" || fileName.startsWith(".env.")) return "ini";

  const extensionIndex = fileName.lastIndexOf(".");
  if (extensionIndex < 0) return null;
  return LANGUAGE_BY_EXTENSION[fileName.slice(extensionIndex)] ?? null;
}

export function shouldIgnoreFile(filePath: string, sizeBytes = 0): boolean {
  const normalizedPath = filePath.replace(/\\/g, "/");
  const segments = normalizedPath.split("/").filter(Boolean);
  const fileName = (segments.at(-1) ?? "").toLowerCase();
  const extensionIndex = fileName.lastIndexOf(".");
  const extension = extensionIndex < 0 ? "" : fileName.slice(extensionIndex);

  if (sizeBytes > MAX_SOURCE_FILE_BYTES) return true;
  if (
    segments.some((segment) => EXCLUDED_DIRECTORIES.has(segment.toLowerCase()))
  )
    return true;
  if (LOCKFILES.has(fileName) || BINARY_EXTENSIONS.has(extension)) return true;
  if (
    fileName === ".env" ||
    (fileName.startsWith(".env.") &&
      ![".env.example", ".env.sample", ".env.template"].includes(fileName))
  ) {
    return true;
  }
  if (
    /\.(?:min\.(?:js|css)|generated\.[^.]+|g\.[^.]+|pb\.[^.]+)$/.test(
      fileName,
    ) ||
    /_pb2\.py$/.test(fileName)
  ) {
    return true;
  }

  return detectLanguage(filePath) === null;
}

export function canonicalHash(source: string): string {
  const canonicalSource = source.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  return createHash("sha256").update(canonicalSource, "utf8").digest("hex");
}

export function splitCodeIntoChunks(
  filePath: string,
  source: string,
  options: SplitCodeOptions = {},
): CodeChunk[] {
  const sourceBytes = new TextEncoder().encode(source).byteLength;
  if (shouldIgnoreFile(filePath, sourceBytes) || source.length === 0) return [];

  const maxLines = options.maxLines ?? 120;
  const maxCharacters = options.maxCharacters ?? 6_000;
  if (!Number.isInteger(maxLines) || maxLines < 1) {
    throw new RangeError("maxLines must be a positive integer");
  }
  if (!Number.isInteger(maxCharacters) || maxCharacters < 1) {
    throw new RangeError("maxCharacters must be a positive integer");
  }

  const language = detectLanguage(filePath);
  if (language === null) return [];

  const normalizedSource = source.replace(/\r\n?/g, "\n");
  const lines = normalizedSource.split("\n");
  if (lines.at(-1) === "") lines.pop();

  const symbols = lines.map((line) => getSymbolName(line, language));
  const chunks: CodeChunk[] = [];
  let startIndex = 0;

  while (startIndex < lines.length) {
    const hardEndIndex = Math.min(startIndex + maxLines, lines.length);
    const firstLine = lines[startIndex] ?? "";
    if (firstLine.length > maxCharacters) {
      const symbol = findEnclosingSymbol(symbols, startIndex);
      for (let offset = 0; offset < firstLine.length; offset += maxCharacters) {
        const content = firstLine.slice(offset, offset + maxCharacters);
        chunks.push({
          filePath,
          language,
          content,
          startLine: startIndex + 1,
          endLine: startIndex + 1,
          chunkIndex: chunks.length,
          hash: canonicalHash(content),
          ...(symbol ? { symbol } : {}),
        });
      }
      startIndex++;
      continue;
    }

    let characterEndIndex = startIndex;
    let characterCount = 0;
    while (characterEndIndex < hardEndIndex) {
      const lineLength = lines[characterEndIndex]?.length ?? 0;
      const nextCharacterCount =
        characterCount + lineLength + (characterEndIndex > startIndex ? 1 : 0);
      if (nextCharacterCount > maxCharacters) break;
      characterCount = nextCharacterCount;
      characterEndIndex++;
    }

    const endIndex = chooseSymbolBoundary(
      symbols,
      startIndex,
      characterEndIndex,
      maxLines,
    );
    const symbol = findEnclosingSymbol(symbols, startIndex);
    const chunkContent = lines.slice(startIndex, endIndex).join("\n");

    chunks.push({
      filePath,
      language,
      content: chunkContent,
      startLine: startIndex + 1,
      endLine: endIndex,
      chunkIndex: chunks.length,
      hash: canonicalHash(chunkContent),
      ...(symbol ? { symbol } : {}),
    });
    startIndex = endIndex;
  }

  return chunks;
}

function getFileName(filePath: string): string {
  const segments = filePath.split(/[\\/]/);
  return segments.at(-1) ?? "";
}

function chooseSymbolBoundary(
  symbols: Array<string | undefined>,
  startIndex: number,
  hardEndIndex: number,
  maxLines: number,
): number {
  if (hardEndIndex === symbols.length) return hardEndIndex;

  const minimumBoundary = startIndex + Math.max(1, Math.ceil(maxLines / 2));
  for (let boundary = hardEndIndex; boundary >= minimumBoundary; boundary--) {
    if (symbols[boundary]) return boundary;
  }
  return hardEndIndex;
}

function findEnclosingSymbol(
  symbols: Array<string | undefined>,
  startIndex: number,
): string | undefined {
  for (let index = startIndex; index >= 0; index--) {
    if (symbols[index]) return symbols[index];
  }
  return undefined;
}

function getSymbolName(
  line: string,
  language: CodeLanguage,
): string | undefined {
  const matchers: Partial<Record<CodeLanguage, RegExp>> = {
    typescript:
      /^\s*(?:(?:export|default|declare|abstract|async|public|private|protected|static)\s+)*(?:function|class|interface|type|enum|const|let|var)\s+([\w$]+)/,
    javascript:
      /^\s*(?:(?:export|default|async)\s+)*(?:function|class|const|let|var)\s+([\w$]+)/,
    python: /^\s*(?:async\s+)?(?:def|class)\s+([A-Za-z_]\w*)/,
    java: /^\s*(?:(?:public|protected|private|static|abstract|final|class|interface|enum|record)\s+)*(?:class|interface|enum|record)\s+(\w+)/,
    go: /^\s*func\s+(?:\([^)]*\)\s*)?([A-Za-z_]\w*)/,
    rust: /^\s*(?:(?:pub(?:\([^)]*\))?|async|unsafe|const|default)\s+)*(?:fn|struct|enum|trait|impl|mod|type)\s+([A-Za-z_]\w*)/,
    c: /^\s*(?:(?:static|inline|extern|unsigned|signed|const|void|int|char|long|short|float|double|struct)\s+)+[*\s]*([A-Za-z_]\w*)\s*\(/,
    cpp: /^\s*(?:(?:static|inline|virtual|explicit|constexpr|friend|unsigned|signed|const|void|int|char|long|short|float|double|class|struct|namespace)\s+)+[*\s]*([A-Za-z_]\w*)\s*(?:<[^>]+>)?\s*(?:\(|\{)/,
    csharp:
      /^\s*(?:(?:public|protected|private|internal|static|abstract|sealed|async|partial|class|interface|struct|record|enum)\s+)*(?:class|interface|struct|record|enum)\s+(\w+)/,
    ruby: /^\s*(?:def|class|module)\s+([A-Za-z_]\w*[!?=]?)/,
    php: /^\s*(?:(?:public|protected|private|static|abstract|final)\s+)*(?:function|class|interface|trait)\s+&?\s*([A-Za-z_]\w*)/,
    markdown: /^\s{0,3}#{1,6}\s+(.+?)\s*#*\s*$/,
    ini: /^\s*\[([^\]]+)\]\s*$/,
    yaml: /^([A-Za-z_][\w.-]*):(?:\s|$)/,
  };
  const match = matchers[language]?.exec(line);
  return match?.[1]?.trim();
}
