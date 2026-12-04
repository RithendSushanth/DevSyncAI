"use client";

import {
  AlertCircle,
  CircleHelp,
  Code2,
  GitCommitHorizontal,
} from "lucide-react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import useProject from "@/hooks/use-project";
import { api } from "@/trpc/react";

const BillingPage = () => {
  const { project } = useProject();
  const overviewQuery = api.project.getDashboardOverview.useQuery(
    { projectId: project?.id ?? "" },
    { enabled: Boolean(project?.id) },
  );
  const overview = overviewQuery.data;

  const usage = overview
    ? [
        {
          title: "Indexed code chunks",
          value: overview._count.SourceCodeEmbeddings,
          icon: Code2,
        },
        {
          title: "Tracked commits",
          value: overview._count.commits,
          icon: GitCommitHorizontal,
        },
        {
          title: "Saved answers",
          value: overview._count.savedQuestions,
          icon: CircleHelp,
        },
      ]
    : [];

  return (
    <main className="mx-auto max-w-6xl space-y-8 px-4 py-6 sm:px-6">
      <header className="space-y-2">
        <p className="text-sm font-medium text-muted-foreground">Workspace</p>
        <h1 className="text-3xl font-semibold tracking-tight">
          Plan and usage
        </h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Review repository activity and the current availability of billing
          features.
        </p>
      </header>

      <Alert>
        <AlertCircle className="size-4" />
        <AlertTitle>Billing is not enabled</AlertTitle>
        <AlertDescription>
          This application does not currently have a billing provider or paid
          plan management configured. No waitlist or payment action is available
          here.
        </AlertDescription>
      </Alert>

      {!project ? (
        <Card className="border-dashed">
          <CardContent className="py-10 text-center text-sm text-muted-foreground">
            Select a repository to see its current indexed usage.
          </CardContent>
        </Card>
      ) : overviewQuery.isLoading ? (
        <div className="grid gap-4 sm:grid-cols-3">
          {[0, 1, 2].map((item) => (
            <Skeleton key={item} className="h-28" />
          ))}
        </div>
      ) : overviewQuery.isError ? (
        <Alert variant="destructive">
          <AlertTitle>Usage could not be loaded</AlertTitle>
          <AlertDescription>{overviewQuery.error.message}</AlertDescription>
        </Alert>
      ) : (
        <section className="space-y-4">
          <div>
            <h2 className="font-semibold">{project.name}</h2>
            <p className="text-sm text-muted-foreground">
              Counts are based on data currently stored for this repository.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            {usage.map(({ title, value, icon: Icon }) => (
              <Card key={title}>
                <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                  <CardDescription>{title}</CardDescription>
                  <Icon className="size-4 text-muted-foreground" />
                </CardHeader>
                <CardContent>
                  <CardTitle className="text-2xl tabular-nums">
                    {value}
                  </CardTitle>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>
      )}
    </main>
  );
};

export default BillingPage;
