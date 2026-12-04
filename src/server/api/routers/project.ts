import { type AuditAction } from "@prisma/client";
import { z } from "zod";
import { TRPCError } from "@trpc/server";
import {
  createTRPCRouter,
  protectedProcedure,
  requireProjectMembership,
  requireProjectRole,
} from "../trpc";
import {
  AUDIT_ACTIONS_BY_CATEGORY,
  formatAuditEvent,
} from "@/lib/audit-format";
import { recordAuditEvent } from "@/lib/audit-logger";
import { pollCommits, summarizeMissingProjectCommits } from "@/lib/github";
import { indexGithubRepo } from "@/lib/github-loader";
import { parseGitHubRepositoryUrl } from "@/lib/github-url";
import { syncPullRequests } from "@/lib/github-pull-requests";
import { createServerLogger } from "@/lib/server-logger";

export const projectRouter = createTRPCRouter({
  createProject: protectedProcedure
    .input(
      z.object({
        name: z.string().trim().min(1).max(100),
        githubUrl: z
          .string()
          .trim()
          .superRefine((value, refinement) => {
            try {
              parseGitHubRepositoryUrl(value);
            } catch (error) {
              refinement.addIssue({
                code: z.ZodIssueCode.custom,
                message:
                  error instanceof Error
                    ? error.message
                    : "Invalid GitHub repository URL",
              });
            }
          }),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const repository = parseGitHubRepositoryUrl(input.githubUrl);

      const existingProject = await ctx.db.project.findFirst({
        where: {
          githubUrl: repository.url,
          deletedAt: null,
          userToProjects: { some: { userId: ctx.user.userId! } },
        },
      });

      if (existingProject) {
        if (
          existingProject.indexStatus === "FAILED" ||
          existingProject.indexStatus === "IDLE"
        ) {
          try {
            await indexGithubRepo(
              existingProject.id,
              repository.url,
              ctx.user.userId!,
            );
            await pollCommits(existingProject.id);
          } catch (error) {
            createServerLogger({ projectId: existingProject.id }).error(
              "repository_index.reindex_failed",
              { error },
            );
          }
        }

        return ctx.db.project.findUniqueOrThrow({
          where: { id: existingProject.id },
        });
      }

      const project = await ctx.db.project.create({
        data: {
          githubUrl: repository.url,
          name: input.name,
          userToProjects: {
            create: {
              userId: ctx.user.userId!,
              role: "OWNER",
            },
          },
        },
      });
      await recordAuditEvent(ctx.db, {
        projectId: project.id,
        userId: ctx.user.userId!,
        action: "PROJECT_CREATED",
        metadata: { name: project.name, githubUrl: repository.url },
      });
      try {
        await indexGithubRepo(project.id, repository.url, ctx.user.userId!);
        await pollCommits(project.id);
      } catch (error) {
        createServerLogger({ projectId: project.id }).error(
          "repository_index.initial_failed",
          { error },
        );
      }
      return ctx.db.project.findUniqueOrThrow({ where: { id: project.id } });
    }),
  getProjects: protectedProcedure.query(async ({ ctx }) => {
    return await ctx.db.project.findMany({
      where: {
        userToProjects: {
          some: {
            userId: ctx.user.userId!,
          },
        },
        deletedAt: null,
      },
    });
  }),
  reindexRepository: protectedProcedure
    .input(z.object({ projectId: z.string().cuid() }))
    .mutation(async ({ ctx, input }) => {
      await requireProjectRole(ctx.db, ctx.user.userId!, input.projectId, [
        "OWNER",
        "ADMIN",
        "MEMBER",
      ]);
      const project = await ctx.db.project.findFirst({
        where: { id: input.projectId, deletedAt: null },
        select: { githubUrl: true },
      });
      if (!project?.githubUrl) {
        throw new Error("This project does not have a GitHub repository URL");
      }

      return indexGithubRepo(
        input.projectId,
        project.githubUrl,
        ctx.user.userId!,
      );
    }),

  syncPullRequests: protectedProcedure
    .input(
      z.object({
        projectId: z.string().cuid(),
        limit: z.number().int().min(1).max(100).optional().default(30),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      await requireProjectRole(ctx.db, ctx.user.userId!, input.projectId, [
        "OWNER",
        "ADMIN",
        "MEMBER",
      ]);
      return syncPullRequests(input.projectId, input.limit, ctx.user.userId!);
    }),
  getPullRequests: protectedProcedure
    .input(
      z.object({
        projectId: z.string().cuid(),
        take: z.number().int().min(1).max(100).optional().default(30),
      }),
    )
    .query(async ({ ctx, input }) => {
      await requireProjectMembership(ctx.db, ctx.user.userId!, input.projectId);
      return ctx.db.pullRequest.findMany({
        where: { projectId: input.projectId },
        include: { files: { orderBy: { changes: "desc" }, take: 50 } },
        take: input.take,
        orderBy: { updatedAt: "desc" },
      });
    }),
  getPullRequest: protectedProcedure
    .input(
      z.object({
        projectId: z.string().cuid(),
        number: z.number().int().positive(),
      }),
    )
    .query(async ({ ctx, input }) => {
      await requireProjectMembership(ctx.db, ctx.user.userId!, input.projectId);
      return ctx.db.pullRequest.findUnique({
        where: {
          projectId_number: {
            projectId: input.projectId,
            number: input.number,
          },
        },
        include: { files: { orderBy: { changes: "desc" } } },
      });
    }),

  getDashboardOverview: protectedProcedure
    .input(
      z.object({
        projectId: z.string().cuid(),
      }),
    )
    .query(async ({ ctx, input }) => {
      await requireProjectMembership(ctx.db, ctx.user.userId!, input.projectId);
      const project = await ctx.db.project.findUnique({
        where: { id: input.projectId },
        select: {
          id: true,
          name: true,
          githubUrl: true,
          defaultBranch: true,
          indexedCommitSha: true,
          indexStatus: true,
          indexError: true,
          lastIndexStartedAt: true,
          lastIndexedAt: true,
          createdAt: true,
          _count: {
            select: {
              commits: true,
              SourceCodeEmbeddings: true,
              savedQuestions: true,
              userToProjects: true,
            },
          },
        },
      });

      if (!project) {
        throw new Error("Project not found");
      }

      const membership = await ctx.db.userToProject.findUnique({
        where: {
          userId_projectId: {
            userId: ctx.user.userId!,
            projectId: input.projectId,
          },
        },
        select: { role: true },
      });

      return {
        ...project,
        canSummarize: membership?.role !== "VIEWER",
        currentUserRole: membership?.role,
      };
    }),

  getProjectActivity: protectedProcedure
    .input(
      z.object({
        projectId: z.string().cuid(),
        take: z.number().int().min(1).max(50).optional().default(12),
      }),
    )
    .query(async ({ ctx, input }) => {
      await requireProjectMembership(ctx.db, ctx.user.userId!, input.projectId);
      const [commits, questions, auditLogs] = await Promise.all([
        ctx.db.commit.findMany({
          where: { projectId: input.projectId },
          select: {
            id: true,
            commitMessage: true,
            commitAuthorName: true,
            commitDate: true,
            createdAt: true,
          },
          orderBy: { createdAt: "desc" },
          take: input.take,
        }),
        ctx.db.question.findMany({
          where: { projectId: input.projectId },
          select: {
            id: true,
            question: true,
            createdAt: true,
            user: {
              select: { firstName: true, lastName: true, emailAddress: true },
            },
          },
          orderBy: { createdAt: "desc" },
          take: input.take,
        }),
        ctx.db.auditLog.findMany({
          where: { projectId: input.projectId },
          select: {
            id: true,
            action: true,
            metadata: true,
            createdAt: true,
            userId: true,
          },
          orderBy: { createdAt: "desc" },
          take: input.take,
        }),
      ]);

      const auditUsers = await ctx.db.user.findMany({
        where: { id: { in: auditLogs.map((entry) => entry.userId) } },
        select: {
          id: true,
          firstName: true,
          lastName: true,
          emailAddress: true,
        },
      });
      const usersById = new Map(auditUsers.map((user) => [user.id, user]));

      const activity = [
        ...commits.map((commit) => ({
          id: `commit-${commit.id}`,
          type: "commit" as const,
          title: "Commit",
          description: commit.commitMessage,
          actor: commit.commitAuthorName,
          createdAt: commit.createdAt,
        })),
        ...questions.map((question) => ({
          id: `question-${question.id}`,
          type: "question" as const,
          title: "Repository question",
          description: question.question,
          actor:
            [question.user.firstName, question.user.lastName]
              .filter(Boolean)
              .join(" ") ||
            question.user.emailAddress ||
            "Project member",
          createdAt: question.createdAt,
        })),
        ...auditLogs.map((entry) => {
          const user = usersById.get(entry.userId);
          const formatted = formatAuditEvent(entry.action, entry.metadata);
          return {
            id: `audit-${entry.id}`,
            type: "audit" as const,
            title: formatted.label,
            description: formatted.summary,
            actor:
              entry.userId === "system"
                ? "System"
                : [user?.firstName, user?.lastName].filter(Boolean).join(" ") ||
                  user?.emailAddress ||
                  "Project member",
            createdAt: entry.createdAt,
          };
        }),
      ];

      return activity
        .sort(
          (left, right) => right.createdAt.getTime() - left.createdAt.getTime(),
        )
        .slice(0, input.take);
    }),

  getCommits: protectedProcedure
    .input(
      z.object({
        projectId: z.string().cuid(),
        take: z.number().int().min(1).max(100).optional().default(50),
        cursor: z.string().cuid().optional(),
      }),
    )
    .query(async ({ ctx, input }) => {
      await requireProjectMembership(ctx.db, ctx.user.userId!, input.projectId);
      pollCommits(input.projectId).catch((error) => {
        createServerLogger({ projectId: input.projectId }).error(
          "github.commit_sync_failed",
          { error },
        );
      });
      return await ctx.db.commit.findMany({
        where: { projectId: input.projectId },
        take: input.take,
        skip: input.cursor ? 1 : 0,
        cursor: input.cursor ? { id: input.cursor } : undefined,
        orderBy: { createdAt: "desc" },
      });
    }),

  summarizeMissingCommits: protectedProcedure
    .input(
      z.object({
        projectId: z.string().cuid(),
        take: z.number().int().min(1).max(5).optional().default(5),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      await requireProjectRole(ctx.db, ctx.user.userId!, input.projectId, [
        "OWNER",
        "ADMIN",
        "MEMBER",
      ]);
      return summarizeMissingProjectCommits(input.projectId, input.take);
    }),

  saveAnswer: protectedProcedure
    .input(
      z.object({
        projectId: z.string().cuid(),
        question: z.string().trim().min(1).max(4000),
        answer: z.string().trim().min(1).max(100000),
        filesReferences: z
          .array(
            z.object({
              fileName: z.string().max(1000),
              sourceCode: z.string().max(100000),
              summary: z.string().max(10000),
              startLine: z.number().int().positive().nullable().optional(),
              endLine: z.number().int().positive().nullable().optional(),
              language: z.string().max(100).nullable().optional(),
              branch: z.string().max(255).nullable().optional(),
              githubUrl: z.string().url().max(2000).nullable().optional(),
            }),
          )
          .max(100),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      await requireProjectRole(ctx.db, ctx.user.userId!, input.projectId, [
        "OWNER",
        "ADMIN",
        "MEMBER",
      ]);
      await recordAuditEvent(ctx.db, {
        projectId: input.projectId,
        userId: ctx.user.userId!,
        action: "AI_ANSWER_SAVED",
        metadata: {
          questionLength: input.question.length,
          answerLength: input.answer.length,
        },
      });
      return await ctx.db.question.create({
        data: {
          answer: input.answer,
          filesReferences: input.filesReferences,
          projectId: input.projectId,
          question: input.question,
          userId: ctx.user.userId!,
        },
      });
    }),

  getQuestions: protectedProcedure
    .input(
      z.object({
        projectId: z.string().cuid(),
        take: z.number().int().min(1).max(100).optional().default(50),
      }),
    )
    .query(async ({ ctx, input }) => {
      await requireProjectMembership(ctx.db, ctx.user.userId!, input.projectId);
      return await ctx.db.question.findMany({
        where: {
          projectId: input.projectId,
        },
        include: {
          user: true,
        },
        take: input.take,
        orderBy: {
          createdAt: "desc",
        },
      });
    }),

  archiveProject: protectedProcedure
    .input(
      z.object({
        projectId: z.string().cuid(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      await requireProjectRole(ctx.db, ctx.user.userId!, input.projectId, [
        "OWNER",
        "ADMIN",
      ]);
      await recordAuditEvent(ctx.db, {
        projectId: input.projectId,
        userId: ctx.user.userId!,
        action: "PROJECT_ARCHIVED",
      });
      return await ctx.db.project.update({
        where: {
          id: input.projectId,
        },
        data: {
          deletedAt: new Date(),
        },
      });
    }),

  getTeamMembers: protectedProcedure
    .input(
      z.object({
        projectId: z.string().cuid(),
        take: z.number().int().min(1).max(100).optional().default(50),
      }),
    )
    .query(async ({ ctx, input }) => {
      await requireProjectMembership(ctx.db, ctx.user.userId!, input.projectId);
      return await ctx.db.userToProject.findMany({
        where: {
          projectId: input.projectId,
        },
        include: {
          user: true,
        },
        take: input.take,
        orderBy: {
          role: "asc",
        },
      });
    }),

  addTeamMember: protectedProcedure
    .input(
      z.object({
        projectId: z.string().cuid(),
        email: z.string().trim().email("Please provide a valid email address"),
        role: z.enum(["ADMIN", "MEMBER", "VIEWER"]).default("MEMBER"),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      await requireProjectRole(ctx.db, ctx.user.userId!, input.projectId, [
        "OWNER",
        "ADMIN",
      ]);

      const normalizedEmail = input.email.toLowerCase();
      let targetUser = await ctx.db.user.findFirst({
        where: { emailAddress: { equals: normalizedEmail, mode: "insensitive" } },
      });

      if (!targetUser) {
        targetUser = await ctx.db.user.create({
          data: {
            emailAddress: normalizedEmail,
          },
        });
      }

      const existingMembership = await ctx.db.userToProject.findUnique({
        where: {
          userId_projectId: {
            userId: targetUser.id,
            projectId: input.projectId,
          },
        },
      });

      if (existingMembership) {
        throw new TRPCError({
          code: "CONFLICT",
          message: "This user is already a member of this repository.",
        });
      }

      const newMembership = await ctx.db.userToProject.create({
        data: {
          projectId: input.projectId,
          userId: targetUser.id,
          role: input.role,
        },
        include: {
          user: true,
        },
      });

      await recordAuditEvent(ctx.db, {
        projectId: input.projectId,
        userId: ctx.user.userId!,
        action: "PROJECT_MEMBER_ADDED",
        metadata: {
          targetEmail: normalizedEmail,
          targetUserId: targetUser.id,
          role: input.role,
        },
      });

      return newMembership;
    }),

  removeTeamMember: protectedProcedure
    .input(
      z.object({
        projectId: z.string().cuid(),
        userId: z.string(),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const currentMembership = await requireProjectRole(
        ctx.db,
        ctx.user.userId!,
        input.projectId,
        ["OWNER", "ADMIN"],
      );

      const targetMembership = await ctx.db.userToProject.findUnique({
        where: {
          userId_projectId: {
            userId: input.userId,
            projectId: input.projectId,
          },
        },
      });

      if (!targetMembership) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Member not found in this repository.",
        });
      }

      if (targetMembership.role === "OWNER") {
        if (currentMembership.role !== "OWNER") {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "Only a repository owner can remove another owner.",
          });
        }

        const ownerCount = await ctx.db.userToProject.count({
          where: {
            projectId: input.projectId,
            role: "OWNER",
          },
        });

        if (ownerCount <= 1) {
          throw new TRPCError({
            code: "BAD_REQUEST",
            message:
              "Cannot remove the only owner. Transfer ownership or assign another owner first.",
          });
        }
      }

      const targetUser = await ctx.db.user.findUnique({
        where: { id: input.userId },
        select: { emailAddress: true },
      });

      await ctx.db.userToProject.delete({
        where: {
          userId_projectId: {
            userId: input.userId,
            projectId: input.projectId,
          },
        },
      });

      await recordAuditEvent(ctx.db, {
        projectId: input.projectId,
        userId: ctx.user.userId!,
        action: "PROJECT_MEMBER_ADDED",
        metadata: {
          event: "member_removed",
          targetUserId: input.userId,
          targetEmail: targetUser?.emailAddress ?? null,
        },
      });

      return { success: true };
    }),

  updateMemberRole: protectedProcedure
    .input(
      z.object({
        projectId: z.string().cuid(),
        userId: z.string(),
        role: z.enum(["OWNER", "ADMIN", "MEMBER", "VIEWER"]),
      }),
    )
    .mutation(async ({ ctx, input }) => {
      const currentMembership = await requireProjectRole(
        ctx.db,
        ctx.user.userId!,
        input.projectId,
        ["OWNER", "ADMIN"],
      );

      const targetMembership = await ctx.db.userToProject.findUnique({
        where: {
          userId_projectId: {
            userId: input.userId,
            projectId: input.projectId,
          },
        },
      });

      if (!targetMembership) {
        throw new TRPCError({
          code: "NOT_FOUND",
          message: "Member not found in this repository.",
        });
      }

      if (input.role === "OWNER" || targetMembership.role === "OWNER") {
        if (currentMembership.role !== "OWNER") {
          throw new TRPCError({
            code: "FORBIDDEN",
            message: "Only an owner can grant or modify the owner role.",
          });
        }

        if (targetMembership.role === "OWNER" && input.role !== "OWNER") {
          const ownerCount = await ctx.db.userToProject.count({
            where: {
              projectId: input.projectId,
              role: "OWNER",
            },
          });

          if (ownerCount <= 1) {
            throw new TRPCError({
              code: "BAD_REQUEST",
              message:
                "Cannot change the role of the only owner. Assign another owner first.",
            });
          }
        }
      }

      const updated = await ctx.db.userToProject.update({
        where: {
          userId_projectId: {
            userId: input.userId,
            projectId: input.projectId,
          },
        },
        data: {
          role: input.role,
        },
        include: {
          user: true,
        },
      });

      await recordAuditEvent(ctx.db, {
        projectId: input.projectId,
        userId: ctx.user.userId!,
        action: "PROJECT_MEMBER_ADDED",
        metadata: {
          event: "role_updated",
          targetUserId: input.userId,
          targetEmail: updated.user.emailAddress ?? null,
          role: input.role,
        },
      });

      return updated;
    }),

  getAuditLogs: protectedProcedure
    .input(
      z.object({
        projectId: z.string().cuid(),
        category: z
          .enum(["all", "repository", "ai", "pull_request", "access"])
          .optional()
          .default("all"),
        take: z.number().int().min(1).max(100).optional().default(30),
        cursor: z.string().cuid().optional(),
      }),
    )
    .query(async ({ ctx, input }) => {
      await requireProjectMembership(ctx.db, ctx.user.userId!, input.projectId);

      const allowedActions =
        input.category === "all"
          ? undefined
          : (AUDIT_ACTIONS_BY_CATEGORY[input.category] as AuditAction[]);

      const logs = await ctx.db.auditLog.findMany({
        where: {
          projectId: input.projectId,
          ...(allowedActions ? { action: { in: allowedActions } } : {}),
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        take: input.take + 1,
        ...(input.cursor ? { cursor: { id: input.cursor }, skip: 1 } : {}),
      });

      const hasMore = logs.length > input.take;
      const pageItems = hasMore ? logs.slice(0, input.take) : logs;
      const nextCursor = hasMore ? pageItems[pageItems.length - 1]?.id : undefined;

      const userIds = Array.from(
        new Set(
          pageItems
            .map((entry) => entry.userId)
            .filter((id) => id !== "system"),
        ),
      );
      const users =
        userIds.length > 0
          ? await ctx.db.user.findMany({
              where: { id: { in: userIds } },
              select: {
                id: true,
                firstName: true,
                lastName: true,
                emailAddress: true,
                imageUrl: true,
              },
            })
          : [];
      const usersById = new Map(users.map((user) => [user.id, user]));

      const totalCount = await ctx.db.auditLog.count({
        where: {
          projectId: input.projectId,
          ...(allowedActions ? { action: { in: allowedActions } } : {}),
        },
      });

      return {
        totalCount,
        nextCursor,
        items: pageItems.map((entry) => {
          const user = usersById.get(entry.userId);
          const formatted = formatAuditEvent(entry.action, entry.metadata);
          const isSystem = entry.userId === "system";
          const actorName = isSystem
            ? "System"
            : [user?.firstName, user?.lastName].filter(Boolean).join(" ") ||
              user?.emailAddress ||
              entry.userId;

          return {
            id: entry.id,
            action: entry.action,
            createdAt: entry.createdAt,
            metadata: entry.metadata,
            category: formatted.category,
            label: formatted.label,
            summary: formatted.summary,
            severity: formatted.severity,
            actor: {
              id: entry.userId,
              name: actorName,
              email: user?.emailAddress ?? null,
              imageUrl: user?.imageUrl ?? null,
              isSystem,
            },
          };
        }),
      };
    }),
});
