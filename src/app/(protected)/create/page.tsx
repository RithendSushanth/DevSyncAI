"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import {
  ArrowUpRight,
  Check,
  FileCode2,
  Github,
  LoaderCircle,
  ShieldCheck,
} from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { z } from "zod";

import { ErrorBanner } from "@/components/error-banner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import useRefetch from "@/hooks/use-refetch";
import useProject from "@/hooks/use-project";
import { formatUserFriendlyError } from "@/lib/error-messages";
import { parseGitHubRepositoryUrl } from "@/lib/github-url";
import { api } from "@/trpc/react";
import { toast } from "sonner";

const formSchema = z.object({
  projectName: z.string().trim().min(1, "Enter a repository name").max(100),
  repoUrl: z
    .string()
    .trim()
    .superRefine((value, context) => {
      try {
        parseGitHubRepositoryUrl(value);
      } catch (error) {
        context.addIssue({
          code: z.ZodIssueCode.custom,
          message:
            error instanceof Error ? error.message : "Enter a valid GitHub URL",
        });
      }
    }),
});

type FormInput = z.infer<typeof formSchema>;

const CreatePage = () => {
  const router = useRouter();
  const refetch = useRefetch();
  const { setProjectId } = useProject();
  const createProject = api.project.createProject.useMutation();
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors },
  } = useForm<FormInput>({ resolver: zodResolver(formSchema) });

  const onSubmit = (data: FormInput) => {
    createProject.mutate(
      { githubUrl: data.repoUrl, name: data.projectName },
      {
        onSuccess: async (project) => {
          setProjectId(project.id);
          if (project.indexStatus === "SUCCEEDED") {
            toast.success("Repository connected and indexed");
          } else if (project.indexStatus === "FAILED") {
            toast.warning(
              "Repository was added, but indexing did not finish. Check the dashboard status and retry.",
            );
          } else {
            toast.info(
              "Repository connected. Indexing is still in progress; check the dashboard for updates.",
            );
          }
          reset();
          await refetch();
          router.push("/dashboard");
        },
        onError: (error) => {
          const formatted = formatUserFriendlyError(error);
          toast.error(`Could not connect repository: ${formatted.summary}`);
        },
      },
    );
  };

  return (
    <main className="mx-auto max-w-5xl space-y-8 px-4 py-8 sm:px-6">
      <header className="space-y-2">
        <p className="text-sm font-medium text-muted-foreground">
          Repositories
        </p>
        <h1 className="text-3xl font-semibold tracking-tight">
          Connect a repository
        </h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Add a GitHub repository to index its source and ask questions with
          file-level references.
        </p>
      </header>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.3fr)_minmax(260px,0.7fr)]">
        <Card>
          <CardHeader>
            <div className="mb-1 flex size-10 items-center justify-center rounded-lg bg-muted">
              <Github className="size-5" />
            </div>
            <CardTitle>Repository details</CardTitle>
            <CardDescription>
              Enter the canonical GitHub repository URL. No token is requested
              or sent from your browser.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleSubmit(onSubmit)} className="space-y-5">
              <div className="space-y-2">
                <Label htmlFor="projectName">Display name</Label>
                <Input
                  id="projectName"
                  placeholder="Payments API"
                  autoComplete="off"
                  aria-invalid={Boolean(errors.projectName)}
                  aria-describedby={
                    errors.projectName ? "project-name-error" : undefined
                  }
                  {...register("projectName")}
                />
                {errors.projectName && (
                  <p
                    id="project-name-error"
                    className="text-sm text-destructive"
                  >
                    {errors.projectName.message}
                  </p>
                )}
              </div>
              <div className="space-y-2">
                <Label htmlFor="repoUrl">GitHub URL</Label>
                <Input
                  id="repoUrl"
                  type="url"
                  placeholder="https://github.com/acme/payments-api"
                  autoComplete="url"
                  aria-invalid={Boolean(errors.repoUrl)}
                  aria-describedby={
                    errors.repoUrl ? "repo-url-error" : undefined
                  }
                  {...register("repoUrl")}
                />
                {errors.repoUrl && (
                  <p id="repo-url-error" className="text-sm text-destructive">
                    {errors.repoUrl.message}
                  </p>
                )}
              </div>

              {createProject.isError && (
                <ErrorBanner
                  title="Repository connection failed"
                  error={createProject.error}
                />
              )}

              {createProject.isPending && (
                <div className="rounded-lg border bg-muted/40 p-3.5 text-xs text-muted-foreground space-y-1">
                  <p className="font-medium text-foreground flex items-center gap-1.5">
                    <LoaderCircle className="size-3.5 animate-spin text-primary" />
                    Processing repository…
                  </p>
                  <p>
                    Discovering branch tree, extracting code chunks, generating embeddings, and syncing recent commits. This can take up to a minute for larger repositories.
                  </p>
                </div>
              )}

              <Button
                type="submit"
                className="w-full"
                disabled={createProject.isPending}
              >
                {createProject.isPending ? (
                  <>
                    <LoaderCircle className="mr-2 size-4 animate-spin" />
                    Connecting and indexing…
                  </>
                ) : (
                  <>
                    Connect repository
                    <ArrowUpRight className="ml-2 size-4" />
                  </>
                )}
              </Button>
            </form>
          </CardContent>
        </Card>

        <aside className="space-y-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">What gets indexed</CardTitle>
              <CardDescription>
                Repository files are filtered before embedding.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="flex items-start gap-3">
                <FileCode2 className="mt-0.5 size-4 shrink-0 text-primary" />
                <p className="text-sm text-muted-foreground">
                  Supported source and configuration files are split into
                  bounded, line-aware chunks.
                </p>
              </div>
              <div className="flex items-start gap-3">
                <ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" />
                <p className="text-sm text-muted-foreground">
                  Binary files, generated directories, lockfiles, oversized
                  files, and environment secrets are excluded.
                </p>
              </div>
            </CardContent>
          </Card>
          <Alert>
            <Check className="size-4" />
            <AlertTitle>Private repository access</AlertTitle>
            <AlertDescription>
              Private repositories require a server-side GitHub token with
              repository read access.{" "}
              <Link
                className="font-medium text-primary underline-offset-4 hover:underline"
                href="https://github.com/settings/tokens"
                target="_blank"
                rel="noreferrer"
              >
                Manage GitHub tokens
              </Link>
            </AlertDescription>
          </Alert>
        </aside>
      </div>
    </main>
  );
};

export default CreatePage;
