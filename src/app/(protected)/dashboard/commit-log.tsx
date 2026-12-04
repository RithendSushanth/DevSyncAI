"use client";

import { formatDistanceToNow } from "date-fns";
import { ExternalLink, LoaderCircle, Sparkles } from "lucide-react";
import Link from "next/link";
import { toast } from "sonner";

import { ErrorBanner } from "@/components/error-banner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import useProject from "@/hooks/use-project";
import useRefetch from "@/hooks/use-refetch";
import { formatUserFriendlyError } from "@/lib/error-messages";
import { cn } from "@/lib/utils";
import { api } from "@/trpc/react";

const CommitLog = ({ canSummarize }: { canSummarize: boolean }) => {
  const { projectId, project } = useProject();
  const refetch = useRefetch();
  const summarizeMissing = api.project.summarizeMissingCommits.useMutation({
    onSuccess: async (result) => {
      toast.success(
        `Generated ${result.summarized} summaries; ${result.remaining} still need summaries.`,
      );
      await refetch();
    },
    onError: (error) => {
      const formatted = formatUserFriendlyError(error);
      toast.error(`Could not generate summaries: ${formatted.summary}`);
    },
  });
  const {
    data: commits,
    isLoading,
    isError,
    error,
    refetch: refetchCommits,
  } = api.project.getCommits.useQuery(
    { projectId: projectId || "" },
    { enabled: Boolean(projectId && projectId.trim()) },
  );

  if (isLoading) {
    return (
      <div className="space-y-4">
        {[0, 1, 2].map((item) => (
          <Skeleton key={item} className="h-24 w-full" />
        ))}
      </div>
    );
  }

  if (isError) {
    return (
      <ErrorBanner
        title="Unable to load commits"
        error={error}
        onRetry={() => refetchCommits()}
      />
    );
  }

  if (!commits?.length) {
    return (
      <p className="text-sm text-muted-foreground">
        No commits have been synced for this repository yet.
      </p>
    );
  }

  const missingSummaryCount = commits.filter(
    (commit) => !commit.summary.trim(),
  ).length;

  return (
    <>
      {canSummarize && missingSummaryCount > 0 && (
        <div className="mb-5 flex flex-col justify-between gap-3 rounded-lg border border-dashed bg-muted/20 p-4 sm:flex-row sm:items-center">
          <div>
            <p className="font-medium">Some commits are missing AI summaries</p>
            <p className="text-sm text-muted-foreground">
              {missingSummaryCount} of these recent commits have no summary.
              Generate up to 5 at a time.
            </p>
          </div>
          <Button
            variant="outline"
            className="shrink-0"
            disabled={summarizeMissing.isPending || !projectId}
            onClick={() => {
              if (projectId) {
                summarizeMissing.mutate({ projectId, take: 5 });
              }
            }}
          >
            {summarizeMissing.isPending ? (
              <LoaderCircle className="mr-2 size-4 animate-spin" />
            ) : (
              <Sparkles className="mr-2 size-4" />
            )}
            {summarizeMissing.isPending ? "Summarizing…" : "Generate summaries"}
          </Button>
        </div>
      )}
      <ul className="space-y-5">
        {commits.map((commit, commitIdx) => {
          const initial = (commit.commitAuthorName || "?")
            .slice(0, 1)
            .toUpperCase();
          return (
            <li key={commit.id} className="relative flex gap-3.5 sm:gap-4">
              <div
                className={cn(
                  commitIdx === commits.length - 1 ? "h-6" : "-bottom-5",
                  "absolute left-0 top-0 flex w-8 justify-center",
                )}
              >
                <div className="w-px bg-border" />
              </div>
              {commit.commitAuthorAvatar ? (
                <img
                  src={commit.commitAuthorAvatar}
                  alt={commit.commitAuthorName || "Commit author"}
                  className="relative mt-3 size-8 flex-none rounded-full border bg-muted object-cover"
                />
              ) : (
                <span className="relative mt-3 flex size-8 flex-none items-center justify-center rounded-full border bg-muted text-xs font-medium">
                  {initial}
                </span>
              )}
              <div className="min-w-0 flex-1 rounded-lg border bg-card p-4 shadow-sm">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                  {project?.githubUrl ? (
                    <Link
                      target="_blank"
                      rel="noreferrer"
                      href={`${project.githubUrl}/commit/${commit.commitHash}`}
                      className="inline-flex items-center gap-1.5 hover:text-foreground hover:underline"
                    >
                      <span className="font-medium text-foreground">
                        {commit.commitAuthorName}
                      </span>
                      <span>committed</span>
                      <span className="font-mono text-[11px] opacity-75">
                        {commit.commitHash.slice(0, 7)}
                      </span>
                      <ExternalLink className="size-3.5" />
                    </Link>
                  ) : (
                    <span className="font-medium text-foreground">
                      {commit.commitAuthorName}
                    </span>
                  )}
                  {commit.commitDate && (
                    <time
                      className="shrink-0 text-xs text-muted-foreground"
                      dateTime={commit.commitDate}
                    >
                      {formatDistanceToNow(new Date(commit.commitDate), {
                        addSuffix: true,
                      })}
                    </time>
                  )}
                </div>
                <p className="mt-1.5 break-words text-sm font-semibold leading-snug">
                  {commit.commitMessage}
                </p>
                {commit.summary ? (
                  <div className="mt-3 rounded-md border bg-muted/40 p-3.5">
                    <p className="mb-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
                      AI commit summary
                    </p>
                    <div className="whitespace-pre-wrap break-words text-sm leading-6 text-foreground/90">
                      {commit.summary}
                    </div>
                  </div>
                ) : (
                  <p className="mt-2 text-xs text-muted-foreground">
                    No AI summary is available for this commit.
                  </p>
                )}
              </div>
            </li>
          );
        })}
      </ul>
    </>
  );
};

export default CommitLog;
