import { auth } from "@clerk/nextjs/server";
import {
  ArrowRight,
  Bot,
  Braces,
  GitBranch,
  Github,
  Search,
} from "lucide-react";
import Link from "next/link";

import { Button } from "@/components/ui/button";
import {
  Card,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

const capabilities = [
  {
    icon: GitBranch,
    title: "Repository context",
    description:
      "Index supported files from a GitHub repository, with incremental updates when file contents change.",
  },
  {
    icon: Search,
    title: "Hybrid retrieval",
    description:
      "Combine semantic similarity and keyword matching to find relevant code sections for a question.",
  },
  {
    icon: Bot,
    title: "Answers with sources",
    description:
      "Ask about your codebase and inspect the retrieved file excerpts, line ranges, and GitHub source links.",
  },
];

export default async function Home() {
  const { userId } = await auth();

  return (
    <main className="min-h-screen bg-background">
      <header className="mx-auto flex h-16 max-w-6xl items-center justify-between border-b px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2 font-semibold">
          <div className="flex size-8 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <Braces className="size-4" />
          </div>
          DevSyncAI
        </Link>
        <nav className="flex items-center gap-2">
          <Button asChild variant="ghost" size="sm">
            <Link href="/sign-in">Sign in</Link>
          </Button>
          <Button asChild size="sm">
            <Link href={userId ? "/dashboard" : "/sign-up"}>
              {userId ? "Open workspace" : "Get started"}
              <ArrowRight className="ml-2 size-4" />
            </Link>
          </Button>
        </nav>
      </header>

      <section className="mx-auto grid max-w-6xl gap-12 px-4 py-20 sm:px-6 md:py-28 lg:grid-cols-[1.1fr_0.9fr] lg:items-center">
        <div className="space-y-7">
          <p className="inline-flex items-center gap-2 rounded-full border bg-muted/40 px-3 py-1 text-xs font-medium text-muted-foreground">
            <Github className="size-3.5" />
            Repository intelligence for engineering teams
          </p>
          <div className="space-y-4">
            <h1 className="max-w-3xl text-4xl font-semibold tracking-tight sm:text-5xl md:text-6xl">
              Understand the code you inherited.
            </h1>
            <p className="max-w-xl text-lg leading-8 text-muted-foreground">
              Connect a GitHub repository, explore its indexed source, and get
              AI answers grounded in files you can inspect.
            </p>
          </div>
          <div className="flex flex-wrap gap-3">
            <Button asChild size="lg">
              <Link href={userId ? "/dashboard" : "/sign-up"}>
                {userId ? "Go to workspace" : "Start with a repository"}
                <ArrowRight className="ml-2 size-4" />
              </Link>
            </Button>
            <Button asChild variant="outline" size="lg">
              <Link href="/sign-in">Sign in</Link>
            </Button>
          </div>
          <p className="text-sm text-muted-foreground">
            Grounded code Q&A · Source links · Incremental indexing
          </p>
        </div>

        <Card className="overflow-hidden border-border/80 shadow-sm">
          <div className="flex items-center justify-between border-b bg-muted/40 px-5 py-3">
            <div className="flex items-center gap-2 text-sm font-medium">
              <div className="size-2 rounded-full bg-primary" />
              How it works
            </div>
            <span className="text-xs text-muted-foreground">
              Repository flow
            </span>
          </div>
          <div className="space-y-0 p-5">
            {[
              {
                step: "01",
                title: "Connect a repository",
                detail: "Choose the GitHub project you want to understand.",
              },
              {
                step: "02",
                title: "Index source files",
                detail: "Relevant files are filtered, chunked, and embedded.",
              },
              {
                step: "03",
                title: "Ask with context",
                detail:
                  "Answers include the file excerpts used to ground them.",
              },
            ].map((item, index) => (
              <div
                key={item.step}
                className="flex gap-4 py-5 first:pt-1 last:pb-1"
              >
                <div className="flex flex-col items-center">
                  <span className="flex size-8 items-center justify-center rounded-full border bg-background font-mono text-xs text-muted-foreground">
                    {item.step}
                  </span>
                  {index < 2 && <div className="mt-2 h-full w-px bg-border" />}
                </div>
                <div className="space-y-1 pb-2">
                  <h2 className="font-medium">{item.title}</h2>
                  <p className="text-sm leading-6 text-muted-foreground">
                    {item.detail}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </Card>
      </section>

      <section className="border-y bg-muted/20">
        <div className="mx-auto max-w-6xl px-4 py-16 sm:px-6">
          <div className="mb-8 max-w-xl space-y-2">
            <p className="text-sm font-medium text-primary">
              Built around your source
            </p>
            <h2 className="text-2xl font-semibold tracking-tight">
              A clearer way into an unfamiliar codebase.
            </h2>
            <p className="text-sm leading-6 text-muted-foreground">
              DevSyncAI focuses on making repository context visible and
              verifiable—not just producing a chat response.
            </p>
          </div>
          <div className="grid gap-4 md:grid-cols-3">
            {capabilities.map(({ icon: Icon, title, description }) => (
              <Card key={title} className="bg-card">
                <CardHeader>
                  <div className="mb-2 flex size-9 items-center justify-center rounded-md bg-primary/10 text-primary">
                    <Icon className="size-4" />
                  </div>
                  <CardTitle className="text-base">{title}</CardTitle>
                  <CardDescription className="leading-6">
                    {description}
                  </CardDescription>
                </CardHeader>
              </Card>
            ))}
          </div>
        </div>
      </section>

      <footer className="mx-auto flex max-w-6xl flex-col gap-3 px-4 py-8 text-sm text-muted-foreground sm:flex-row sm:items-center sm:justify-between sm:px-6">
        <p>DevSyncAI · Repository intelligence</p>
        <p>
          Answers can be incomplete; verify important conclusions against
          source.
        </p>
      </footer>
    </main>
  );
}
