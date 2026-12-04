# Create T3 App

This is a [T3 Stack](https://create.t3.gg/) project bootstrapped with `create-t3-app`.

## What's next? How do I make an app with this?

We try to keep this project as simple as possible, so you can start with just the scaffolding we set up for you, and add additional things later when they become necessary.

If you are not familiar with the different technologies used in this project, please refer to the respective docs. If you still are in the wind, please join our [Discord](https://t3.gg/discord) and ask for help.

- [Next.js](https://nextjs.org)
- [NextAuth.js](https://next-auth.js.org)
- [Prisma](https://prisma.io)
- [Drizzle](https://orm.drizzle.team)
- [Tailwind CSS](https://tailwindcss.com)
- [tRPC](https://trpc.io)

## Learn More

To learn more about the [T3 Stack](https://create.t3.gg/), take a look at the following resources:

- [Documentation](https://create.t3.gg/)
- [Learn the T3 Stack](https://create.t3.gg/en/faq#what-learning-resources-are-currently-available) — Check out these awesome tutorials

You can check out the [create-t3-app GitHub repository](https://github.com/t3-oss/create-t3-app) — your feedback and contributions are welcome!

## How do I deploy this?

Follow our deployment guides for [Vercel](https://create.t3.gg/en/deployment/vercel), [Netlify](https://create.t3.gg/en/deployment/netlify) and [Docker](https://create.t3.gg/en/deployment/docker) for more information.

## Application logging

Server workflows emit structured JSON logs with an ISO timestamp, level, event name, and a correlation ID. Repository indexing, Gemini embeddings, retrieval and agent runs, GitHub commit/PR sync, tRPC procedures, and API failures include project/job identifiers and durations where available.

Set `LOG_LEVEL` to `debug`, `info`, `warn`, or `error` to control output (default: `info`). Logs redact authorization values, tokens, API keys, secrets, cookies, and repository question/source content fields. They intentionally omit raw repository source, prompts, diffs, patches, and user questions.

## Repository indexing and RAG

Repository indexing sends code chunks to Gemini's batch embedding endpoint in groups of up to 100, preserving each chunk's file and line metadata. File summaries and embeddings are generated concurrently with bounded file-level concurrency. Unchanged files are reused on incremental re-indexes.

Apply pending database migrations with `npm run db:migrate`. This includes a PostgreSQL GIN full-text index used alongside pgvector search. Repository Q&A keeps the last three turns in page memory for follow-up questions; each response still uses fresh repository retrieval as its only source for code claims. Clearing conversation context removes that temporary history.
