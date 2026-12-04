export type AuditCategory = "repository" | "ai" | "pull_request" | "access";
export type AuditSeverity = "info" | "success" | "warning" | "error";

export interface FormattedAuditEvent {
  category: AuditCategory;
  label: string;
  summary: string;
  severity: AuditSeverity;
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (value && typeof value === "object" && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

function asString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function asNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function formatAuditEvent(
  action: string,
  metadata: unknown,
): FormattedAuditEvent {
  const meta = asRecord(metadata);

  switch (action) {
    case "PROJECT_CREATED":
      return {
        category: "access",
        label: "Project created",
        summary: "Repository project initialized and owner assigned.",
        severity: "success",
      };

    case "PROJECT_ARCHIVED":
      return {
        category: "access",
        label: "Project archived",
        summary: "Repository was archived from active workspace.",
        severity: "warning",
      };

    case "PROJECT_MEMBER_ADDED": {
      const email = asString(meta?.targetEmail);
      const role = asString(meta?.role);
      const eventType = asString(meta?.event);
      if (eventType === "member_removed") {
        return {
          category: "access",
          label: "Member removed",
          summary: email
            ? `Removed ${email} from repository.`
            : "Removed a team member from repository.",
          severity: "warning",
        };
      }
      if (eventType === "role_updated") {
        return {
          category: "access",
          label: "Member role updated",
          summary:
            email && role
              ? `Updated ${email} to ${role}.`
              : role
                ? `Updated member role to ${role}.`
                : "Updated repository member role.",
          severity: "info",
        };
      }
      return {
        category: "access",
        label: "Member added",
        summary:
          email && role
            ? `Added ${email} as ${role}.`
            : email
              ? `Added ${email} to repository.`
              : "Added a team member to repository.",
        severity: "success",
      };
    }

    case "REPOSITORY_INDEX_STARTED":
      return {
        category: "repository",
        label: "Indexing started",
        summary: "Started repository tree discovery and code chunk embedding.",
        severity: "info",
      };

    case "REPOSITORY_INDEX_SUCCEEDED": {
      const indexed = asNumber(meta?.filesIndexed);
      const discovered = asNumber(meta?.filesDiscovered);
      const failed = asNumber(meta?.filesFailed);
      const parts: string[] = [];
      if (indexed !== null) {
        parts.push(
          discovered !== null
            ? `${indexed} of ${discovered} files indexed`
            : `${indexed} files indexed`,
        );
      }
      if (failed !== null && failed > 0) {
        parts.push(`${failed} failed`);
      }
      return {
        category: "repository",
        label: "Indexing succeeded",
        summary:
          parts.length > 0
            ? `${parts.join(", ")}.`
            : "Repository indexing completed.",
        severity: "success",
      };
    }

    case "REPOSITORY_INDEX_FAILED": {
      const msg = asString(meta?.message);
      return {
        category: "repository",
        label: "Indexing failed",
        summary: msg
          ? msg.length > 180
            ? `${msg.slice(0, 177)}…`
            : msg
          : "Repository indexing failed.",
        severity: "error",
      };
    }

    case "AI_QUESTION_ASKED": {
      const length = asNumber(meta?.questionLength);
      return {
        category: "ai",
        label: "Q&A query",
        summary:
          length !== null
            ? `Asked a codebase question (${length} chars).`
            : "Asked a codebase question.",
        severity: "info",
      };
    }

    case "AI_ANSWER_SAVED": {
      const qLen = asNumber(meta?.questionLength);
      const aLen = asNumber(meta?.answerLength);
      return {
        category: "ai",
        label: "Q&A answer saved",
        summary:
          qLen !== null && aLen !== null
            ? `Saved answer (${aLen} chars) for question (${qLen} chars).`
            : "Saved AI answer to repository knowledge base.",
        severity: "success",
      };
    }

    case "AI_AGENT_RUN_STARTED": {
      const agent = asString(meta?.agent);
      return {
        category: "ai",
        label: "Agent run started",
        summary: agent
          ? `Started ${agent} agent analysis.`
          : "Started AI agent run.",
        severity: "info",
      };
    }

    case "AI_AGENT_RUN_SUCCEEDED": {
      const agent = asString(meta?.agent);
      const model = asString(meta?.model);
      const refs = asNumber(meta?.referenceCount);
      const fallback = meta?.fallbackUsed === true;
      const details: string[] = [];
      if (agent) details.push(`${agent} agent`);
      if (model) details.push(fallback ? `fallback ${model}` : model);
      if (refs !== null) details.push(`${refs} refs`);
      return {
        category: "ai",
        label: "Agent run completed",
        summary:
          details.length > 0
            ? `Completed (${details.join(" · ")}).`
            : "AI agent run succeeded.",
        severity: "success",
      };
    }

    case "AI_AGENT_RUN_FAILED": {
      const agent = asString(meta?.agent);
      const msg = asString(meta?.message);
      return {
        category: "ai",
        label: "Agent run failed",
        summary:
          agent && msg
            ? `${agent} failed: ${msg.slice(0, 150)}`
            : msg
              ? msg.slice(0, 180)
              : "AI agent run failed.",
        severity: "error",
      };
    }

    case "AI_AGENT_CHANGE_APPROVED":
      return {
        category: "ai",
        label: "Agent change approved",
        summary: "Approved an AI-proposed change.",
        severity: "success",
      };

    case "PULL_REQUEST_SYNC_STARTED":
      return {
        category: "pull_request",
        label: "PR sync started",
        summary: "Started fetching pull requests and diffs from GitHub.",
        severity: "info",
      };

    case "PULL_REQUEST_SYNC_SUCCEEDED": {
      const processed = asNumber(meta?.processed);
      return {
        category: "pull_request",
        label: "PR sync succeeded",
        summary:
          processed !== null
            ? `Synced ${processed} pull request${processed === 1 ? "" : "s"}.`
            : "Pull request synchronization completed.",
        severity: "success",
      };
    }

    case "PULL_REQUEST_SYNC_FAILED": {
      const msg = asString(meta?.message);
      return {
        category: "pull_request",
        label: "PR sync failed",
        summary: msg ? msg.slice(0, 180) : "Pull request sync failed.",
        severity: "error",
      };
    }

    default:
      return {
        category: "repository",
        label: action.replaceAll("_", " ").toLowerCase(),
        summary: "Repository audit event recorded.",
        severity: "info",
      };
  }
}

export const AUDIT_ACTIONS_BY_CATEGORY: Record<AuditCategory, string[]> = {
  repository: [
    "REPOSITORY_INDEX_STARTED",
    "REPOSITORY_INDEX_SUCCEEDED",
    "REPOSITORY_INDEX_FAILED",
  ],
  ai: [
    "AI_QUESTION_ASKED",
    "AI_ANSWER_SAVED",
    "AI_AGENT_RUN_STARTED",
    "AI_AGENT_RUN_SUCCEEDED",
    "AI_AGENT_RUN_FAILED",
    "AI_AGENT_CHANGE_APPROVED",
  ],
  pull_request: [
    "PULL_REQUEST_SYNC_STARTED",
    "PULL_REQUEST_SYNC_SUCCEEDED",
    "PULL_REQUEST_SYNC_FAILED",
  ],
  access: ["PROJECT_CREATED", "PROJECT_ARCHIVED", "PROJECT_MEMBER_ADDED"],
};
