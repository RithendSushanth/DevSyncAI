"use client";

import { formatDistanceToNow } from "date-fns";
import {
  Activity,
  AlertCircle,
  ArrowUpRight,
  CheckCircle2,
  CircleHelp,
  Clock3,
  Code2,
  GitCommitHorizontal,
  Github,
  LoaderCircle,
  RefreshCw,
  Users,
} from "lucide-react";
import Link from "next/link";
import { useState } from "react";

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
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import useProject from "@/hooks/use-project";
import useRefetch from "@/hooks/use-refetch";
import { api } from "@/trpc/react";

import ArchiveButton from "./archive-button";
import AskQuestionCard from "./ask-question-card";
import CommitLog from "./commit-log";
import InviteButton from "./invite-button";
import TeamMembers from "./team-members";

const formatDate = (date: Date | null | undefined) =>
  date ? formatDistanceToNow(date, { addSuffix: true }) : "Not available";

const DashboardPage = () => {
  const { project, projects } = useProject();
  const [activeTab, setActiveTab] = useState("overview");
  const projectId = project?.id;

  const overviewQuery = api.project.getDashboardOverview.useQuery(
    { projectId: projectId ?? "" },
    { enabled: Boolean(projectId), refetchOnWindowFocus: false },
  );
  const activityQuery = api.project.getProjectActivity.useQuery(
    { projectId: projectId ?? "", take: 12 },
    {
      enabled: Boolean(projectId && activeTab === "activity"),
      refetchOnWindowFocus: false,
    },
  );
  const refetch = useRefetch();
  const reindexRepository = api.project.reindexRepository.useMutation({
    onSuccess: async (result) => {
      toast.success(`Indexed ${result.filesIndexed} repository files`);
      await refetch();
    },
    onError: (error) => {
      toast.error(
        `Re-indexing failed: ${error.message.length > 140 ? `${error.message.slice(0, 140)}…` : error.message}`,
      );
    },
  });

  if (!projects) {
    return (
      <div className="mx-auto max-w-6xl space-y-6 p-6">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-36 w-full" />
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton key={index} className="h-28" />
          ))}
        </div>
      </div>
    );
  }

  if (projects.length === 0) {
    return (
      <div className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-center justify-center gap-4 px-6 text-center">
        <div className="rounded-full bg-primary/10 p-4">
          <Github className="size-8 text-primary" />
        </div>
        <h1 className="text-2xl font-semibold">
          Connect a repository to begin
        </h1>
        <p className="text-muted-foreground">
          Your repository status, recent activity, and code intelligence will
          appear here after you connect a project.
        </p>
        <Button asChild>
          <Link href="/create">Connect repository</Link>
        </Button>
      </div>
    );
  }

  if (!project) {
    return (
      <div className="mx-auto flex min-h-[60vh] max-w-xl flex-col items-center justify-center gap-4 px-6 text-center">
        <h1 className="text-2xl font-semibold">Choose a repository</h1>
        <p className="text-muted-foreground">
          Select a project from the sidebar to see its repository intelligence.
        </p>
      </div>
    );
  }

  if (overviewQuery.isError) {
    return (
      <div className="mx-auto max-w-6xl p-6">
        <ErrorBanner
          title="Unable to load repository overview"
          error={overviewQuery.error}
          onRetry={() => overviewQuery.refetch()}
          retryLabel="Try again"
        />
      </div>
    );
  }

  const overview = overviewQuery.data;
  const stats = overview
    ? [
        {
          label: "Indexed chunks",
          value: overview._count.SourceCodeEmbeddings,
          icon: Code2,
        },
        {
          label: "Commits tracked",
          value: overview._count.commits,
          icon: GitCommitHorizontal,
        },
        {
          label: "Saved questions",
          value: overview._count.savedQuestions,
          icon: CircleHelp,
        },
        {
          label: "Project members",
          value: overview._count.userToProjects,
          icon: Users,
        },
      ]
    : [];

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
      <header className="flex flex-col justify-between gap-4 sm:flex-row sm:items-start">
        <div className="min-w-0">
          <p className="text-sm font-medium text-muted-foreground">
            Repository overview
          </p>
          <h1 className="mt-1 truncate text-3xl font-semibold tracking-tight">
            {project.name}
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            Repository intelligence and recent engineering activity.
          </p>
        </div>
        <div className="flex shrink-0 flex-wrap items-center gap-2">
          <TeamMembers />
          <InviteButton />
          <Button
            variant="outline"
            size="sm"
            disabled={
              !project.githubUrl ||
              overview?.indexStatus === "RUNNING" ||
              reindexRepository.isPending
            }
            onClick={() => reindexRepository.mutate({ projectId: project.id })}
          >
            <RefreshCw
              className={`mr-2 size-4 ${reindexRepository.isPending ? "animate-spin" : ""}`}
            />
            {reindexRepository.isPending ? "Indexing…" : "Re-index"}
          </Button>
          <ArchiveButton />
        </div>
      </header>

      <Card className="overflow-hidden">
        <CardContent className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center">
          <div className="flex min-w-0 flex-1 items-center gap-3.5">
            <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-muted">
              <Github className="size-5" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-sm font-medium">Connected GitHub repository</p>
              {project.githubUrl ? (
                <a
                  className="mt-0.5 flex max-w-full items-center gap-1 text-sm text-primary hover:underline"
                  href={project.githubUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  <span className="truncate">{project.githubUrl}</span>
                  <ArrowUpRight className="size-3.5 shrink-0" />
                </a>
              ) : (
                <p className="mt-0.5 text-sm text-muted-foreground">
                  No GitHub URL is configured.
                </p>
              )}
            </div>
          </div>
          <IndexStatus
            status={overview?.indexStatus}
            lastIndexedAt={overview?.lastIndexedAt}
          />
        </CardContent>
      </Card>

      {overview?.indexStatus === "FAILED" && overview.indexError && (
        <ErrorBanner
          title="Repository indexing failed"
          error={overview.indexError}
          onRetry={() => reindexRepository.mutate({ projectId: project.id })}
          retryLabel="Re-index now"
          isRetrying={reindexRepository.isPending}
        />
      )}

      {overviewQuery.isLoading ? (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {Array.from({ length: 4 }, (_, index) => (
            <Skeleton key={index} className="h-28" />
          ))}
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {stats.map(({ label, value, icon: Icon }) => (
            <Card key={label}>
              <CardContent className="flex items-center justify-between p-5">
                <div>
                  <p className="text-sm text-muted-foreground">{label}</p>
                  <p className="mt-1 text-2xl font-semibold tabular-nums">
                    {value}
                  </p>
                </div>
                <div className="rounded-lg bg-primary/10 p-2.5 text-primary">
                  <Icon className="size-5" />
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Tabs value={activeTab} onValueChange={setActiveTab}>
        <TabsList>
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="activity">Activity</TabsTrigger>
          <TabsTrigger value="settings">Repository details</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="mt-5 space-y-6">
          <section aria-labelledby="assistant-heading">
            <div className="mb-3">
              <h2 id="assistant-heading" className="text-xl font-semibold">
                Ask about this repository
              </h2>
              <p className="text-sm text-muted-foreground">
                Answers are generated from indexed repository content.
              </p>
            </div>
            {overview && overview._count.SourceCodeEmbeddings > 0 ? (
              <AskQuestionCard />
            ) : (
              <IndexingNotice
                status={overview?.indexStatus}
                error={overview?.indexError}
                onRetry={() => reindexRepository.mutate({ projectId: project.id })}
                isRetrying={reindexRepository.isPending}
              />
            )}
          </section>

          <section aria-labelledby="commits-heading">
            <div className="mb-3">
              <h2 id="commits-heading" className="text-xl font-semibold">
                Recent commits
              </h2>
              <p className="text-sm text-muted-foreground">
                Latest commits tracked for this repository.
              </p>
            </div>
            <Card>
              <CardContent className="p-5">
                <CommitLog canSummarize={overview?.canSummarize ?? false} />
              </CardContent>
            </Card>
          </section>
        </TabsContent>

        <TabsContent value="activity" className="mt-5">
          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2">
                <Activity className="size-5" />
                Recent activity
              </CardTitle>
              <CardDescription>
                Recent commits, questions, and audit events for this repository.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {activityQuery.isLoading ? (
                <div className="space-y-3">
                  {Array.from({ length: 4 }, (_, index) => (
                    <Skeleton key={index} className="h-16 w-full" />
                  ))}
                </div>
              ) : activityQuery.isError ? (
                <ErrorBanner
                  title="Unable to load activity"
                  error={activityQuery.error}
                  onRetry={() => activityQuery.refetch()}
                />
              ) : activityQuery.data?.length ? (
                <ol className="divide-y">
                  {activityQuery.data.map((event) => (
                    <li
                      key={event.id}
                      className="flex gap-3 py-4 first:pt-0 last:pb-0"
                    >
                      <ActivityIcon type={event.type} />
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1">
                          <p className="font-medium capitalize">
                            {event.title}
                          </p>
                          <time
                            className="text-xs text-muted-foreground"
                            dateTime={event.createdAt.toISOString()}
                          >
                            {formatDate(event.createdAt)}
                          </time>
                        </div>
                        <p className="mt-1 line-clamp-2 break-words text-sm text-muted-foreground">
                          {event.description}
                        </p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          by {event.actor}
                        </p>
                      </div>
                    </li>
                  ))}
                </ol>
              ) : (
                <EmptyState
                  title="No activity yet"
                  description="Commits, repository questions, and project actions will appear here when recorded."
                />
              )}
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="settings" className="mt-5">
          <Card>
            <CardHeader>
              <CardTitle>Repository details</CardTitle>
              <CardDescription>
                Current values stored for this project.
              </CardDescription>
            </CardHeader>
            <CardContent>
              {overviewQuery.isLoading ? (
                <div className="space-y-3">
                  <Skeleton className="h-12 w-full" />
                  <Skeleton className="h-12 w-full" />
                  <Skeleton className="h-12 w-full" />
                </div>
              ) : overview ? (
                <dl className="divide-y">
                  <DetailRow label="Project name" value={overview.name} />
                  <DetailRow
                    label="Repository URL"
                    value={overview.githubUrl ?? "Not configured"}
                  />
                  <DetailRow
                    label="Default branch"
                    value={overview.defaultBranch ?? "Not discovered"}
                  />
                  <DetailRow
                    label="Indexed commit"
                    value={overview.indexedCommitSha ?? "Not indexed"}
                  />
                  <DetailRow
                    label="Index status"
                    value={overview.indexStatus.toLowerCase()}
                  />
                  <DetailRow
                    label="Last indexed"
                    value={formatDate(overview.lastIndexedAt)}
                  />
                  <DetailRow
                    label="Project created"
                    value={formatDate(overview.createdAt)}
                  />
                </dl>
              ) : (
                <EmptyState
                  title="Repository details unavailable"
                  description="Refresh the page to try again."
                />
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </main>
  );
};

function IndexStatus({
  status,
  lastIndexedAt,
}: {
  status: string | undefined;
  lastIndexedAt: Date | null | undefined;
}) {
  if (!status) {
    return (
      <div className="flex shrink-0 items-center gap-2 text-sm text-muted-foreground">
        <LoaderCircle className="size-4 animate-spin" />
        Loading status…
      </div>
    );
  }

  const isComplete = status === "SUCCEEDED";
  const isFailed = status === "FAILED";
  const isRunning = status === "RUNNING" || status === "QUEUED";
  const Icon = isComplete
    ? CheckCircle2
    : isFailed
      ? AlertCircle
      : isRunning
        ? LoaderCircle
        : Clock3;

  return (
    <div className="flex shrink-0 items-center gap-2.5 sm:text-right">
      <Badge
        variant={isFailed ? "destructive" : isComplete ? "secondary" : "outline"}
        className="gap-1.5 px-2.5 py-1 text-xs font-medium capitalize"
      >
        <Icon
          className={`size-3.5 ${
            isComplete
              ? "text-emerald-600"
              : isFailed
                ? ""
                : isRunning
                  ? "animate-spin text-primary"
                  : "text-muted-foreground"
          }`}
        />
        {status.toLowerCase()}
      </Badge>
      <span className="text-xs text-muted-foreground">
        {isComplete
          ? `Updated ${formatDate(lastIndexedAt)}`
          : isFailed
            ? "Action needed"
            : isRunning
              ? "In progress"
              : "Not indexed"}
      </span>
    </div>
  );
}

function IndexingNotice({
  status,
  error,
  onRetry,
  isRetrying,
}: {
  status: string | undefined;
  error: string | null | undefined;
  onRetry?: () => void;
  isRetrying?: boolean;
}) {
  if (status === "FAILED") {
    return (
      <ErrorBanner
        title="Repository indexing failed"
        error={error ?? "Indexing could not complete."}
        onRetry={onRetry}
        retryLabel="Retry indexing"
        isRetrying={isRetrying}
      />
    );
  }

  return (
    <Alert>
      <Clock3 className="size-4" />
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
        <div>
          <AlertTitle>Repository is not indexed yet</AlertTitle>
          <AlertDescription>
            Repository questions become available after indexing completes.
          </AlertDescription>
        </div>
        {onRetry && (
          <Button
            size="sm"
            variant="outline"
            onClick={onRetry}
            disabled={isRetrying}
            className="shrink-0"
          >
            <RefreshCw
              className={`mr-1.5 size-3.5 ${isRetrying ? "animate-spin" : ""}`}
            />
            {isRetrying ? "Indexing…" : "Index now"}
          </Button>
        )}
      </div>
    </Alert>
  );
}

function ActivityIcon({ type }: { type: "commit" | "question" | "audit" }) {
  const Icon =
    type === "commit"
      ? GitCommitHorizontal
      : type === "question"
        ? CircleHelp
        : Activity;
  return (
    <span className="mt-0.5 rounded-md bg-muted p-2 text-muted-foreground">
      <Icon className="size-4" />
    </span>
  );
}

function DetailRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-1 py-3 first:pt-0 last:pb-0 sm:flex-row sm:items-center sm:justify-between">
      <dt className="text-sm text-muted-foreground">{label}</dt>
      <dd className="max-w-full break-all text-sm font-medium sm:max-w-[70%] sm:text-right">
        {value}
      </dd>
    </div>
  );
}

function EmptyState({
  title,
  description,
}: {
  title: string;
  description: string;
}) {
  return (
    <div className="rounded-lg border border-dashed px-6 py-10 text-center">
      <p className="font-medium">{title}</p>
      <p className="mx-auto mt-1 max-w-md text-sm text-muted-foreground">
        {description}
      </p>
    </div>
  );
}

export default DashboardPage;
