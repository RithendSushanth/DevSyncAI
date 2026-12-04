import { ArrowUpRight, Braces, Code2, Github, Search } from "lucide-react";
import Link from "next/link";

import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";

const workflow = [
  {
    step: "01",
    icon: Github,
    title: "Connect a repository",
    description: "Choose the GitHub project you want to understand.",
  },
  {
    step: "02",
    icon: Code2,
    title: "Index source files",
    description: "Relevant code is filtered, chunked, and indexed.",
  },
  {
    step: "03",
    icon: Search,
    title: "Ask with context",
    description: "Explore answers alongside the code that supports them.",
  },
];

export const clerkAuthAppearance = {
  elements: {
    rootBox: "w-full",
    cardBox: "w-full shadow-none",
    card: "w-full border-0 bg-transparent p-0 shadow-none",
    header: "hidden",
    socialButtonsBlockButton:
      "h-11 rounded-md border-border bg-background text-foreground shadow-sm hover:bg-muted/50",
    formFieldLabel: "text-sm font-medium text-foreground",
    formFieldInput:
      "h-11 rounded-md border-input bg-background text-foreground shadow-none focus-visible:ring-2 focus-visible:ring-ring",
    formButtonPrimary:
      "h-11 rounded-md bg-primary text-primary-foreground shadow-sm hover:bg-primary/90",
    dividerLine: "bg-border",
    dividerText: "text-muted-foreground",
    footerActionLink: "font-medium text-primary hover:text-primary/80",
  },
};

interface AuthShellProps {
  eyebrow: string;
  headline: string;
  description: string;
  cardTitle: string;
  cardDescription: string;
  children: React.ReactNode;
}

export function AuthShell({
  eyebrow,
  headline,
  description,
  cardTitle,
  cardDescription,
  children,
}: AuthShellProps) {
  return (
    <main className="relative isolate min-h-screen overflow-hidden bg-background">
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 -z-10 overflow-hidden"
      >
        <div className="absolute -left-48 -top-48 size-96 rounded-full bg-muted/70 blur-3xl" />
        <div className="absolute -bottom-48 -right-48 size-96 rounded-full bg-primary/5 blur-3xl" />
      </div>

      <header className="mx-auto flex h-16 max-w-6xl items-center justify-between border-b px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2 font-semibold">
          <span className="flex size-8 items-center justify-center rounded-md bg-primary text-primary-foreground">
            <Braces className="size-4" />
          </span>
          DevSyncAI
        </Link>
        <Link
          href="/"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground transition-colors hover:text-foreground"
        >
          Back to home
          <ArrowUpRight className="size-3.5" />
        </Link>
      </header>

      <section className="mx-auto grid min-h-[calc(100svh-4rem)] max-w-6xl items-center gap-12 px-4 py-10 sm:px-6 sm:py-14 lg:grid-cols-[minmax(0,1.1fr)_minmax(24rem,0.9fr)] lg:gap-16">
        <div className="mx-auto w-full max-w-2xl space-y-7">
          <p className="inline-flex items-center gap-2 rounded-full border bg-background/80 px-3 py-1 text-xs font-medium text-muted-foreground shadow-sm">
            <Github className="size-3.5" />
            {eyebrow}
          </p>
          <div className="space-y-4">
            <h1 className="max-w-xl text-4xl font-semibold tracking-tight sm:text-5xl">
              {headline}
            </h1>
            <p className="max-w-xl text-base leading-7 text-muted-foreground sm:text-lg sm:leading-8">
              {description}
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
            {workflow.map(
              ({ step, icon: Icon, title, description: detail }) => (
                <div
                  key={step}
                  className="flex gap-3 rounded-xl border bg-card/80 p-4 shadow-sm"
                >
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-muted text-foreground">
                    <Icon className="size-4" />
                  </span>
                  <div className="space-y-1">
                    <p className="font-mono text-[11px] text-muted-foreground">
                      {step}
                    </p>
                    <h2 className="text-sm font-medium">{title}</h2>
                    <p className="text-xs leading-5 text-muted-foreground">
                      {detail}
                    </p>
                  </div>
                </div>
              ),
            )}
          </div>

          <p className="text-sm text-muted-foreground">
            Grounded code answers <span aria-hidden="true">·</span> Inspectable
            sources <span aria-hidden="true">·</span> Incremental indexing
          </p>
        </div>

        <Card className="mx-auto w-full max-w-lg border-border/70 bg-card/95 shadow-xl shadow-foreground/5">
          <CardHeader className="space-y-2 px-6 pb-2 pt-7 sm:px-8 sm:pt-8">
            <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted-foreground">
              Workspace access
            </p>
            <CardTitle className="text-2xl tracking-tight">
              {cardTitle}
            </CardTitle>
            <CardDescription className="leading-6">
              {cardDescription}
            </CardDescription>
          </CardHeader>
          <CardContent className="px-6 pb-7 sm:px-8 sm:pb-8">
            {children}
          </CardContent>
        </Card>
      </section>
    </main>
  );
}
