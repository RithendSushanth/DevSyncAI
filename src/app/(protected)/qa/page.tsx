"use client";

import MDEditor from "@uiw/react-md-editor";
import { formatDistanceToNow } from "date-fns";
import { BookOpenText, Check, CircleHelp, Copy } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { z } from "zod";

import { ErrorBanner } from "@/components/error-banner";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
  SheetTrigger,
} from "@/components/ui/sheet";
import { Skeleton } from "@/components/ui/skeleton";
import Link from "next/link";
import useProject from "@/hooks/use-project";
import { api } from "@/trpc/react";

import AskQuestionCard from "../dashboard/ask-question-card";
import CodeReferences from "../dashboard/code-references";

const savedReferenceSchema = z.object({
  fileName: z.string(),
  sourceCode: z.string(),
  summary: z.string(),
  startLine: z.number().int().positive().nullable().optional(),
  endLine: z.number().int().positive().nullable().optional(),
  language: z.string().nullable().optional(),
  branch: z.string().nullable().optional(),
  githubUrl: z.string().nullable().optional(),
});

const savedReferencesSchema = z.array(savedReferenceSchema);

const QAPage = () => {
  const { projectId } = useProject();
  const [questionIndex, setQuestionIndex] = useState<number | null>(null);
  const questionsQuery = api.project.getQuestions.useQuery(
    { projectId: projectId ?? "" },
    { enabled: Boolean(projectId) },
  );
  const questions = questionsQuery.data ?? [];
  const question =
    questionIndex === null ? undefined : questions[questionIndex];
  const parsedReferences = savedReferencesSchema.safeParse(
    question?.filesReferences ?? [],
  );

  return (
    <main className="mx-auto max-w-6xl space-y-8 px-4 py-6 sm:px-6">
      <header className="space-y-2">
        <p className="text-sm font-medium text-muted-foreground">
          Repository assistant
        </p>
        <h1 className="text-3xl font-semibold tracking-tight">
          Ask your codebase
        </h1>
        <p className="max-w-2xl text-sm text-muted-foreground">
          Ask questions grounded in indexed source code, then revisit the
          answers and their file references here.
        </p>
      </header>

      {!projectId && (
        <Alert>
          <AlertTitle>Select a repository</AlertTitle>
          <AlertDescription className="flex flex-wrap items-center justify-between gap-3">
            Choose a repository in the sidebar, or connect one to start asking
            code questions.
            <Button asChild size="sm" variant="outline">
              <Link href="/create">Connect repository</Link>
            </Button>
          </AlertDescription>
        </Alert>
      )}

      <AskQuestionCard />

      <section className="space-y-4">
        <div className="flex items-center gap-2">
          <BookOpenText className="size-4 text-muted-foreground" />
          <h2 className="text-lg font-semibold">Saved answers</h2>
          {questions.length > 0 && (
            <span className="text-sm tabular-nums text-muted-foreground">
              {questions.length}
            </span>
          )}
        </div>

        {questionsQuery.isLoading ? (
          <div className="grid gap-3 md:grid-cols-2">
            {[0, 1, 2, 3].map((item) => (
              <Skeleton key={item} className="h-32" />
            ))}
          </div>
        ) : questionsQuery.isError ? (
          <ErrorBanner
            title="Saved answers could not be loaded"
            error={questionsQuery.error}
            onRetry={() => questionsQuery.refetch()}
          />
        ) : questions.length === 0 ? (
          <Card className="border-dashed">
            <CardContent className="flex flex-col items-center gap-2 py-10 text-center">
              <CircleHelp className="size-8 text-muted-foreground" />
              <p className="font-medium">No saved answers yet</p>
              <p className="max-w-md text-sm text-muted-foreground">
                Ask a repository question above and save useful answers to build
                a reference for your team.
              </p>
            </CardContent>
          </Card>
        ) : (
          <Sheet>
            <div className="grid gap-4 md:grid-cols-2">
              {questions.map((savedQuestion, index) => (
                <SheetTrigger
                  asChild
                  key={savedQuestion.id}
                  onClick={() => setQuestionIndex(index)}
                >
                  <button
                    type="button"
                    className="block h-full w-full text-left"
                  >
                    <Card className="flex h-full flex-col justify-between transition-colors hover:border-primary/40">
                      <CardHeader className="pb-2">
                        <CardTitle className="line-clamp-2 break-words text-base leading-snug">
                          {savedQuestion.question}
                        </CardTitle>
                      </CardHeader>
                      <CardContent className="space-y-3">
                        <p className="line-clamp-3 break-words text-sm text-muted-foreground">
                          {savedQuestion.answer}
                        </p>
                        <p className="text-xs text-muted-foreground">
                          {formatDistanceToNow(savedQuestion.createdAt, {
                            addSuffix: true,
                          })}
                        </p>
                      </CardContent>
                    </Card>
                  </button>
                </SheetTrigger>
              ))}
            </div>

            {question && (
              <SheetContent className="flex w-full flex-col gap-0 p-0 sm:max-w-3xl">
                <SheetHeader className="border-b p-6 text-left">
                  <div className="flex items-start justify-between gap-4">
                    <div className="space-y-1">
                      <SheetTitle className="text-lg leading-snug">
                        {question.question}
                      </SheetTitle>
                      <SheetDescription>
                        Saved{" "}
                        {formatDistanceToNow(question.createdAt, {
                          addSuffix: true,
                        })}
                        {question.user && (
                          <>
                            {" "}by{" "}
                            {[question.user.firstName, question.user.lastName]
                              .filter(Boolean)
                              .join(" ") ||
                              question.user.emailAddress ||
                              "Team member"}
                          </>
                        )}
                      </SheetDescription>
                    </div>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(question.answer);
                          toast.success("Answer copied to clipboard");
                        } catch {
                          toast.error("Could not copy answer to clipboard");
                        }
                      }}
                    >
                      <Copy className="mr-1.5 size-3.5" />
                      Copy
                    </Button>
                  </div>
                </SheetHeader>
                <div className="flex-1 space-y-6 overflow-y-auto p-6">
                  <div data-color-mode="light" className="min-w-0">
                    <MDEditor.Markdown source={question.answer} />
                  </div>
                  {parsedReferences.success ? (
                    parsedReferences.data.length > 0 && (
                      <section className="space-y-3 border-t pt-5">
                        <h3 className="font-medium">Source references</h3>
                        <CodeReferences
                          filesReferences={parsedReferences.data}
                        />
                      </section>
                    )
                  ) : (
                    <Alert variant="destructive">
                      <AlertTitle>Saved references are unreadable</AlertTitle>
                      <AlertDescription>
                        The answer is available, but its source references do
                        not match the current format.
                      </AlertDescription>
                    </Alert>
                  )}
                </div>
              </SheetContent>
            )}
          </Sheet>
        )}
      </section>
    </main>
  );
};

export default QAPage;
