# DevSyncAI Stage 1 Engineering Audit

**Audit date:** 2026-11-22
**Repository:** RithendSushanth/DevSyncAI
**Branch:** master
**Scope:** Read-only initial repository, architecture, dependency, security, data, AI, UI/UX, and build audit. No application code was modified.

## 1. Executive Summary

DevSyncAI is a small T3/Next.js prototype with a working Clerk-authenticated project concept, GitHub repository indexing, commit summaries, pgvector retrieval, and a repository Q&A interface. It is not yet a production-grade engineering intelligence platform.

The highest priorities are:

1. Add project membership authorization to every project-scoped API and server action.
2. Eliminate SSRF and insecure caller-controlled GitHub URL/token handling.
3. Remove or isolate hardcoded credentials and strengthen environment validation.
4. Replace synchronous, unbounded repository indexing and commit polling with a durable worker pipeline.
5. Modernize the AI and retrieval implementation so answers are attributable, line-aware, reranked, and prompt-injection resistant.
6. Fix baseline type errors and stale sample/T3 code before adding major features.
7. Add testing and CI/CD because the repository currently has no automated test suite or workflow configuration.

There are existing unstaged modifications in dashboard UI and GitHub code; they must be accounted for and not overwritten during modernization.

## 2. Repository Structure

The application is a single Next.js application:

- `src/app/`: App Router pages, server actions, protected routes, and tRPC endpoint.
- `src/components/ui/`: shadcn/Radix UI component library.
- `src/server/`: Prisma database singleton, tRPC context/root/router configuration.
- `src/lib/`: Gemini, GitHub loader, and Octokit integrations.
- `src/hooks/`: project selection and refetch hooks.
- `prisma/`: PostgreSQL schema and migrations.
- `public/`: static assets.
- `package.json`: mixed Next.js/T3 application dependencies.
- No `.github/workflows/`, Docker support, test configuration, or Redis/BullMQ implementation currently exists.

## 3. Current Architecture

```text
Clerk Middleware
  -> Protected Next.js App Router pages
  -> React client components
  -> tRPC protected/public procedures
  -> Prisma/PostgreSQL + pgvector

Server Action (repository Q&A)
  -> Gemini text embedding
  -> pgvector cosine similarity query
  -> Gemini 1.5 Flash text generation
  -> streamed response to browser

Repository creation
  -> caller GitHub URL + optional token
  -> LangChain GithubRepoLoader
  -> first 5,000 chars per file as embedding input
  -> summary/empty summary and pgvector row

Project commit polling
  -> Octokit public GitHub API
  -> GitHub .diff URL fetch through Axios
  -> Gemini diff summary
  -> Prisma Commit rows
```

### Architectural characteristics

- Server and browser concerns are coupled in pages and hooks.
- tRPC is used for CRUD and project operations.
- Server actions are used for streaming AI answers.
- Project selection is stored in browser `localStorage`, not enforced as server-side state.
- External operations occur during request handling: repository indexing, commit polling, embedding, and AI generation.
- Prisma is the primary data access layer, with raw SQL for pgvector updates/search.
- The application relies on a global server-side Prisma singleton.

## 4. Technology Stack

### Core framework

| Dependency          |        Package declaration |             Installed resolution |
| ------------------- | -------------------------: | -------------------------------: |
| Next.js             |                    ^15.0.1 |                          15.5.29 |
| React / React DOM   |                    ^18.3.1 |                           18.3.1 |
| TypeScript          |                     ^5.5.3 |                            5.9.3 |
| Tailwind CSS        |                     ^3.4.3 |                           3.4.19 |
| Clerk               |                    ^6.11.3 |                           6.39.9 |
| Prisma              |                    ^5.14.0 |                           5.22.0 |
| PostgreSQL/pgvector | via DATABASE_URL/migration | vector(768), extension migration |

### API and UI

- tRPC 11 RC declarations resolved to 11.28-11.29 in the installed tree.
- TanStack React Query 5.
- Zod 3.
- shadcn UI patterns built on Radix primitives.
- Framer Motion.
- React Hook Form.
- Recharts.
- Sonner.
- React Syntax Highlighter.
- `@uiw/react-md-editor`.

### GitHub and AI

- `@octokit/rest` 21.1.1.
- `octokit` 4.1.4.
- `@google/generative-ai` 0.21.0 legacy SDK.
- `@ai-sdk/google` 1.2.22.
- Vercel `ai` 4.3.19.
- LangChain community/core 0.3.
- Axios.

### Dependency observations

- The package declarations are not fully aligned with the installed lockfile due to ranges and accumulated upgrades.
- The installed Next.js 15.5.29 is materially newer than the declaration's original T3 baseline.
- React 18, Tailwind 3.4, Prisma 5, legacy Gemini SDK, and tRPC RC-era patterns are outdated for a production 2026 baseline.
- Several Radix packages resolve to versions newer than the package declarations, but lockfile/package consistency should be normalized before migration.
- The repository contains both `package-lock.json` and `bun.lock`; this should be reduced to one package-manager lockfile.
- `package-lock.json` is currently untracked.
- No lint/type/test/CI tooling beyond Next lint and `tsc --noEmit` exists.

## 5. Authentication and Authorization

### Authentication

- Clerk middleware protects all routes except sign-in and sign-up.
- The `/sync-user` route upserts the authenticated Clerk user into Prisma.
- tRPC `protectedProcedure` calls Clerk `auth()` and attaches the authenticated identity.
- The join route synchronizes or creates the local user before adding a project relation.

### Authorization gaps

- `projectRouter.getCommits`, `saveAnswer`, `getQuestions`, `archiveProject`, and `getTeamMembers` use caller-supplied `projectId` values without checking `UserToProject` membership.
- `archiveProject` can archive arbitrary projects if the caller knows or obtains the ID.
- `saveAnswer` can add a question to an arbitrary project while recording the caller's user ID.
- `getTeamMembers` can expose team/user metadata for arbitrary projects.
- `getQuestions` can expose saved repository questions and answers for arbitrary projects.
- The join route allows any authenticated user to join any project by ID and therefore acts as an authorization/enrollment vulnerability rather than an invitation workflow.
- The AI server action accepts an arbitrary project ID and performs pgvector reads without a Clerk identity or membership check.
- No role model exists: every member is effectively equal; there are no owners/admin/read-only roles.

## 6. GitHub Integration

### Implemented

- Repository creation accepts a GitHub URL and optional token.
- Repository metadata is fetched to discover the default branch.
- `GithubRepoLoader` recursively loads repository documents.
- Commit polling fetches up to ten commits through Octokit.
- Commit diffs are downloaded and summarized by Gemini.
- Existing commits are filtered to avoid duplicate database rows.

### Not implemented or incomplete

- No GitHub OAuth/repository installation flow exists.
- Personal access tokens are manually supplied to the frontend and passed through tRPC.
- Repository content is not stored or indexed per branch/commit/SHA.
- No pagination or incremental synchronization exists.
- No GitHub webhook endpoint or webhook signature verification exists.
- No pull request or changed-file analysis exists.
- No branch metadata or dependency-change analysis exists.
- No rate-limit handling or retry/backoff policy exists.
- Commit polling executes asynchronously from one request but lacks jobs, status, retry, and dedupe beyond commit SHA database rows.
- Diff fetching uses the caller-provided repository URL and unvalidated commit hash/URL composition.
- Octokit has a server-wide environment token but public commit polling is mixed with client-supplied repository credentials.

## 7. Repository Indexing and Retrieval

### Existing implementation

- `GithubRepoLoader` loads repository files recursively.
- Default branch is resolved from the GitHub API.
- Each loaded document is converted to only 5,000 characters for embedding.
- A Gemini 768-dimensional embedding is generated for each file/document.
- Embeddings are stored in a pgvector column.
- Repository Q&A embeds the question and performs cosine-similarity search.
- Search is restricted to the selected project, but authorization is missing.
- Current search returns up to 20 rows above a .5 similarity threshold.

### Weaknesses

- No AST-aware or function/class-level chunking.
- No file summary in the current embedding path; the summary column remains empty.
- No binaries/generated/build/large-file exclusion policy beyond lockfile ignores.
- No language, branch, commit SHA, line-start/end, chunk type, or chunk hash metadata.
- No incremental indexing or change detection.
- No deletion/reconciliation of removed files.
- No status tracking or indexing result data model.
- No bounded worker concurrency in the application pipeline.
- No retries or persisted failure state.
- No hybrid keyword/vector retrieval.
- No reranking or MMR diversity.
- No GitHub source links or line references in the AI response contract.
- Raw source code for each whole loaded document is stored in one database row.
- PostgreSQL index strategy has not been configured for pgvector scale.

## 8. AI Implementation

### Current implementation

- Gemini 1.5 Flash summarizes commit diffs and answers repository questions.
- Gemini `text-embedding-004` is used for 768-dimensional embeddings.
- Vercel AI SDK is partially used for streaming.
- LangChain loader is used for repository file loading.
- Context is assembled from vector results and placed in one prompt.

### Issues

- AI model names are legacy/hardcoded and lack configurable provider/model settings.
- The project has both direct legacy Gemini SDK and Vercel AI SDK usage.
- Legacy SDK calls do not have structured outputs or tool definitions.
- There is no citation schema or answer grounding contract.
- The UI exposes file names/source code but does not provide GitHub line links.
- Repository content and user questions are inserted into prompts without a strict untrusted-data boundary.
- Commit diffs and source files can contain prompt-injection instructions.
- AI errors are mostly converted to empty summaries or generic UI errors.
- No answer evaluation, retrieval recall evaluation, hallucination checks, or telemetry exists.
- No agent abstraction, approval workflow, diff generation, audit trail, or sandbox exists.

## 9. Database Architecture

### Prisma models

- `User`: identity, profile, credits, project memberships, questions.
- `Project`: name, GitHub URL, soft deletion, memberships, commits, embeddings, questions.
- `UserToProject`: many-to-many membership relation.
- `SourceCodeEmbeddings`: 768-dimensional vector, source code, filename, summary, project ID.
- `Question`: question, answer, JSON file references, project/user relations.
- `Commit`: commit metadata and AI summary.

### Strengths

- PostgreSQL and pgvector are reasonable foundations.
- Soft deletion is present for projects.
- Membership and questions are represented in relational tables.
- Vector extension and two migrations are present.

### Weaknesses

- No cascade rules for deletion or cleanup; most relations use restrictive foreign keys.
- No repository, branch, commit SHA, file, chunk, language, line range, or indexing status model.
- No vector index migration.
- No unique constraint for project/commit hashes or file/chunk identities.
- No migration baseline for application settings, GitHub credentials, roles, webhooks, agents, findings, or audit logs.
- The `Post` model is missing from Prisma, while the stale `postRouter` calls `ctx.db.post`.
- `GithubToken` is not persisted, but in the request path it is sent to tRPC and used synchronously.
- Raw SQL is not parameterized for `::vector` string construction in some current patterns and needs a consistent safe query strategy.
- No database pagination strategy or query indexes beyond basic unique constraints.

## 10. Security Findings

The security review completed for the following primary areas: authentication, project authorization, token handling, SSRF, AI prompt boundaries, webhooks, input validation, rate limiting, and audit logging.

### Critical/High summary

| #   | Severity  | File                                                                                 | Lines                                      | Vulnerability                                                          | Confidence |
| --- | --------- | ------------------------------------------------------------------------------------ | ------------------------------------------ | ---------------------------------------------------------------------- | ---------- |
| 1   | 🟠 HIGH   | `src/server/api/routers/project.ts`                                                  | 43-103                                     | Project-scoped procedures lack membership authorization                | 10/10      |
| 2   | 🟠 HIGH   | `src/app/(protected)/dashboard/actions.ts`                                           | 103-117                                    | AI retrieval action lacks Clerk identity/project membership validation | 10/10      |
| 3   | 🟠 HIGH   | `src/server/api/routers/project.ts`; `src/lib/github.ts`; `src/lib/github-loader.ts` | Project 8-26; GitHub 52-106; loader 93-116 | Caller-controlled GitHub URL creates SSRF risk                         | 9/10       |
| 4   | 🟡 MEDIUM | `src/app/(protected)/dashboard/actions.ts`; `src/lib/github.ts`; `src/lib/gemini.ts` | 120-150; 59-107; 91-119                    | Repository data and diffs can inject instructions into LLM prompts     | 8/10       |

The repository also needs review for the following control gaps:

- The invite/join link has no signed, expiring, or role-restricted invitation mechanism.
- GitHub tokens are accepted through the browser request and may appear in logs, traces, or request tooling unless removed and migrated to encrypted server-side OAuth credentials.
- Environment variables are not fully represented in `src/env.js`; Clerk, Gemini, and GitHub variables are not centrally validated.
- No API rate limiting is visible.
- No webhook endpoint or signature verification exists.
- No audit log records project access, AI actions, project creation, archive operations, or source changes.
- No explicit prompt-injection policy or untrusted-content sanitizer exists.
- No sandbox exists for generated code or agent operations.
- Development Prisma logging can include query content and should be controlled carefully.
- The `.env` file is ignored, but local credentials must be rotated if they have ever been copied, committed, shared, or exposed by tooling.

## 11. Performance and Scalability

### Bottlenecks

- Repository creation and initial indexing block inside a mutation/request.
- Commit polling and all AI summaries are executed synchronously or during request-adjacent work.
- No bounded repository-wide embedding concurrency despite an individual loader concurrency setting.
- `Promise.all`/`Promise.allSettled` patterns can create large memory and API pressure.
- File documents are embedded in one call each without file size limits or chunk batching.
- Vector results retrieve full source code for every match.
- pgvector queries lack a configured index migration and materialized chunk metadata.
- Commit polling returns database results only after a potentially long AI operation.
- No caching, pagination, Redis, queue, rate-limit controls, or job monitoring exists.
- GitHub API calls have no retry or secondary-rate-limit handling.
- tRPC queries lack result pagination for commits/questions/team members.
- Project selection uses a large local project list but does not use server pagination.

### Scalability direction

- Move indexing, embeddings, commit synchronization, PR analysis, and DevOps analysis to Redis/BullMQ workers.
- Store durable indexing/job status and retry state.
- Implement incremental GitHub tree/commit comparison.
- Add pgvector HNSW or IVFFlat indexing after benchmarking and pinning embedding dimensions.
- Stream only metadata and retrieved snippets; do not repeatedly return whole files to the UI.
- Add caching for repository metadata and immutable commit summaries.
- Add structured logs and metrics for GitHub and model usage.

## 12. UI/UX Assessment

### Existing strengths

- Protected sidebar layout is recognizable to developers.
- Project switching and create-project flows exist.
- Markdown answers, saved Q&A, commit log, team member, and code-reference components exist.
- shadcn/Radix components provide a usable base design system.
- The UI includes loading, simple error, and empty states in some areas.

### Limitations

- No unified professional navigation for repositories, code intelligence, security, DevOps, architecture, pull requests, or settings.
- Current navigation is limited to Dashboard, Q&A, Meetings, and Billing.
- Meetings and billing are placeholder/coming-soon experiences with no backend.
- The dashboard is a large, mixed settings/overview implementation and has baseline TypeScript errors.
- Project data fields referenced by the dashboard settings UI do not exist in the Prisma model.
- There is no repository indexing status UI.
- No GitHub source link/line reference rendering exists.
- No dedicated architecture, security, PR, or DevOps surfaces exist.
- Some components use broad gradients/placeholders and would benefit from a consistent compact developer SaaS design system.
- The UI has some basic dark/light support but it is not a complete design-system implementation.
- Public landing page and protected product UI use inconsistent visual and product quality.

## 13. Dead Code, Placeholders, and Technical Debt

- `src/server/api/routers/post.ts` and `src/app/_components/post.tsx` are stale T3 example code.
- `Post` is absent from the Prisma schema, so the post router will not typecheck/build correctly.
- `src/lib/gemini.ts` contains an entire large commented-out implementation before the active implementation.
- `src/lib/github-loader.ts` and `src/lib/github.ts` contain substantial commented-out code.
- The billing page is a waitlist UI with no billing integration.
- The meetings page is a static coming-soon experience.
- The dashboard settings references database fields that do not exist.
- Several UI and server files contain `any`, `@ts-ignore`, or implicit typing gaps.
- `summariseCommit` is unused and uses a wrong/legacy code summary path.
- `githubUrl` is duplicated as a module constant and user/project data.
- Import lists contain unused dependencies and values.
- The `@uiw/react-md-editor` rendering dependency may require additional styling/SSR handling on modernization.
- `next-env.d.ts` is generated and ignored.
- README contains generic Create-T3-App instructions and not DevSyncAI setup/product documentation.

## 14. Baseline Validation

### TypeScript

`npm run typecheck` currently fails on baseline code, including:

- Implicit `any` and unsupported settings fields in the modified dashboard page.
- Framer Motion variant typing in `src/app/page.tsx`.
- Undefined values in chart and OTP UI components.
- Missing `Post` model in `src/server/api/routers/post.ts`.

The dashboard modifications exist in working-tree changes and must be preserved and corrected, not reverted.

### Production build

`npm run build` reached Next.js compilation but failed with `EPERM: operation not permitted, open '.next\trace'` in this shared Windows environment. This is an environment/cache lock symptom and should be retried after stopping conflicting Next/build processes and clearing `.next` safely.

A successful build cannot yet be claimed until type errors are resolved and the build is rerun.

### Tests and CI

- No unit, integration, indexing, AI retrieval, authorization, or E2E test files were found.
- No `.github/workflows` configuration was found.
- No Dockerfile or Compose configuration was found.
- No test runner is declared.

## 15. Security and Compliance Priorities

Before feature expansion:

1. Introduce centralized project-membership middleware and owner/member/role models.
2. Add authorization checks to all project-scoped tRPC procedures and server actions.
3. Replace join-by-guessable-ID behavior with expiring signed invitations or remove public joining.
4. Strictly validate GitHub URLs and repository owner/name components.
5. Replace manual PAT frontend fields with Clerk/GitHub OAuth or installation credentials stored server-side.
6. Encrypt or otherwise protect GitHub credentials at rest and never expose them to the browser or model context.
7. Add GitHub webhook signature verification before webhook implementation.
8. Add environment-variable schemas for every secret and public variable.
9. Add input limits and API rate limiting.
10. Create audit logs for project access, mutation, indexing, AI answers, PR reviews, and agent approvals.
11. Establish prompt-injection-resistant system boundaries and output/citation validation.
12. Sandbox code execution and approve diffs before source modification.

## 16. Modernization Strategy

### Preserve and incrementally modernize

- Preserve Clerk authentication, project switching, T3/tRPC patterns, Prisma, PostgreSQL, pgvector, GitHub indexing, commit summaries, and AI Q&A.
- Stabilize the current application before framework rewrites.
- Normalize package-manager usage and lockfiles.
- Remove stale T3/post code and placeholder features only after their behavior and navigation are addressed.
- Upgrade Next.js/React/Prisma/Clerk incrementally with compatibility validation after each major change.
- Upgrade Tailwind 3 to 4 only after testing current UI and the build pipeline.
- Replace direct Gemini SDK usage with a provider abstraction and current Vercel AI SDK APIs.
- Keep PostgreSQL and pgvector, but redesign chunk metadata and indexing around repository-scale workloads.
- Add Redis/BullMQ only when the indexing and synchronization architecture requires durable background work.

### Recommended target architecture

```text
Identity: Clerk
API: Next.js Server Functions + tRPC
Database: PostgreSQL + Prisma
Vector: pgvector with repository/chunk metadata
Queue: Redis + BullMQ
GitHub: OAuth/App installation + Octokit
AI: Vercel AI SDK + configurable providers/models
Workers: indexing, synchronization, PR, security, DevOps
Observability: structured logs, traces, job metrics, model usage
UI: shadcn/Radix design system with dark/light themes
Testing: Vitest/Node test, tRPC/auth integration, Playwright
CI: lint, typecheck, tests, build, dependency/security checks
```

## 17. Stage-by-Stage Modernization Plan

### Stage 2 — Security fixes and dependency modernization

- Add project membership and role checks.
- Secure join flow.
- Fix SSRF and URL validation.
- Validate all environment variables and remove secret exposure.
- Remove stale post code and resolve baseline type errors.
- Normalize dependency/lockfile management.
- Introduce baseline CI and dependency checks.
- Upgrade React/Next/Prisma/Clerk in compatible small steps.

### Stage 3 — Backend architecture and database improvements

- Introduce repository/branch/file/chunk/index job/audit models.
- Migrate current GitHub URL storage and credential handling.
- Add pagination and database indexes.
- Centralize authorization and error handling.
- Add Redis/BullMQ infrastructure.

### Stage 4 — Repository indexing and retrieval

- Implement bounded repository discovery and exclusion rules.
- Add AST-aware chunking and line metadata.
- Implement incremental commits/tree synchronization.
- Persist file summaries and chunk embeddings.
- Implement pgvector/HNSW tuning, hybrid search, reranking, and evaluation fixtures.

### Stage 5 — Advanced AI assistant

- Create grounded retrieval and citation contracts.
- Use current Vercel AI SDK structured generation/tools.
- Add uncertainty and source-link handling.
- Introduce retrieval tracing and prompt-injection defenses.
- Implement code explanation, bug detection, review, tests, docs, refactoring, and impact agent interfaces.

### Stage 6 — GitHub intelligence

- OAuth/App installation flow.
- Webhooks and signature verification.
- Incremental sync and pagination.
- Pull request summaries, changed-file impact, and review drafts.
- Commit and dependency change analysis.

### Stage 7 — DevOps intelligence

- Add Docker, Kubernetes, CI/CD, Terraform, and application security analyzers.
- Clearly distinguish deterministic findings from AI-assisted findings.
- Only claim scanner results after real scanner execution and artifact parsing.

### Stage 8 — Architecture visualization

- Generate Mermaid dependency/API/database/deployment graphs from verified repository metadata.
- Make architecture outputs repository-linked and interactive.

### Stage 9 — Frontend redesign

- Build dashboard and navigation shell.
- Add repository/status/statistics/security/PR/analysis surfaces.
- Implement reusable design tokens and complete loading/empty/error states.
- Preserve working Q&A and commit experiences.

### Stage 10 — Testing, deployment, documentation

- Unit/API/auth/indexing/retrieval/E2E test suites.
- GitHub Actions workflows.
- Docker and deployment documentation.
- Security/dependency checks and operational runbooks.

## 18. Unfinished/Advertised Feature Verification

| Feature                   | Current status                                                         |
| ------------------------- | ---------------------------------------------------------------------- |
| GitHub repository linking | Partially implemented with manually supplied URL/token                 |
| Repository indexing       | Basic whole-file loading and first 5,000-character embedding           |
| Commit analysis           | Implemented for up to ten recent commits                               |
| Repository Q&A            | Implemented with pgvector retrieval and Gemini streaming               |
| Saved questions           | Implemented, but project authorization is missing                      |
| Team/invite               | Basic project relation/join-by-link, no invitation authorization model |
| AI code agents            | Not implemented                                                        |
| Pull request analysis     | Not implemented                                                        |
| Security scanning         | Not implemented                                                        |
| DevOps analysis           | Not implemented                                                        |
| Architecture diagrams     | Not implemented                                                        |
| Redis/BullMQ              | Not implemented                                                        |
| Webhooks                  | Not implemented                                                        |
| Incremental indexing      | Not implemented                                                        |
| Billing                   | Placeholder waitlist                                                   |
| Meetings                  | Placeholder coming-soon page                                           |

## 19. Stage 1 Deliverables

- Complete repository structure and architecture audit: documented above.
- Dependency and implementation verification: documented above.
- Security findings: documented in the security table.
- Baseline typecheck/build evidence: documented above.
- Modernization strategy and staged roadmap: documented above.

## 20. Stage 2 Implementation Status

Stage 2 security and baseline stabilization work started after the user's approval.

### Implemented

- Added reusable project membership lookup in tRPC.
- Added membership checks to commit, question, save, archive, and team-member procedures.
- Added explicit Clerk authentication and project membership validation to the repository AI server action.
- Added strict GitHub repository URL parsing for HTTPS-only `github.com/owner/repository` URLs.
- Removed caller-supplied GitHub PAT input from project creation and repository loader paths.
- Replaced direct diff/Axios URL construction with Octokit repository and commit requests.
- Disabled public join-by-project-ID behavior and removed the open invite-link UI.
- Added basic prompt-injection boundaries around repository source and diff content.
- Expanded environment-variable documentation and validation.
- Removed stale T3 post-router usage.
- Fixed baseline type errors across the dashboard and UI components.

### Files changed

- `src/server/api/trpc.ts`
- `src/server/api/routers/project.ts`
- `src/app/(protected)/dashboard/actions.ts`
- `src/app/(protected)/create/page.tsx`
- `src/app/(protected)/join/[projectId]/page.tsx`
- `src/app/(protected)/dashboard/invite-button.tsx`
- `src/lib/github-url.ts`
- `src/lib/github-url.test.ts`
- `src/lib/github.ts`
- `src/lib/github-loader.ts`
- `src/lib/gemini.ts`
- `src/env.js`
- `.env.example`
- `package.json`
- Stale post/T3 files and baseline UI files listed by Git status.

### Validation

- `npm run typecheck`: passed.
- `npm test`: passed, 3 URL/SSRF validation tests.
- `npm run build`: did not complete within a 10-minute validation window and was stopped. It did not report a compilation error before stopping.
- No database migrations were required for these changes.
- No production dependency was successfully added or upgraded.

### Outstanding issues

- Secure GitHub OAuth/App credential storage is still required.
- The project role model and signed invitation workflow are not implemented.
- API rate limiting, audit logging, Redis/BullMQ, and webhooks remain outstanding.
- The existing production build must be diagnosed further or run in a dedicated process/environment before a build-pass claim can be made.
- Dependency modernization and package-lock normalization remain for later work in Stage 2 or Stage 3.

## 21. Stage 3 Implementation Status

Stage 3 backend architecture and database improvements have started and the core foundation is implemented.

### Implemented

- Added project roles: OWNER, ADMIN, MEMBER, and VIEWER.
- Applied role-aware backend checks for project archive and answer-saving operations.
- Created repository indexing status fields and persisted index job records.
- Added branch, commit SHA, chunk metadata fields, and file/chunk indexes to source embeddings.
- Added audit log records for project creation, archival, AI questions, AI answer saves, and repository indexing outcomes.
- Added commit uniqueness by project and commit SHA.
- Added pagination limits for commits and questions.
- Added a safe repository index job lifecycle: QUEUED/RUNNING/SUCCEEDED/FAILED behavior in application code.
- Added the first repository metadata model fields for default branch and indexed commit SHA.
- Applied the Stage 3 migration successfully to the configured PostgreSQL database.
- Added a root not-found route and corrected application metadata.

### Migration

`prisma/migrations/20261122161000_stage3_backend_models/migration.sql`

The migration:

- Creates role, index-status, and audit-action enums.
- Adds project indexing fields.
- Adds project roles.
- Adds chunk metadata fields and indexes.
- Creates repository index jobs and audit logs.
- Deduplicates existing project commits before adding the project/commit SHA uniqueness constraint.

### Files changed

- `prisma/schema.prisma`
- `prisma/migrations/20261122161000_stage3_backend_models/migration.sql`
- `src/server/api/trpc.ts`
- `src/server/api/routers/project.ts`
- `src/app/(protected)/dashboard/actions.ts`
- `src/lib/github-loader.ts`
- `src/app/not-found.tsx`
- `src/app/layout.tsx`

### Validation

- `npm run typecheck`: passed.
- `npm test`: passed, 3 URL/SSRF tests.
- `npx prisma format`: passed.
- `npx prisma generate`: passed.
- `npx prisma migrate deploy`: applied successfully.
- `npm run build`: passed, including static generation and route tracing.

### Outstanding before Stage 4

- Redis and BullMQ have not been integrated yet; index jobs are currently durable database records but indexing still executes in-process.
- Repository indexing is sequential and still embeds only the first 5,000 characters of each file.
- AST-aware chunking, file change detection, incremental indexing, and removed-file reconciliation remain Stage 4 work.
- GitHub OAuth/App credential storage remains required for private repositories.
- Signed invitations and member role management remain to be implemented.
- Webhook infrastructure and GitHub API rate-limit handling remain Stage 6 work.

## 22. Recommended Stage 4 Start

Stage 4 should implement repository indexing and AI retrieval modernization:

1. Add durable repository file and chunk entities keyed by branch and commit SHA.
2. Implement bounded repository discovery and exclusion rules.
3. Add incremental GitHub tree synchronization and removed-file reconciliation.
4. Add AST-aware chunking for supported languages.
5. Implement function/class-level metadata and exact line ranges.
6. Add hybrid keyword/vector retrieval and reranking.
7. Move index execution to Redis/BullMQ before production indexing scale.

Stage 2 should start only after review and confirmation. The recommended implementation sequence is:

1. Implement project membership authorization across tRPC and server actions.
2. Secure repository URLs and GitHub credential handling.
3. Remove baseline blockers and stale T3 code.
4. Add a minimal authorization test suite.
5. Normalize the package manager and dependency manifests.
6. Upgrade dependencies in small compatibility groups.

No application code or dependencies have been changed in Stage 1.

## 23. Data-Driven Dashboard UI Update

The dashboard UI was simplified to remove fabricated repository statistics, activity entries, team contribution counts, fake sync timestamps, and non-persistent project settings.

### Implemented

- Dashboard statistics now come from an authorization-checked project overview query.
- Activity displays persisted commits, questions, and audit events for the selected project.
- Repository metadata and index status are rendered from the current project record.
- Q&A is only presented as available after indexing succeeds; failed/pending states show actual status/error information.
- Empty, loading, and API error states are provided for projects, stats, activity, commits, and team members.
- Unbacked configuration toggles and fake save behavior were removed in favor of read-only stored repository details.
- Team member avatars and labels now use real membership and user records.
- Commit links and timestamps are derived from commit/repository data.
- Existing project selection, Q&A, commit log, team display, and archive action are preserved.

### Files changed

- `src/app/(protected)/dashboard/page.tsx`
- `src/app/(protected)/dashboard/commit-log.tsx`
- `src/app/(protected)/dashboard/team-members.tsx`
- `src/server/api/routers/project.ts`
- `prisma/migrations/20261122171500_backfill_existing_index_status/migration.sql`
- `.gitignore` (ignores the isolated build output directory)

### Validation

- `npm run typecheck`: passed.
- `npm test`: passed, 3 URL validation tests.
- `npx prisma migrate deploy`: applied the existing-index status backfill.
- `npm run build`: passed using a separate build output directory because the active development server holds `.next/trace`.
- Dashboard static-data search: no placeholder stats, fake names/activity, fake timestamps, or simulated settings save behavior remain.

### Follow-up

- Add interactive pagination/filters only when their backing API and user needs are defined.
- Add dashboard integration tests for empty, indexing, indexed, and failed repository states.
- The temporary isolated build directory may remain locked by a running Next.js process; it is ignored by Git.

## 24. Summary Visibility Recovery

Follow-up investigation found two reasons repository insights could appear missing:

- The project selector could retain a stale local-storage project ID, leaving the dashboard without an active project even when the user had projects.
- The database contained 67 commit records, 50 of which had empty summaries. Earlier code converted failed AI summary requests into empty strings and never retried those rows.

### Implemented

- The project selector now falls back to the first accessible project and updates local storage.
- Repository Q&A is available for projects with indexed embeddings even if their index status field is stale.
- Missing commit summaries are explicitly labeled.
- Added an authorized, bounded summary-retry mutation that uses GitHub's structured commit file/patch response rather than attempting to treat an Octokit JSON response as raw diff text.
- Added a UI action to generate up to five missing commit summaries per click; the list refreshes when generation completes.
- The retry is available to project members except viewers.

### Validation

- TypeScript check passed.
- All 3 URL/SSRF tests passed.
- Existing database was queried only for aggregate counts: 9 projects (3 indexed, 6 idle), 175 embedding records, 67 commits, and 50 empty commit summaries.
- Summary retries were not triggered automatically; they require an explicit click because they consume model/API quota.

## 25. Stage 4/5 Retrieval and UI Modernization (Current Slice)

### Repository indexing and retrieval

- Added `RepositoryFile` metadata keyed by project, branch, and path, with blob SHA, commit SHA, language, byte size, and indexing time. The additive migration was deployed to the configured Neon database.
- Replaced the LangChain whole-file loader with bounded GitHub tree/blob retrieval. The indexer excludes unsupported/binary/generated/lock/environment-secret files and files larger than 1 MB, stops rather than silently truncating GitHub trees or repositories over 2,000 eligible files, and limits file/embedding work to bounded concurrency.
- Added line-aware declaration/symbol-boundary chunking, language detection, and stable chunk hashes. This is heuristic structural chunking, not a language-specific AST parser.
- Added blob-SHA change detection, reuse of unchanged files, update of commit metadata, stale-file cleanup after a complete successful scan, cleanup of legacy embedding rows, and retry/backoff for transient GitHub and embedding failures.
- File-level writes are transactional. Individual failures are logged and surfaced in job/project status; an incomplete run is not recorded as successful.
- Added hybrid PostgreSQL full-text and pgvector retrieval with reciprocal-rank fusion, plus a project-authorized manual re-index mutation and dashboard action.
- Added a database index for chunk-to-file cleanup lookups. Its migration was deployed successfully.

### Grounded repository Q&A

- Secured the server action with Clerk identity and project membership checks, validated input, and recorded a question audit event.
- Switched answer streaming to the Vercel AI SDK Google provider. The model receives repository evidence as untrusted user data, is instructed not to follow source-file instructions or invent file details, and must express uncertainty when evidence is insufficient.
- No matching retrieval context produces an explicit no-context answer rather than an ungrounded model response.
- Answers now show retrieved file excerpts with language, line ranges, branch-aware GitHub links, and saveable source metadata. Saved-reference JSON is validated before rendering.

### UI refresh

- Replaced the shared protected layout/navigation with a responsive shadcn sidebar shell and user menu.
- Restyled the landing page, repository connection, dashboard Q&A, saved answers, sign-in/up, usage, meetings placeholder, and not-found surfaces.
- Removed fabricated landing demo answers and the non-persistent billing/meeting waitlist forms. Billing and meetings now state clearly that those features are not configured/implemented.
- Added a configurable Next build output directory so production builds can run beside an active dev server without colliding on `.next/trace`.

### Changed files and schema

- Added `src/lib/code-chunking.ts`, `src/lib/code-chunking.test.ts`, and `src/lib/repository-retrieval.ts`.
- Updated `src/lib/github-loader.ts`, `src/app/(protected)/dashboard/actions.ts`, dashboard/Q&A components, the project router, workspace shell, landing/auth/connection/placeholder pages, and `next.config.js`.
- Added `RepositoryFile` and chunk relation/index metadata in `prisma/schema.prisma`.
- Added and deployed:
  - `20261122184000_repository_file_index`
  - `20261122190000_repository_file_chunk_index`
- No runtime dependencies were added. The test script now includes chunking tests.

### Validation

- `npm test`: passed, 11 tests (repository URL validation, file exclusions, language detection, chunk boundaries/line ranges, stable hashes, and character limits).
- `npm run typecheck`: passed.
- `npm run lint`: passed with no warnings/errors from ESLint; Next reports that `next lint` is deprecated.
- `npx prisma validate`: passed.
- `npx prisma migrate deploy`: both new additive migrations applied successfully.
- `npm run build` with `NEXT_BUILD_DIST_DIR=.next-ui-build`: passed. Next.js modified `tsconfig.json` during the build; that generated change was restored.
- `npx prisma generate` was attempted but Windows denied replacement of the Prisma query engine DLL while Next.js processes were active. The existing generated client exposes the new model and typechecking passes; regenerate after stopping the dev server if the local client needs refresh.
- A follow-up `prisma migrate status` could not reconnect to Neon (P1001); the deploy commands themselves reported each migration applied successfully.
- Browser visual review was unavailable in this session. The local development URL returned HTTP 500, so validate the interactive UI after restarting the dev server with the refreshed generated Prisma client.

### Remaining Stage 4/5 work

- Indexing still runs synchronously inside a tRPC request. Redis/BullMQ workers, durable queue retries, job monitoring, and webhook-triggered incremental sync remain outstanding; current concurrency and retries bound request work but do not make it background processing.
- The chunker uses declaration heuristics rather than AST parsers. Retrieval evaluation and larger repository integration tests remain outstanding.
- Re-indexing handles the default branch only. GitHub OAuth/App installation, webhook sync, and branch comparison remain later-stage work.
- The UI redesign covers current product routes, but Security, DevOps, Architecture, and Settings are not implemented and are intentionally not presented as working navigation items.

## 26. Stage 4/5/6 Continuation

### Implemented RAG improvements

- Retrieval now combines pgvector similarity and PostgreSQL full-text matching, reciprocal-rank fusion, lexical reranking, source-length penalties, and MMR-style file/result diversification.
- Reranking is capped and deterministic. Retrieval tests cover lexical preference, duplicate-result diversification, empty input, and result limits.
- Repository files receive optional AI-generated retrieval summaries during changed-file indexing. Chunk summaries include the file summary and enclosing symbol name when available.
- The query and answer pipeline supports configurable `GEMINI_MODEL`, defaults to `gemini-3.5-flash-lite`, and treats retrieved source as untrusted evidence.
- A pgvector HNSW cosine index migration is included for indexed chunks.

### Implemented controlled agents

- Added an AI Agents workspace with Code Explanation, Bug Detection, Code Review, Test Generation, Documentation, Refactoring Suggestions, and Change Impact Analysis modes.
- Every agent run retrieves repository context first and returns a grounded summary, findings, proposed changes, uncertainty, and retrieved-source metadata.
- Agent runs are audited and explicitly prohibit direct source modification or push operations. The UI labels proposed changes as suggestions only.

### Implemented GitHub pull request intelligence

- Added PullRequest and PullRequestFile database models and migration.
- Added paginated GitHub PR synchronization with pull request metadata, changed files, patch text, additions/deletions, authors, branches, merge state, and AI summaries.
- Added authorization-checked tRPC queries and mutations plus a dedicated Pull Requests UI.
- PR sync and agent runs emit audit events. PR summaries use untrusted-data boundaries and do not claim that tests or security scans executed.

### Clean-database authentication fix

- The database reset exposed a missing local-user synchronization path: a Clerk session could authenticate while no matching `User` row existed in Prisma, causing `UserToProject.userId` foreign-key violations during project creation.
- Added `ensureLocalUser()` and run it inside the protected tRPC middleware before any project-scoped procedure.
- Repository Q&A and AI Agent server actions also synchronize the authenticated Clerk user before database writes.
- Updated `/sync-user` to upsert by Clerk user ID rather than email address.
- Added optional `GEMINI_MODEL` environment configuration and runtime environment validation.

### Gemini embedding model recovery

- Replaced the unavailable `text-embedding-004` endpoint with configurable `gemini-embedding-001`, requesting 768 dimensions to remain compatible with the existing pgvector column.
- Document indexing uses `RETRIEVAL_DOCUMENT`; repository questions use `CODE_RETRIEVAL_QUERY`. Both response paths validate vector size and finite numeric values.
- Added per-project embedding model tracking. When a project’s model changes, its previous vectors and file index are cleared transactionally before rebuilding so vectors from different models are never mixed.
- Repository connection now reuses and retries an existing failed/idle project instead of creating duplicates, and the UI distinguishes a created project from a completed index.
- Applied migration `20261123210000_gemini_embedding_model`; existing projects with vectors are marked for a clean rebuild.
- Updated the default text-generation model to `gemini-3.5-flash-lite` after `gemini-3.8-flash` repeatedly returned HTTP 503 under load. A live `generateContent` request to `gemini-3.5-flash-lite` succeeded with the configured API key. Chat, agents, file summaries, commit summaries, and pull request summaries share the configurable model setting.

### RAG and indexing performance follow-up

- Repository chunks are embedded through Gemini `batchEmbedContents` in batches of at most 100. File summary generation runs concurrently with that file's batched embeddings; the existing bounded file concurrency and incremental blob-SHA detection remain in place.
- Added a PostgreSQL GIN expression index for the hybrid full-text search expression. Apply the migration with `npm run db:migrate`.
- Repository Q&A now accepts up to six short, page-local conversation messages to resolve follow-up questions. Previous assistant messages are explicitly context only; answers continue to rely on freshly retrieved repository evidence and include a concise summary, citations, and a confidence note.
- Agent results request a concise multi-sentence summary and use a bounded output-token budget to limit latency.

### Stage 4/5/6 validation

- `npm test`: 14 tests passed, including URL validation, chunk boundaries, exclusions, reranking, and MMR diversification.
- `npm run typecheck`: passed.
- `npm run lint`: passed with no ESLint errors; Next reports its existing `next lint` deprecation warning.
- `npx prisma validate`: passed.
- `npx prisma migrate deploy`: Stage 5/6 migration applied successfully, including PR tables, audit enum values, and pgvector HNSW index support.
- `npx prisma migrate status`: database schema is up to date after applying embedding model tracking.
- Live Gemini `embedContent` requests succeeded for document and code-query task types; each returned 768 finite dimensions.
- `npm run build` with `NEXT_BUILD_DIST_DIR=.next-gemini-build`: passed.
- `NEXT_BUILD_DIST_DIR=.next-ui-build npm run build`: passed and generated routes for `/agents` and `/pull-requests`.
- The development server was restarted and `http://localhost:3000/sign-in` returned HTTP 200.

### Stage 4/5/6 outstanding

- Move indexing and PR synchronization to Redis/BullMQ instead of synchronous request execution.
- Add GitHub webhooks and signature verification for incremental indexing and PR updates.
- Replace heuristic chunk boundaries with language-specific AST parsing for the highest-value TypeScript, Python, JavaScript, Java, Go, and Rust repositories.
- Add retrieval evaluation datasets, citation precision checks, answer faithfulness tests, and reranking quality benchmarks.
- Add approval/diff/sandbox infrastructure before agents can propose actual source patches.
- Add webhooks, branch history, commit impact, dependency-change detection, and protected-branch safeguards for later GitHub intelligence work.

## 27. Stage 5/6 UI, Error Handling, and Member Management Modernization

### Implemented

- **Test runner & offline execution**: Installed `tsx` devDependency and updated `package.json` test script to execute locally without remote registry calls. All 16 unit tests run and pass locally.
- **Dead code removal**: Safely removed stale Create-T3-App post router (`src/server/api/routers/post.ts`) and post component (`src/app/_components/post.tsx`), removed unused `meeting-card.tsx`, and removed 80 lines of commented-out legacy code from `src/lib/gemini.ts`.
- **Team membership & role management**: Added `addTeamMember`, `removeTeamMember`, and `updateMemberRole` procedures to `projectRouter` protected by OWNER/ADMIN role checks. Supports inviting members by email, assigning roles (OWNER, ADMIN, MEMBER, VIEWER), removing members (with last-owner safeguards), and emitting `PROJECT_MEMBER_ADDED` audit events.
- **Workspace header & navigation**: Upgraded protected layout with active repository indicators and branch badges in the sticky top bar. Added real-time status dots (green, amber, red) to repositories in the sidebar collapsible menu.
- **Accessible dialogs**: Replaced browser `window.confirm` in `ArchiveButton` with an accessible `AlertDialog` with clear confirmations, error toasts, and pending state spinners. Replaced disabled dummy invite button with interactive team management and invitation dialogs.
- **Grounded Q&A UX & error handling**: Added quick sample question chips, copy-to-clipboard button for generated answers, retry trigger, and contextual error alerts for API key or quota/rate-limit errors.
- **AI Agents UX**: Added task descriptions and sample prompt suggestions for each agent mode (Explain, Bug Detection, Code Review, Test Generation, Documentation, Refactor, Change Impact), severity badge coloring (high/medium/low), and copy actions for findings and proposed changes.
- **Pull Requests UX**: Added client-side search by title/#number/author, status filters (All, Open, Closed), expandable diff patch viewers for individual changed files, and copy PR summary action.
- **Repository connection feedback**: Added progress feedback during repository tree discovery and embedding generation, plus specific guidance for 404, rate limits, and authentication errors.
- **OpenRouter Primary + Gemini Fallback AI Provider**: Implemented `src/lib/ai-provider.ts` routing all text generation and streaming (Q&A, AI agents, commit summaries, file summaries, PR summaries) through OpenRouter `nvidia/nemotron-3-ultra-550b-a55b` (`POST https://openrouter.ai/api/v1/chat/completions`), with automatic fallback to Gemini (`GEMINI_MODEL`, defaulting to `gemini-3.5-flash-lite`) when OpenRouter is unconfigured or errors before streaming output. Embeddings remain on `gemini-embedding-001` (768 dimensions) for pgvector compatibility. Added OpenRouter key redaction (`sk-or-v1-...`) in `server-logger.ts` and unit tests in `src/lib/ai-provider.test.ts`.
- **UI Layout, Code References & Error Banner Polish**: Fixed overlapping `Connected GitHub repository` and `IndexStatus` layout on the dashboard by keeping the status badge compact (`shrink-0`) and moving failure details into a dedicated full-width `ErrorBanner` component (`src/components/error-banner.tsx`) powered by `src/lib/error-messages.ts`. Replaced clipped single-line tabs in `code-references.tsx` with wrapping file pills, full-path dark viewer headers, copy snippet actions, and clean line-numbered horizontal scrolling. Normalized `@uiw/react-md-editor` styling in `src/styles/globals.css`, improved commit log typography and avatar fallbacks, and unified user-friendly error formatting + retry triggers across Dashboard, Q&A, Agents, Pull Requests, and Create pages.
- **Audit Trail UI & Rich Event Logging**: Added a dedicated `/audit-logs` route (`src/app/(protected)/audit-logs/page.tsx`) and sidebar navigation entry (`Audit Trail`) backed by an authorized, cursor-paginated `project.getAuditLogs` query. Formatted audit metadata with `src/lib/audit-format.ts` (Repository, AI & Agents, Pull Requests, Access & Team), added category filtering, search, JSON export, actor resolution (including passing authenticated user IDs into repository indexing and PR sync), member removal/role-change audit events, and rich audit summaries in the Dashboard Activity tab.
