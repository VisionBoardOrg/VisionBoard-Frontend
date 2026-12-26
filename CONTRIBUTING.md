# Contributing to VisionBoard

Thank you for your interest in contributing to **VisionBoard**! Whether you are fixing a bug, improving documentation, optimizing performance, or proposing a new feature, your contributions are welcome.

Please also read our [Code of Conduct](./CODE_OF_CONDUCT.md) and [Security Policy](./SECURITY.md) before contributing.

---

## Table of Contents

- [Getting Started](#getting-started)
- [Development Workflow](#development-workflow)
- [Project Conventions](#project-conventions)
- [Testing & Quality Checks](#testing--quality-checks)
- [Pull Request Process](#pull-request-process)
- [Security & Real-Time Constraints](#security--real-time-constraints)
- [Reporting Bugs & Requesting Features](#reporting-bugs--requesting-features)

---

## Getting Started

### Prerequisites

- **Node.js**: `>= 20.x` recommended (minimum `18.17.0`)
- **Package Manager**: `pnpm` (`10.x` — declared in `package.json` `packageManager`)
- **Database**: PostgreSQL instance (local PostgreSQL, Supabase, or Neon)

### Local Setup

1. **Fork and clone the repository:**
   ```bash
   git clone https://github.com/VisionBoardOrg/VisionBoard-Frontend.git
   cd VisionBoard-Frontend
   ```

2. **Install dependencies:**
   ```bash
   pnpm install
   ```
   `postinstall` automatically runs `prisma generate`.

3. **Configure environment variables:**
   ```bash
   cp .env.example .env.local
   ```
   Fill in the required local variables in `.env.local` (at minimum `DATABASE_URL`, `DIRECT_URL`, `AUTH_SECRET`, and `NEXTAUTH_URL`). Never commit `.env` or `.env.local`.

4. **Push the database schema:**
   ```bash
   pnpm dlx prisma db push
   ```

5. **Start the development server:**
   ```bash
   pnpm dev
   ```
   Open [http://localhost:3000](http://localhost:3000).

---

## Development Workflow

1. **Pick or open an issue:** Check existing issues and [FEATURE_BACKLOG.md](./FEATURE_BACKLOG.md) before starting large changes. For significant features or architectural changes, open a feature request issue first to align on scope.
2. **Create a branch from `main`:**
   ```bash
   git checkout -b feat/short-description
   ```
   Common prefixes: `feat/`, `fix/`, `perf/`, `refactor/`, `docs/`, `chore/`.
3. **Make focused, minimal commits** following [Conventional Commits](https://www.conventionalcommits.org/):
   - `feat: add task assignment filtering`
   - `fix: handle empty assignee list in board card`
   - `perf: memoize task dependency lookup`
   - `refactor: simplify auth callback validation`
   - `docs: clarify local environment setup`
   - `chore: bump eslint config`
4. **Run checks** before pushing (see [Testing & Quality Checks](#testing--quality-checks)).
5. **Open a Pull Request** targeting `main` and fill out the PR template.

---

## Project Conventions

### Tech Stack Notes

- **Next.js 16 (App Router)** + **React 19** + **TypeScript 5.9**
- **Tailwind CSS v4** with design tokens in `app/globals.css`
- **Prisma ORM 5** (PostgreSQL)
- **Zustand** for client state
- **Vitest** for unit tests

> **Important:** This project uses Next.js 16, which includes breaking changes from earlier versions. Check the relevant docs in `node_modules/next/dist/docs/` before relying on older Next.js patterns.

### UI & Design System

All UI contributions must follow [DESIGN.md](./DESIGN.md):

- Use **Plus Jakarta Sans** typography and predefined Tailwind tokens from `app/globals.css` — avoid hardcoded hex colors.
- Ensure every interactive element displays `cursor-pointer` (and disabled controls show `cursor-not-allowed opacity-50`).
- Reuse primitives from `components/reusables/` where possible (`<PrimaryButton>`, `<SecondaryButton>`, `<Logo>`, etc.).

### Code Organization

- `app/` — Next.js App Router pages, layouts, and API route handlers
- `components/` — React UI components grouped by domain (`board/`, `copilot/`, `dashboard/`, `docs/`, `goals/`, `reusables/`, `roadmap/`, `tasks/`, etc.)
- `lib/` — Database client, validation schemas, auth helpers, AI utilities
- `hooks/` — Custom React hooks
- `store/` — Zustand stores
- `types/` — Shared TypeScript types
- `prisma/` — Prisma schema and migrations
- `__tests__/` — Vitest test suites

---

## Testing & Quality Checks

Before submitting a PR, run the checks that apply to your change:

```bash
# Lint with ESLint
pnpm lint

# Run unit tests (Vitest)
pnpm test

# Type-check with TypeScript
pnpm exec tsc --noEmit

# Production build (generates Prisma client + Next.js build)
pnpm build

# Dependency security audit (high/critical)
pnpm audit:security
```

---

## Pull Request Process

- Keep PRs focused on a single logical change; smaller PRs are faster to review and merge.
- Link any related issues using `Closes #<number>` in the PR description.
- Include screenshots or short screen recordings for visual/UI changes.
- Ensure CI checks pass and address review feedback promptly.
- Wait for maintainer approval before merging (maintainers will squash or merge once approved).

---

## Security & Real-Time Constraints

- **Security vulnerabilities:** Never disclose vulnerabilities in public issues or PRs. Follow [SECURITY.md](./SECURITY.md) and email **security@vision-board.tech**.
- **Auth & Input Safety:**
  - Every API route must verify workspace membership (and role via `lib/auth/require-role.ts` for privileged operations).
  - Sanitize database-sourced text before embedding it in AI prompts via `lib/ai/prompt-sanitize.ts`.
  - Sanitize user-generated HTML/rich text and validate external redirects using `lib/safe-redirect.ts`.
- **WebSocket Scaling Constraint:** See [AGENTS.md](./AGENTS.md). The current custom WebSocket layer (`hooks/useWebSocket.ts`, `store/cursor-store.ts`) is stateful and does not work across serverless or multi-instance replicas. Do **not** add features that depend on cross-instance WebSocket delivery in production until a managed real-time service is integrated.

---

## Reporting Bugs & Requesting Features

- **Bug reports:** Use the [Bug Report issue template](./.github/ISSUE_TEMPLATE/bug_report.yml).
- **Feature requests:** Use the [Feature Request issue template](./.github/ISSUE_TEMPLATE/feature_request.yml).
- **Security issues:** Follow [SECURITY.md](./SECURITY.md).
