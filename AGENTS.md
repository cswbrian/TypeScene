# TypeScene agent guide

This file is the repository-wide operating guide for coding agents. It applies to
Codex, Claude Code, Cursor, and other agents working in this repository.

## Before changing anything

- Read `docs/current-status.md` for the current implementation state.
- Read the nearest README for the area being changed.
- Treat `docs/superpowers/plans/` as historical implementation records unless a
  document is explicitly marked current.
- Preserve unrelated working-tree changes.
- Do not read, print, commit, or copy secrets from `apps/web/.dev.vars`.

## Repository map

- `apps/web/`: the vinext/Next.js application running on Cloudflare Workers.
- `packages/db/migrations/`: append-only Cloudflare D1 migrations.
- `packages/db/README.md`: database table and migration notes.
- `docs/`: architecture, current status, runbooks, and historical plans.
- `inbox/`: local photo input for founder batch tools; contents are ignored.
- `.cloudflare/`, `.next/`, `.vinext/`, and `node_modules/`: generated local
  state; never edit or commit them.

## Local commands

Run application commands from `apps/web/`:

```bash
pnpm install --frozen-lockfile
pnpm run db:migrate:local
pnpm run dev
pnpm run test
pnpm exec tsc --noEmit
pnpm run build
```

Copy `.dev.vars.example` to `.dev.vars` only when local secrets are available.
Local development uses isolated Miniflare D1/R2 state. Never point local code at
production D1 or R2.

## Data and deployment safety

- `pnpm run db:migrate:remote` changes production D1. Run it only when the user
  explicitly requests a production migration and the migration has been
  reviewed.
- `pnpm run deploy` changes the production Worker. Never run it as part of a
  routine test or review.
- Do not use production session cookies in source files, test fixtures, logs, or
  commit messages.
- D1 migrations have no general rollback command. Prefer a new corrective
  migration and document the recovery path before applying a risky change.
- Treat uploaded photos, R2 objects, user records, sessions, and audit history
  as durable data. Check deletion and privacy effects before changing them.

## Change expectations

- Keep the existing vinext/Cloudflare structure and dependencies unless the task
  requires otherwise.
- Add or update focused tests for non-trivial behavior.
- Run the narrowest relevant tests first, then the full test and typecheck
  commands when practical.
- Report commands that could not run and distinguish environment restrictions
  from application failures.
- Do not modify generated Cloudflare state or environment files.

## Definition of done

A change is ready when the relevant behavior is implemented, documentation and
tests are updated, `git diff --check` is clean, and the final report names the
files changed, checks run, and any remaining risk.

