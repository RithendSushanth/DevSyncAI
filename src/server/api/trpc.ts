/**
 * YOU PROBABLY DON'T NEED TO EDIT THIS FILE, UNLESS:
 * 1. You want to modify request context (see Part 1).
 * 2. You want to create a new middleware or type of procedure (see Part 3).
 *
 * TL;DR - This is where all the tRPC server stuff is created and plugged in. The pieces you will
 * need to use are documented accordingly near the end.
 */
import { initTRPC, TRPCError } from "@trpc/server";
import superjson from "superjson";
import { ZodError } from "zod";

import { db } from "@/server/db";
import type { PrismaClient, ProjectRole } from "@prisma/client";
import { auth, clerkClient } from "@clerk/nextjs/server";
import { logSecurityAuditEvent } from "@/lib/audit-logger";
import { createServerLogger } from "@/lib/server-logger";

/**
 * 1. CONTEXT
 *
 * This section defines the "contexts" that are available in the backend API.
 *
 * These allow you to access things when processing a request, like the database, the session, etc.
 *
 * This helper generates the "internals" for a tRPC context. The API handler and RSC clients each
 * wrap this and provides the required context.
 *
 * @see https://trpc.io/docs/server/context
 */
export const createTRPCContext = async (opts: { headers: Headers }) => {
  return {
    db,
    ...opts,
  };
};

/**
 * 2. INITIALIZATION
 *
 * This is where the tRPC API is initialized, connecting the context and transformer. We also parse
 * ZodErrors so that you get typesafety on the frontend if your procedure fails due to validation
 * errors on the backend.
 */
const t = initTRPC.context<typeof createTRPCContext>().create({
  transformer: superjson,
  errorFormatter({ shape, error }) {
    return {
      ...shape,
      data: {
        ...shape.data,
        zodError:
          error.cause instanceof ZodError ? error.cause.flatten() : null,
      },
    };
  },
});

/**
 * Create a server-side caller.
 *
 * @see https://trpc.io/docs/server/server-side-calls
 */
export const createCallerFactory = t.createCallerFactory;

/**
 * 3. ROUTER & PROCEDURE (THE IMPORTANT BIT)
 *
 * These are the pieces you use to build your tRPC API. You should import these a lot in the
 * "/src/server/api/routers" directory.
 */

/**
 * This is how you create new routers and sub-routers in your tRPC API.
 *
 * @see https://trpc.io/docs/router
 */
export const createTRPCRouter = t.router;

/**
 * Middleware for timing procedure execution and adding an artificial delay in development.
 *
 * You can remove this if you don't like it, but it can help catch unwanted waterfalls by simulating
 * network latency that would occur in production but not in local development.
 */

export async function ensureLocalUser(userId: string) {
  const client = await clerkClient();
  const clerkUser = await client.users.getUser(userId);
  const emailAddress = clerkUser.emailAddresses[0]?.emailAddress;

  return db.user.upsert({
    where: { id: userId },
    create: {
      id: userId,
      emailAddress: emailAddress ?? null,
      imageUrl: clerkUser.imageUrl,
      firstName: clerkUser.firstName,
      lastName: clerkUser.lastName,
    },
    update: {
      emailAddress: emailAddress ?? null,
      imageUrl: clerkUser.imageUrl,
      firstName: clerkUser.firstName,
      lastName: clerkUser.lastName,
    },
  });
}

const isAuthenticated = t.middleware(async ({ next, ctx }) => {
  const user = await auth();
  if (!user.userId) {
    await logSecurityAuditEvent({
      action: "AUTH_UNAUTHORIZED",
      reason: "Unauthenticated tRPC request rejected",
    });
    throw new TRPCError({
      code: "UNAUTHORIZED",
      message: "Not authenticated",
    });
  }
  await ensureLocalUser(user.userId);
  return next({
    ctx: {
      ...ctx,
      user,
    },
  });
});

const developmentDelayMiddleware = t.middleware(async ({ next }) => {
  if (t._config.isDev) {
    const waitMs = Math.floor(Math.random() * 400) + 100;
    await new Promise((resolve) => setTimeout(resolve, waitMs));
  }

  return next();
});

const loggingMiddleware = t.middleware(async ({ next, path }) => {
  const logger = createServerLogger({ procedure: path });
  const elapsed = logger.startTimer();

  try {
    const result = await next();
    logger.info("trpc.procedure_succeeded", { durationMs: elapsed() });
    return result;
  } catch (error) {
    logger.error("trpc.procedure_failed", { error, durationMs: elapsed() });
    throw error;
  }
});

/**
 * Public (unauthenticated) procedure
 *
 * This is the base piece you use to build new queries and mutations on your tRPC API. It does not
 * guarantee that a user querying is authorized, but you can still access user session data if they
 * are logged in.
 */
export const publicProcedure = t.procedure
  .use(developmentDelayMiddleware)
  .use(loggingMiddleware);
export const protectedProcedure = t.procedure
  .use(loggingMiddleware)
  .use(isAuthenticated);

export async function requireProjectMembership(
  db: PrismaClient,
  userId: string,
  projectId: string,
) {
  const membership = await db.userToProject.findUnique({
    where: {
      userId_projectId: {
        userId,
        projectId,
      },
    },
  });

  if (!membership) {
    await logSecurityAuditEvent({
      action: "AUTH_FORBIDDEN",
      userId,
      projectId,
      reason: "Project membership check failed",
    });
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "You do not have access to this project",
    });
  }

  const project = await db.project.findFirst({
    where: {
      id: projectId,
      deletedAt: null,
    },
  });

  if (!project) {
    throw new TRPCError({
      code: "NOT_FOUND",
      message: "Project not found",
    });
  }

  return project;
}

export async function requireProjectRole(
  db: PrismaClient,
  userId: string,
  projectId: string,
  allowedRoles: ProjectRole[],
) {
  const membership = await db.userToProject.findUnique({
    where: {
      userId_projectId: { userId, projectId },
    },
  });

  if (!membership) {
    await logSecurityAuditEvent({
      action: "AUTH_FORBIDDEN",
      userId,
      projectId,
      reason: "Project membership check failed",
    });
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "You do not have access to this project",
    });
  }

  if (!allowedRoles.includes(membership.role)) {
    throw new TRPCError({
      code: "FORBIDDEN",
      message: "Your project role does not permit this action",
    });
  }

  return membership;
}
