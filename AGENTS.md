# AGENTS

## Purpose
This file helps AI coding agents understand the uigen repository and its main conventions.

## Project overview
- `uigen` is a Next.js 15 App Router application for AI-powered React component generation.
- The app uses an in-memory virtual filesystem for generated component code and persists projects to SQLite via Prisma.
- AI generation is handled through `src/app/api/chat/route.ts` and can use the Anthropic Claude API or a built-in mock provider.

## Key directories
- `src/app/` - Next.js App Router routes and UI entry points.
- `src/components/` - reusable UI components, including chat, editor, preview.
- `src/actions/` - server-side data actions for users and projects.
- `src/lib/` - shared utilities, contexts, file system logic, AI prompt/provider setup, transformer pipeline.
- `src/generated/prisma/` - generated Prisma client; do not edit directly.

## Important conventions
- `@/` alias is used across import paths.
- `src/app/api/chat/route.ts` is the central AI interaction endpoint.
- The app stores project state as JSON strings in Prisma fields (`messages`, `data`).
- `ANTHROPIC_API_KEY` is optional. If it is not set, the app uses a mock AI provider.
- The mock provider is implemented in `src/lib/provider.ts`; the real production model is `claude-haiku-4-5`.
- `src/lib/file-system.ts` defines the virtual filesystem and supports create/read/update/delete/rename operations.
- `src/lib/transform/jsx-transformer.ts` generates preview HTML and import maps for runtime component rendering.

## Build and development
- `npm install` - install dependencies
- `npm run setup` - install dependencies, generate Prisma client, run migrations
- `npm run dev` - start Next.js development server with Turbopack
- `npm run build` - build for production
- `npm run lint` - run Next.js ESLint
- `npm test` - run Vitest tests
- `npm run db:reset` - reset database migrations (destructive)

## Important project-specific notes
- Do not run `npm audit fix` in this repo. Dependencies are intentionally pinned and compatibility-sensitive.
- The app expects Node.js 18+.
- The preview/editor experience is built around a virtual filesystem, not actual disk writes.
- Database migrations and Prisma generation are required before running the app.

## Best places to make changes
- Add API or data-layer logic in `src/actions/` and keep route handlers thin.
- Update AI prompt behavior in `src/lib/prompts/generation.ts`.
- Preserve the `VirtualFileSystem` abstraction in `src/lib/file-system.ts` when changing editor or chat tools.
- Use existing tests in `src/lib/__tests__/` and component tests under `src/components/*/__tests__/` for coverage guidance.

## Useful references
- README: `README.md`
- Prompt configuration: `src/lib/prompts/generation.ts`
- AI provider and mock logic: `src/lib/provider.ts`
- Virtual filesystem: `src/lib/file-system.ts`
- Chat API: `src/app/api/chat/route.ts`
