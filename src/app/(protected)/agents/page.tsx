"use client";

import {
  AlertCircle,
  Check,
  Copy,
  ExternalLink,
  HelpCircle,
  LoaderCircle,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { toast } from "sonner";

import { ErrorBanner } from "@/components/error-banner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import useProject from "@/hooks/use-project";

import { runRepositoryAgent } from "./actions";

const agents = [
  ["explain", "Code Explanation", "Explain architecture, control flow, and data flow of repository components."],
  ["bug-detection", "Bug Detection", "Detect subtle bugs, unhandled errors, and vulnerability risks in code."],
  ["code-review", "Code Review", "Review correctness, security boundaries, and maintainability."],
  ["test-generation", "Test Generation", "Design targeted unit/integration tests and test fixtures."],
  ["documentation", "Documentation", "Generate clear technical documentation and API explanations."],
  ["refactor", "Refactoring Suggestions", "Propose clean, behavior-preserving refactorings."],
  ["change-impact", "Change Impact Analysis", "Analyze callers, blast radius, dependencies, and deployment risks."],
] as const;

const samplePrompts: Record<string, string[]> = {
  explain: [
    "Explain the architecture and data flow from GitHub indexing to vector retrieval.",
    "How does the authentication and local user synchronization pipeline work?",
  ],
  "bug-detection": [
    "Check for unhandled errors, missing retries, or rate-limit issues in GitHub sync.",
    "Look for potential memory leaks or unbounded concurrency in file processing.",
  ],
  "code-review": [
    "Review authorization checks and role requirements across all tRPC endpoints.",
    "Evaluate untrusted prompt boundary handling and sanitization.",
  ],
  "test-generation": [
    "Design unit tests for code-chunking line boundaries and symbol detection.",
    "Generate integration tests for reciprocal-rank fusion in repository retrieval.",
  ],
  documentation: [
    "Write concise technical documentation for the repository retrieval algorithm.",
    "Document the project roles (OWNER, ADMIN, MEMBER, VIEWER) and their permissions.",
  ],
  refactor: [
    "Suggest refactoring to decouple GitHub commit polling from request handlers.",
    "Recommend simplifications for repository error formatting and reporting.",
  ],
  "change-impact": [
    "Analyze the blast radius if the embedding model is updated or dimensions change.",
    "What components are impacted by changes to the project membership schema?",
  ],
};

type AgentResult = Awaited<ReturnType<typeof runRepositoryAgent>>;

export default function AgentsPage() {
  const { project, projectId } = useProject();
  const [agent, setAgent] = useState<(typeof agents)[number][0]>("explain");
  const [question, setQuestion] = useState("");
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<AgentResult | null>(null);
  const [copiedSummary, setCopiedSummary] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const selectedAgentMeta = agents.find(([val]) => val === agent);

  async function runAgent(customPrompt?: string) {
    const promptToRun = customPrompt ?? question;
    if (!projectId || !promptToRun.trim()) return;

    if (customPrompt) {
      setQuestion(customPrompt);
    }

    setRunning(true);
    setResult(null);
    setErrorMessage(null);

    try {
      const value = await runRepositoryAgent({
        projectId,
        agent,
        question: promptToRun,
      });
      setResult(value);
    } catch (error) {
      const msg =
        error instanceof Error
          ? error.message
          : "The agent could not complete this run";
      setErrorMessage(msg);
      toast.error(msg);
    } finally {
      setRunning(false);
    }
  }

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(`${label} copied to clipboard`);
    } catch {
      toast.error("Could not copy to clipboard");
    }
  };

  return (
    <main className="mx-auto max-w-6xl space-y-8 px-4 py-6 sm:px-6">
      <header className="space-y-2">
        <p className="text-sm font-medium text-muted-foreground">
          Controlled repository workflows
        </p>
        <h1 className="text-3xl font-semibold tracking-tight">
          AI development agents
        </h1>
        <p className="max-w-3xl text-sm text-muted-foreground">
          Run grounded repository analysis without direct source modification.
          Proposed changes remain suggestions until an engineer approves them in a separate workflow.
        </p>
      </header>

      {!projectId ? (
        <Alert>
          <AlertCircle className="size-4" />
          <AlertTitle>Select a repository</AlertTitle>
          <AlertDescription>
            Choose a repository from the sidebar or connect one to start running AI agents.
          </AlertDescription>
        </Alert>
      ) : project?.indexStatus === "FAILED" ? (
        <Alert variant="destructive">
          <AlertCircle className="size-4" />
          <AlertTitle>Repository indexing incomplete</AlertTitle>
          <AlertDescription className="flex items-center justify-between">
            <span>
              Indexing failed for {project.name}. Agents require indexed code to analyze the repository accurately.
            </span>
            <Button asChild size="sm" variant="outline" className="ml-4">
              <Link href="/dashboard">View in Dashboard</Link>
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Sparkles className="size-4 text-primary" />
            New agent run
          </CardTitle>
          <CardDescription>
            {selectedAgentMeta?.[2] ?? "Choose a repository-grounded task."}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 md:grid-cols-[220px_minmax(0,1fr)]">
            <div className="space-y-2">
              <Select
                value={agent}
                onValueChange={(value) =>
                  setAgent(value as (typeof agents)[number][0])
                }
              >
                <SelectTrigger>
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  {agents.map(([value, label]) => (
                    <SelectItem key={value} value={value}>
                      {label}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
              <p className="text-xs text-muted-foreground">
                Target: {project?.name ?? "Selected repository"}
              </p>
            </div>
            <Textarea
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              maxLength={4000}
              rows={4}
              placeholder="Describe the code, function, bug risk, test gap, or change to analyze…"
              disabled={running || !projectId}
            />
          </div>

          <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="flex items-center gap-1 text-xs text-muted-foreground">
                <HelpCircle className="size-3.5" /> Sample prompts:
              </span>
              {samplePrompts[agent]?.map((sample) => (
                <button
                  key={sample}
                  type="button"
                  title={sample}
                  onClick={() => runAgent(sample)}
                  disabled={running || !projectId}
                  className="rounded-full border bg-muted/40 px-3 py-1 text-xs text-muted-foreground transition-colors hover:border-primary/50 hover:bg-muted hover:text-foreground"
                >
                  {sample.length > 48 ? `${sample.slice(0, 48)}…` : sample}
                </button>
              ))}
            </div>
            <Button
              disabled={!projectId || !question.trim() || running}
              onClick={() => runAgent()}
              className="shrink-0"
            >
              {running ? (
                <LoaderCircle className="mr-2 size-4 animate-spin" />
              ) : (
                <Sparkles className="mr-2 size-4" />
              )}
              {running ? "Running agent…" : "Run agent"}
            </Button>
          </div>
        </CardContent>
      </Card>

      {errorMessage && (
        <ErrorBanner
          title="Agent run encountered an issue"
          error={errorMessage}
          onRetry={() => runAgent()}
          isRetrying={running}
        />
      )}

      {result && (
        <div className="space-y-4">
          <Card>
            <CardHeader className="flex flex-row items-center justify-between gap-3 pb-3 space-y-0">
              <div className="flex flex-wrap items-center gap-2">
                <CardTitle className="text-base">
                  {agents.find(([value]) => value === result.agent)?.[1] ??
                    "Agent result"}
                </CardTitle>
                {result.model && (
                  <Badge variant="secondary" className="font-mono text-[11px]">
                    {result.fallbackUsed ? `Fallback: ${result.model}` : result.model}
                  </Badge>
                )}
              </div>
              <Button
                variant="outline"
                size="sm"
                onClick={async () => {
                  await copyText(result.summary, "Agent summary");
                  setCopiedSummary(true);
                  setTimeout(() => setCopiedSummary(false), 2000);
                }}
              >
                {copiedSummary ? (
                  <Check className="mr-1.5 size-3.5 text-emerald-600" />
                ) : (
                  <Copy className="mr-1.5 size-3.5" />
                )}
                {copiedSummary ? "Copied" : "Copy summary"}
              </Button>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm leading-7">{result.summary}</p>
              {result.uncertainty && (
                <Alert>
                  <ShieldCheck className="size-4" />
                  <AlertTitle>Grounding and uncertainty</AlertTitle>
                  <AlertDescription>{result.uncertainty}</AlertDescription>
                </Alert>
              )}
            </CardContent>
          </Card>

          {result.findings.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  Findings ({result.findings.length})
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {result.findings.map((finding, index) => {
                  const severityText = finding.severity ?? finding.risk;
                  const isHigh =
                    severityText &&
                    ["high", "critical", "severe"].some((term) =>
                      severityText.toLowerCase().includes(term),
                    );
                  const isMedium =
                    severityText &&
                    ["medium", "moderate"].some((term) =>
                      severityText.toLowerCase().includes(term),
                    );

                  return (
                    <div key={index} className="rounded-md border p-4">
                      <div className="flex items-center justify-between gap-3">
                        <p className="font-medium">{finding.title}</p>
                        <div className="flex items-center gap-2">
                          {severityText && (
                            <Badge
                              variant={
                                isHigh
                                  ? "destructive"
                                  : isMedium
                                    ? "default"
                                    : "outline"
                              }
                            >
                              {severityText}
                            </Badge>
                          )}
                          <Button
                            variant="ghost"
                            size="icon"
                            className="size-7"
                            title="Copy finding details"
                            onClick={() =>
                              copyText(
                                `${finding.title}\n\n${finding.details}\n\nReferences: ${finding.references?.join(", ") ?? "None"}`,
                                "Finding",
                              )
                            }
                          >
                            <Copy className="size-3.5" />
                          </Button>
                        </div>
                      </div>
                      <p className="mt-2 text-sm leading-6 text-muted-foreground">
                        {finding.details}
                      </p>
                      {finding.references?.length ? (
                        <p className="mt-2 font-mono text-xs text-muted-foreground">
                          {finding.references.join(" · ")}
                        </p>
                      ) : null}
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          )}

          {result.proposedChanges.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  Proposed changes ({result.proposedChanges.length})
                </CardTitle>
                <CardDescription>
                  These are suggestions only. No source files were modified or pushed.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {result.proposedChanges.map((change, index) => (
                  <div key={index} className="rounded-md border p-4">
                    <div className="flex items-center justify-between gap-2">
                      <p className="font-medium">{change.title}</p>
                      <Button
                        variant="ghost"
                        size="icon"
                        className="size-7"
                        title="Copy proposed change"
                        onClick={() =>
                          copyText(
                            `${change.title}\n\n${change.details}\n\nReferences: ${change.references?.join(", ") ?? "None"}`,
                            "Proposed change",
                          )
                        }
                      >
                        <Copy className="size-3.5" />
                      </Button>
                    </div>
                    <p className="mt-2 text-sm leading-6 text-muted-foreground">
                      {change.details}
                    </p>
                    {change.references?.length ? (
                      <p className="mt-2 font-mono text-xs text-muted-foreground">
                        {change.references.join(" · ")}
                      </p>
                    ) : null}
                  </div>
                ))}
              </CardContent>
            </Card>
          )}

          {result.references.length > 0 && (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">
                  Retrieved sources ({result.references.length})
                </CardTitle>
                <CardDescription>
                  Code sections grounded in repository files.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                {result.references.map((reference, index) => {
                  const githubFileUrl =
                    reference.githubUrl && reference.branch
                      ? `${reference.githubUrl}/blob/${reference.branch}/${reference.fileName}${reference.startLine ? `#L${reference.startLine}-L${reference.endLine ?? reference.startLine}` : ""}`
                      : null;

                  return (
                    <div
                      key={`${reference.fileName}-${index}`}
                      className="flex items-center justify-between gap-3 rounded-md border px-3 py-2 text-sm"
                    >
                      <span className="truncate font-mono text-xs">
                        {reference.fileName}
                      </span>
                      <div className="flex items-center gap-2">
                        {reference.startLine && reference.endLine ? (
                          <Badge variant="outline" className="text-[11px]">
                            L{reference.startLine}–L{reference.endLine}
                          </Badge>
                        ) : null}
                        {githubFileUrl && (
                          <a
                            href={githubFileUrl}
                            target="_blank"
                            rel="noreferrer"
                            className="text-muted-foreground hover:text-foreground"
                            title="View on GitHub"
                          >
                            <ExternalLink className="size-3.5" />
                          </a>
                        )}
                      </div>
                    </div>
                  );
                })}
              </CardContent>
            </Card>
          )}
        </div>
      )}
    </main>
  );
}
