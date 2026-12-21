# Contributing to TypeScene

## Development environment

The repository pins Node through [`.node-version`](.node-version) and pnpm
through `apps/web/package.json`. From a fresh checkout:

```bash
cd apps/web
pnpm install --frozen-lockfile
pnpm run db:migrate:local
pnpm run dev
```

The local app is normally available at `http://localhost:5173`. The health
endpoint is `/api/health`. Local Cloudflare state is generated under
`apps/web/.cloudflare/` and is ignored by Git.

Copy `apps/web/.dev.vars.example` to `apps/web/.dev.vars` for optional Google
OAuth and OpenRouter configuration. The copied file must remain uncommitted.

## Checks

From `apps/web/`:

```bash
pnpm run test
pnpm exec tsc --noEmit
pnpm run build
```

Some integration-style tests start a loopback HTTP server, so the test process
must be allowed to bind to `127.0.0.1`. A restricted agent sandbox may report
`listen EPERM`; that is an environment limitation and should be rerun in normal
CI or a full local shell.

## Database and deployment

Use `pnpm run db:migrate:local` for local schema changes. Migrations in
`packages/db/migrations/` are append-only and should be reviewed as data-change
operations.

Production operations are intentionally separate:

```bash
pnpm run db:migrate:remote  # production D1; explicit approval required
pnpm run deploy             # production Worker; explicit approval required
```

Do not run either command during ordinary development, review, or testing.
See [`docs/current-status.md`](docs/current-status.md) and
[`packages/db/README.md`](packages/db/README.md) before making operational
changes.

## Pull requests and agent handoff

- Explain the user-visible behavior and data-impacting behavior.
- Include tests or explain why a test is not appropriate.
- Keep secrets, local state, generated output, and production cookies out of
  commits.
- Mention any skipped checks and why they were skipped.
- Update the relevant current documentation when routes, bindings, migrations,
  environment variables, or operational procedures change.

