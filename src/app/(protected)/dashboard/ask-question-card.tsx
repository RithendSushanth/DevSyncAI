"use client";

import MDEditor from "@uiw/react-md-editor";
import { readStreamableValue } from "ai/rsc";
import {
  Check,
  Copy,
  HelpCircle,
  LoaderCircle,
  RotateCcw,
  Save,
  Send,
  Sparkles,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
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
import { Textarea } from "@/components/ui/textarea";
import useProject from "@/hooks/use-project";
import useRefetch from "@/hooks/use-refetch";
import { api } from "@/trpc/react";

import CodeReferences, { type CodeReference } from "./code-references";
import { askQuestion } from "./actions";

const sampleQuestions = [
  "Where is authentication handled and how are requests authorized?",
  "How does repository indexing and code chunking work?",
  "What are the main database models and relationships?",
  "How does GitHub pull request synchronization operate?",
];

type ConversationMessage = {
  role: "user" | "assistant";
  content: string;
};

const AskQuestionCard = () => {
  const { project } = useProject();
  const activeProjectId = useRef(project?.id);
  const requestGeneration = useRef(0);
  const [question, setQuestion] = useState("");
  const [answer, setAnswer] = useState("");
  const [references, setReferences] = useState<CodeReference[]>([]);
  const [isAsking, setIsAsking] = useState(false);
  const [copied, setCopied] = useState(false);
  const [answerError, setAnswerError] = useState<string | null>(null);
  const [conversationHistory, setConversationHistory] = useState<
    ConversationMessage[]
  >([]);
  const saveAnswer = api.project.saveAnswer.useMutation();
  const refetch = useRefetch();

  useEffect(() => {
    activeProjectId.current = project?.id;
    requestGeneration.current += 1;
    setQuestion("");
    setConversationHistory([]);
    setAnswer("");
    setReferences([]);
    setAnswerError(null);
    setIsAsking(false);
  }, [project?.id]);

  const handleAsk = async (queryText?: string) => {
    const textToAsk = queryText ?? question;
    if (!project?.id || !textToAsk.trim() || isAsking) return;
    const requestId = ++requestGeneration.current;
    const requestProjectId = project.id;
    const recentHistory =
      activeProjectId.current === project.id
        ? conversationHistory.slice(-6)
        : [];

    if (queryText) {
      setQuestion(queryText);
    }

    setAnswer("");
    setReferences([]);
    setAnswerError(null);
    setIsAsking(true);

    try {
      const result = await askQuestion(textToAsk, project.id, recentHistory);
      if (
        requestGeneration.current !== requestId ||
        activeProjectId.current !== requestProjectId
      ) {
        return;
      }
      setReferences(result.filesReferences);
      let generatedAnswer = "";
      for await (const delta of readStreamableValue(result.output)) {
        if (delta) {
          generatedAnswer += delta;
          if (
            requestGeneration.current === requestId &&
            activeProjectId.current === requestProjectId
          ) {
            setAnswer((current) => current + delta);
          }
        }
      }
      if (
        generatedAnswer.trim() &&
        requestGeneration.current === requestId &&
        activeProjectId.current === requestProjectId
      ) {
        setConversationHistory((current) =>
          [
            ...current,
            { role: "user" as const, content: textToAsk },
            { role: "assistant" as const, content: generatedAnswer },
          ].slice(-6),
        );
      }
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "The answer could not be generated.";
      if (
        requestGeneration.current === requestId &&
        activeProjectId.current === requestProjectId
      ) {
        setAnswerError(message);
        toast.error(message);
      }
    } finally {
      if (requestGeneration.current === requestId) {
        setIsAsking(false);
      }
    }
  };

  const onSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await handleAsk();
  };

  const onCopy = async () => {
    if (!answer) return;
    try {
      await navigator.clipboard.writeText(answer);
      setCopied(true);
      toast.success("Answer copied to clipboard");
      setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error("Could not copy answer to clipboard");
    }
  };

  const onSave = () => {
    if (!project?.id || !answer.trim() || !question.trim()) return;

    saveAnswer.mutate(
      {
        projectId: project.id,
        question,
        answer,
        filesReferences: references,
      },
      {
        onSuccess: async () => {
          toast.success("Answer saved to this repository");
          await refetch();
        },
        onError: (error) =>
          toast.error(`Could not save answer: ${error.message}`),
      },
    );
  };

  return (
    <div className="space-y-5">
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2 text-base">
            <Sparkles className="size-4 text-primary" />
            Ask your codebase
          </CardTitle>
          <CardDescription>
            Ask a specific question. Answers use retrieved repository code and
            include source references with exact line numbers.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {conversationHistory.length > 0 && (
            <div className="flex flex-wrap items-center justify-between gap-2 rounded-md border bg-muted/30 px-3 py-2">
              <p className="text-xs text-muted-foreground">
                Follow-up context is enabled for the last{" "}
                {conversationHistory.length} conversation messages. Answers are
                still grounded in freshly retrieved repository code.
              </p>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={isAsking}
                onClick={() => setConversationHistory([])}
              >
                Clear context
              </Button>
            </div>
          )}
          <form onSubmit={onSubmit} className="space-y-3">
            <Textarea
              value={question}
              onChange={(event) => setQuestion(event.target.value)}
              placeholder="e.g. Where is authentication handled, and how does a request get authorized?"
              maxLength={4000}
              rows={3}
              disabled={isAsking || !project?.id}
              aria-label="Question about this repository"
            />
            <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-center">
              <span className="text-xs text-muted-foreground">
                {project?.id
                  ? "Repository source code is treated as untrusted evidence."
                  : "Select a repository from the sidebar to ask questions."}
              </span>
              <Button
                type="submit"
                disabled={isAsking || !question.trim() || !project?.id}
              >
                {isAsking ? (
                  <LoaderCircle className="mr-2 size-4 animate-spin" />
                ) : (
                  <Send className="mr-2 size-4" />
                )}
                {isAsking ? "Searching and answering…" : "Ask question"}
              </Button>
            </div>
          </form>

          {project?.id && !isAsking && !answer && (
            <div className="space-y-1.5 border-t pt-3">
              <p className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
                <HelpCircle className="size-3.5" />
                Sample questions:
              </p>
              <div className="flex flex-wrap gap-1.5">
                {sampleQuestions.map((sample) => (
                  <button
                    key={sample}
                    type="button"
                    onClick={() => handleAsk(sample)}
                    className="rounded-full border bg-muted/40 px-2.5 py-1 text-xs text-muted-foreground transition-colors hover:border-primary/50 hover:bg-muted hover:text-foreground"
                  >
                    {sample}
                  </button>
                ))}
              </div>
            </div>
          )}
        </CardContent>
      </Card>

      {answerError && (
        <ErrorBanner
          title="Answer generation failed"
          error={answerError}
          onRetry={() => handleAsk()}
          isRetrying={isAsking}
        />
      )}

      {(answer || isAsking) && (
        <Card className="overflow-hidden">
          <CardHeader className="flex flex-col justify-between gap-4 border-b bg-muted/20 pb-4 sm:flex-row sm:items-start">
            <div className="min-w-0 space-y-1">
              <CardTitle className="text-base">Answer</CardTitle>
              <CardDescription className="line-clamp-2 break-words">
                {question}
              </CardDescription>
            </div>
            <div className="flex shrink-0 flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  setAnswer("");
                  setReferences([]);
                  setAnswerError(null);
                }}
                disabled={isAsking}
                title="Clear answer"
              >
                <RotateCcw className="mr-1.5 size-3.5" />
                Clear
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onCopy}
                disabled={!answer.trim() || isAsking}
                title="Copy markdown answer"
              >
                {copied ? (
                  <Check className="mr-1.5 size-3.5 text-emerald-600" />
                ) : (
                  <Copy className="mr-1.5 size-3.5" />
                )}
                {copied ? "Copied" : "Copy"}
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={onSave}
                disabled={isAsking || !answer.trim() || saveAnswer.isPending}
              >
                <Save className="mr-1.5 size-3.5" />
                {saveAnswer.isPending ? "Saving…" : "Save"}
              </Button>
            </div>
          </CardHeader>
          <CardContent className="space-y-6 p-5 sm:p-6">
            {answer ? (
              <div data-color-mode="light" className="min-w-0">
                <MDEditor.Markdown source={answer} />
              </div>
            ) : (
              <div className="flex items-center gap-2.5 py-4 text-sm text-muted-foreground">
                <LoaderCircle className="size-4 animate-spin text-primary" />
                Retrieving relevant code chunks and synthesizing response…
              </div>
            )}
            {references.length > 0 && (
              <section className="space-y-3 border-t pt-5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-medium">Retrieved Sources</h3>
                    <p className="text-sm text-muted-foreground">
                      Repository sections used to ground this answer.
                    </p>
                  </div>
                  <Badge variant="outline" className="text-xs">
                    {references.length}{" "}
                    {references.length === 1 ? "reference" : "references"}
                  </Badge>
                </div>
                <CodeReferences filesReferences={references} />
              </section>
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
};

export default AskQuestionCard;
