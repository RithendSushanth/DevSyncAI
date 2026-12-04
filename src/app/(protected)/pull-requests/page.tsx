"use client";

import MDEditor from "@uiw/react-md-editor";
import { formatDistanceToNow } from "date-fns";
import {
  Check,
  ChevronDown,
  Copy,
  ExternalLink,
  GitPullRequest,
  LoaderCircle,
  RefreshCw,
  Search,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

import { ErrorBanner } from "@/components/error-banner";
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
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "@/components/ui/collapsible";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import useProject from "@/hooks/use-project";
import useRefetch from "@/hooks/use-refetch";
import { formatUserFriendlyError } from "@/lib/error-messages";
import { api } from "@/trpc/react";

export default function PullRequestsPage() {
  const { project, projectId } = useProject();
  const refetch = useRefetch();
  const [searchQuery, setSearchQuery] = useState("");
  const [stateFilter, setStateFilter] = useState<"all" | "open" | "closed">(
    "all",
  );
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const pullRequests = api.project.getPullRequests.useQuery(
    { projectId: projectId ?? "", take: 50 },
    { enabled: Boolean(projectId) },
  );

  const sync = api.project.syncPullRequests.useMutation({
    onSuccess: async (result) => {
      toast.success(
        `Synced ${result.processed} pull request${result.processed === 1 ? "" : "s"} from GitHub`,
      );
      await refetch();
    },
    onError: (error) => {
      const formatted = formatUserFriendlyError(error);
      toast.error(`Pull request sync failed: ${formatted.summary}`);
    },
  });

  const filteredPRs = useMemo(() => {
    if (!pullRequests.data) return [];
    return pullRequests.data.filter((pr) => {
      const matchesState =
        stateFilter === "all" ||
        (stateFilter === "open" ? pr.state === "open" : pr.state !== "open");
      const query = searchQuery.trim().toLowerCase();
      const matchesSearch =
        !query ||
        pr.title.toLowerCase().includes(query) ||
        String(pr.number).includes(query) ||
        pr.authorLogin?.toLowerCase().includes(query) ||
        pr.headBranch.toLowerCase().includes(query);
      return matchesState && matchesSearch;
    });
  }, [pullRequests.data, stateFilter, searchQuery]);

  const copySummary = async (text: string, id: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      toast.success("Summary copied to clipboard");
      setTimeout(() => setCopiedId(null), 2000);
    } catch {
      toast.error("Could not copy summary to clipboard");
    }
  };

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div className="space-y-1.5">
          <p className="text-sm font-medium text-muted-foreground">
            GitHub intelligence
          </p>
          <h1 className="text-3xl font-semibold tracking-tight">
            Pull requests
          </h1>
          <p className="max-w-2xl text-sm text-muted-foreground">
            Tracked pull requests, changed-file patches, and AI summaries
            grounded in GitHub changes for {project?.name ?? "your repository"}.
          </p>
        </div>
        <Button
          variant="outline"
          disabled={!projectId || sync.isPending}
          onClick={() => projectId && sync.mutate({ projectId, limit: 30 })}
          className="shrink-0"
        >
          {sync.isPending ? (
            <LoaderCircle className="mr-2 size-4 animate-spin" />
          ) : (
            <RefreshCw className="mr-2 size-4" />
          )}
          {sync.isPending ? "Syncing GitHub…" : "Sync GitHub"}
        </Button>
      </header>

      {projectId && pullRequests.data && pullRequests.data.length > 0 && (
        <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div className="relative max-w-xs flex-1">
            <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground" />
            <Input
              placeholder="Search by title, #number, author…"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-9 pl-8 text-sm"
            />
          </div>
          <div className="flex items-center gap-1.5 rounded-lg border bg-muted/40 p-1">
            {(["all", "open", "closed"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                onClick={() => setStateFilter(tab)}
                className={`rounded-md px-3 py-1 text-xs font-medium capitalize transition-colors ${
                  stateFilter === tab
                    ? "bg-background text-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground"
                }`}
              >
                {tab}
              </button>
            ))}
          </div>
        </div>
      )}

      {!projectId ? (
        <Card className="border-dashed">
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            Select a repository in the sidebar to view pull requests.
          </CardContent>
        </Card>
      ) : pullRequests.isLoading ? (
        <div className="grid gap-4 md:grid-cols-2">
          {[0, 1, 2, 3].map((item) => (
            <Skeleton key={item} className="h-56" />
          ))}
        </div>
      ) : pullRequests.isError ? (
        <ErrorBanner
          title="Unable to load pull requests"
          error={pullRequests.error}
          onRetry={() => pullRequests.refetch()}
        />
      ) : filteredPRs.length > 0 ? (
        <div className="grid gap-5 lg:grid-cols-2">
          {filteredPRs.map((pullRequest) => (
            <Card key={pullRequest.id} className="overflow-hidden">
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-4">
                  <div className="min-w-0 flex-1 space-y-1.5">
                    <CardTitle className="line-clamp-2 break-words text-base leading-snug">
                      <a
                        href={pullRequest.htmlUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 hover:underline"
                      >
                        #{pullRequest.number} {pullRequest.title}
                        <ExternalLink className="size-3 shrink-0 text-muted-foreground" />
                      </a>
                    </CardTitle>
                    <CardDescription className="break-all text-xs">
                      {pullRequest.authorLogin
                        ? `@${pullRequest.authorLogin} · `
                        : ""}
                      <span className="font-mono">{pullRequest.headBranch}</span> →{" "}
                      <span className="font-mono">{pullRequest.baseBranch}</span>
                    </CardDescription>
                  </div>
                  <Badge
                    variant={
                      pullRequest.state === "open" ? "default" : "secondary"
                    }
                    className="shrink-0 text-xs capitalize"
                  >
                    {pullRequest.state}
                  </Badge>
                </div>
              </CardHeader>
              <CardContent className="space-y-4">
                {pullRequest.aiSummary ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">
                        AI PR Summary
                      </span>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-6 px-2 text-xs text-muted-foreground hover:text-foreground"
                        onClick={() =>
                          copySummary(pullRequest.aiSummary!, pullRequest.id)
                        }
                      >
                        {copiedId === pullRequest.id ? (
                          <Check className="mr-1 size-3 text-emerald-600" />
                        ) : (
                          <Copy className="mr-1 size-3" />
                        )}
                        {copiedId === pullRequest.id ? "Copied" : "Copy"}
                      </Button>
                    </div>
                    <div
                      data-color-mode="light"
                      className="max-h-60 overflow-y-auto rounded-md border bg-muted/30 p-3.5 text-xs"
                    >
                      <MDEditor.Markdown source={pullRequest.aiSummary} />
                    </div>
                  </div>
                ) : (
                  <p className="text-xs text-muted-foreground">
                    No AI summary available for this pull request.
                  </p>
                )}

                <div className="flex flex-wrap items-center gap-3 border-t pt-3 text-xs text-muted-foreground">
                  <span className="font-medium text-foreground">
                    {pullRequest.changedFiles} files
                  </span>
                  <span className="text-emerald-600 font-medium">
                    +{pullRequest.additions}
                  </span>
                  <span className="text-destructive font-medium">
                    −{pullRequest.deletions}
                  </span>
                  <span>
                    {pullRequest.syncedAt
                      ? `Synced ${formatDistanceToNow(pullRequest.syncedAt, { addSuffix: true })}`
                      : "Not synced"}
                  </span>
                </div>

                {pullRequest.files.length > 0 && (
                  <div className="space-y-1.5 pt-1">
                    <p className="text-[11px] font-medium uppercase tracking-wider text-muted-foreground">
                      Changed files ({pullRequest.files.length})
                    </p>
                    <div className="space-y-1">
                      {pullRequest.files.slice(0, 5).map((file) => (
                        <Collapsible key={file.id}>
                          <div className="flex items-center justify-between gap-2 rounded-md border bg-card px-2.5 py-1.5 text-xs">
                            <span className="truncate font-mono text-[11px]">
                              {file.filename}
                            </span>
                            <div className="flex items-center gap-1.5 shrink-0">
                              <Badge variant="outline" className="text-[10px]">
                                {file.status}
                              </Badge>
                              {file.patch && (
                                <CollapsibleTrigger asChild>
                                  <Button
                                    variant="ghost"
                                    size="icon"
                                    className="size-5"
                                    title="Toggle patch diff"
                                  >
                                    <ChevronDown className="size-3" />
                                  </Button>
                                </CollapsibleTrigger>
                              )}
                            </div>
                          </div>
                          {file.patch && (
                            <CollapsibleContent className="mt-1">
                              <pre className="max-h-40 overflow-x-auto rounded-md bg-muted/80 p-2 font-mono text-[10px] leading-relaxed text-foreground">
                                {file.patch}
                              </pre>
                            </CollapsibleContent>
                          )}
                        </Collapsible>
                      ))}
                    </div>
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      ) : (
        <Card className="border-dashed">
          <CardContent className="flex flex-col items-center gap-3 py-12 text-center">
            <GitPullRequest className="size-8 text-muted-foreground" />
            <div>
              <p className="font-medium">
                {searchQuery || stateFilter !== "all"
                  ? "No matching pull requests"
                  : "No pull requests synced yet"}
              </p>
              <p className="text-sm text-muted-foreground">
                {searchQuery || stateFilter !== "all"
                  ? "Try adjusting your search query or state filter."
                  : `Sync ${project?.name ?? "this repository"} to retrieve its pull request history.`}
              </p>
            </div>
            {!searchQuery && stateFilter === "all" && (
              <Button
                size="sm"
                disabled={!projectId || sync.isPending}
                onClick={() =>
                  projectId && sync.mutate({ projectId, limit: 30 })
                }
              >
                Sync GitHub
              </Button>
            )}
          </CardContent>
        </Card>
      )}
    </main>
  );
}
