"use client";

import { AlertCircle, ChevronDown, RefreshCw } from "lucide-react";
import { useState } from "react";

import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { formatUserFriendlyError } from "@/lib/error-messages";

interface ErrorBannerProps {
  error: unknown;
  title?: string;
  onRetry?: () => void;
  retryLabel?: string;
  isRetrying?: boolean;
  className?: string;
}

export function ErrorBanner({
  error,
  title,
  onRetry,
  retryLabel = "Retry",
  isRetrying = false,
  className,
}: ErrorBannerProps) {
  const [showDetails, setShowDetails] = useState(false);
  const formatted = formatUserFriendlyError(error);

  return (
    <Alert variant="destructive" className={className}>
      <AlertCircle className="size-4" />
      <div className="flex flex-col justify-between gap-3 sm:flex-row sm:items-start">
        <div className="min-w-0 flex-1 space-y-1.5">
          <AlertTitle className="leading-snug">
            {title ?? formatted.title}
          </AlertTitle>
          <AlertDescription className="space-y-2 text-sm">
            <p className="leading-relaxed break-words">{formatted.summary}</p>
            {formatted.hint && (
              <p className="text-xs leading-relaxed opacity-90">
                {formatted.hint}
              </p>
            )}
            {formatted.raw && (
              <div className="pt-1">
                <button
                  type="button"
                  onClick={() => setShowDetails((prev) => !prev)}
                  className="inline-flex items-center gap-1 text-xs font-medium underline underline-offset-4 opacity-85 hover:opacity-100"
                >
                  {showDetails ? "Hide technical details" : "Show technical details"}
                  <ChevronDown
                    className={`size-3 transition-transform ${showDetails ? "rotate-180" : ""}`}
                  />
                </button>
                {showDetails && (
                  <pre className="mt-2 max-h-40 overflow-auto whitespace-pre-wrap break-all rounded-md border border-destructive/30 bg-destructive/5 p-2.5 font-mono text-[11px] leading-relaxed">
                    {formatted.raw}
                  </pre>
                )}
              </div>
            )}
          </AlertDescription>
        </div>
        {onRetry && (
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={onRetry}
            disabled={isRetrying}
            className="shrink-0 border-destructive/40 bg-background text-foreground hover:bg-destructive/10"
          >
            <RefreshCw
              className={`mr-1.5 size-3.5 ${isRetrying ? "animate-spin" : ""}`}
            />
            {isRetrying ? "Retrying…" : retryLabel}
          </Button>
        )}
      </div>
    </Alert>
  );
}
