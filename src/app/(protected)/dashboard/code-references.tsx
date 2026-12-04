"use client";

import { Check, Copy, ExternalLink, FileCode2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Prism as SyntaxHighlighter } from "react-syntax-highlighter";
import { lucario } from "react-syntax-highlighter/dist/esm/styles/prism";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";

export type CodeReference = {
  fileName: string;
  sourceCode: string;
  summary: string;
  startLine?: number | null;
  endLine?: number | null;
  language?: string | null;
  branch?: string | null;
  githubUrl?: string | null;
};

type Props = {
  filesReferences: CodeReference[];
};

function getGitHubSourceUrl(reference: CodeReference) {
  if (!reference.githubUrl || !reference.branch) return null;
  const range =
    reference.startLine && reference.endLine
      ? `#L${reference.startLine}-L${reference.endLine}`
      : reference.startLine
        ? `#L${reference.startLine}`
        : "";
  return `${reference.githubUrl.replace(/\.git\/?$/, "").replace(/\/$/, "")}/blob/${encodeURIComponent(reference.branch)}/${reference.fileName.split("/").map(encodeURIComponent).join("/")}${range}`;
}

function getShortLabel(fileName: string, allFiles: string[]) {
  const parts = fileName.split("/");
  const base = parts[parts.length - 1] ?? fileName;
  const duplicateCount = allFiles.filter((name) => {
    const p = name.split("/");
    return (p[p.length - 1] ?? name) === base;
  }).length;

  if (duplicateCount > 1 && parts.length >= 2) {
    return `${parts[parts.length - 2]}/${base}`;
  }
  return base;
}

const CodeReferences = ({ filesReferences }: Props) => {
  const referenceItems = useMemo(() => {
    const allPaths = filesReferences.map((file) => file.fileName);
    return filesReferences.map((file, index) => ({
      file,
      key: `${file.fileName}:${file.startLine ?? index}:${index}`,
      shortLabel: getShortLabel(file.fileName, allPaths),
    }));
  }, [filesReferences]);

  const [selectedKey, setSelectedKey] = useState<string>(
    referenceItems[0]?.key ?? "",
  );
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  useEffect(() => {
    if (referenceItems[0]) {
      setSelectedKey(referenceItems[0].key);
    }
  }, [referenceItems]);

  if (referenceItems.length === 0) return null;

  const activeItem =
    referenceItems.find((item) => item.key === selectedKey) ?? referenceItems[0]!;
  const activeFile = activeItem.file;
  const sourceUrl = getGitHubSourceUrl(activeFile);

  const handleCopySnippet = async () => {
    try {
      await navigator.clipboard.writeText(activeFile.sourceCode);
      setCopiedKey(activeItem.key);
      toast.success("Code snippet copied");
      setTimeout(() => setCopiedKey(null), 2000);
    } catch {
      toast.error("Could not copy code snippet");
    }
  };

  return (
    <div className="w-full min-w-0 space-y-3">
      <div
        role="tablist"
        aria-label="Retrieved source files"
        className="flex flex-wrap gap-1.5 rounded-lg border bg-muted/40 p-2"
      >
        {referenceItems.map(({ file, key, shortLabel }) => {
          const isActive = key === activeItem.key;
          return (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={isActive}
              title={file.fileName}
              onClick={() => setSelectedKey(key)}
              className={`inline-flex max-w-full shrink-0 items-center gap-1.5 rounded-md border px-2.5 py-1.5 font-mono text-xs transition-all ${
                isActive
                  ? "border-border bg-background font-medium text-foreground shadow-sm"
                  : "border-transparent text-muted-foreground hover:bg-background/60 hover:text-foreground"
              }`}
            >
              <FileCode2 className="size-3.5 shrink-0 opacity-70" />
              <span className="truncate">{shortLabel}</span>
              {file.startLine ? (
                <span className="text-[11px] opacity-65">:{file.startLine}</span>
              ) : null}
            </button>
          );
        })}
      </div>

      <div className="overflow-hidden rounded-lg border bg-[#263238] text-slate-100 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-700/80 bg-slate-900/75 px-3.5 py-2.5 text-xs">
          <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">
            <span className="break-all font-mono text-slate-200">
              {activeFile.fileName}
            </span>
            {activeFile.startLine && activeFile.endLine ? (
              <Badge
                variant="outline"
                className="shrink-0 border-slate-600 bg-slate-800/80 font-mono text-[11px] text-slate-200"
              >
                Lines {activeFile.startLine}–{activeFile.endLine}
              </Badge>
            ) : null}
          </div>
          <div className="flex shrink-0 items-center gap-2">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleCopySnippet}
              className="h-7 px-2 text-xs text-slate-300 hover:bg-slate-800 hover:text-white"
            >
              {copiedKey === activeItem.key ? (
                <Check className="mr-1.5 size-3 text-emerald-400" />
              ) : (
                <Copy className="mr-1.5 size-3" />
              )}
              {copiedKey === activeItem.key ? "Copied" : "Copy"}
            </Button>
            {sourceUrl && (
              <a
                className="inline-flex h-7 items-center gap-1 rounded-md px-2 text-xs font-medium text-sky-300 transition-colors hover:bg-slate-800 hover:text-sky-200"
                href={sourceUrl}
                target="_blank"
                rel="noreferrer"
              >
                Open on GitHub
                <ExternalLink className="size-3" />
              </a>
            )}
          </div>
        </div>

        <div className="max-h-[440px] overflow-auto">
          <SyntaxHighlighter
            language={activeFile.language ?? "text"}
            style={lucario}
            showLineNumbers
            startingLineNumber={activeFile.startLine ?? 1}
            wrapLongLines={false}
            lineNumberStyle={{
              minWidth: "2.75em",
              paddingRight: "1em",
              color: "#64748b",
              userSelect: "none",
            }}
            customStyle={{
              margin: 0,
              padding: "1rem",
              fontSize: "0.8125rem",
              lineHeight: "1.6",
              background: "transparent",
            }}
          >
            {activeFile.sourceCode}
          </SyntaxHighlighter>
        </div>
      </div>
    </div>
  );
};

export default CodeReferences;
