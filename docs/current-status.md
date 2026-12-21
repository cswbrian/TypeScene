# TypeScene current status

This is the current handoff summary for maintainers and coding agents. It is
more authoritative for present-day work than dated plans under
`docs/superpowers/plans/`.

**Reviewed:** 2026-12-22

## Product and runtime

- TypeScene is a Traditional-Chinese-first visual archive of everyday Chinese
  typography.
- The web app is a Next.js App Router application served by vinext on Cloudflare
  Workers.
- Local development uses Vite, Miniflare, local D1, and local R2 state.
- Production bindings are defined in `apps/web/cloudflare.config.ts`:
  `DB`, `IMAGES`, and `ASSETS`. The configured production D1 ID is the source
  of truth; do not copy IDs from older documentation.

## Current application areas

- Public archive: gallery, glyph, photo, city, category, font, calligrapher,
  and contributor pages.
- Contribution workflow: `/collect`, Google sign-in, vision-assisted character
  suggestions, manual crop review, draft/publish flow, and metadata handling.
- Account workflow: Google OAuth callback, hashed D1 sessions, contributor
  handles, quotas, and signed-in hints.
- Review workflow: `/me`, corrections, audit records, and `/admin` dashboards.
- Delivery: Worker HTML/API caching for anonymous public routes and optional
  direct R2 media delivery through `MEDIA_BASE_URL`.
- Database: migrations `0001` through `0008` are present in
  `packages/db/migrations/`.

## Source-of-truth files

- Runtime and bindings: `apps/web/cloudflare.config.ts`, `apps/web/worker.ts`
- Commands and dependencies: `apps/web/package.json`
- Local variables: `apps/web/.dev.vars.example`
- Schema: `packages/db/migrations/` and `packages/db/README.md`
- Architecture: `docs/architecture.md`
- Product requirements: `spec.md`
- Agent workflow: `AGENTS.md`

## Known maintenance items

- The full typecheck currently reports two existing test-file cast errors in
  `apps/web/lib/corrections.test.ts`.
- The full test suite includes tests that bind a loopback HTTP server. Restricted
  sandboxes may fail those tests with `listen EPERM`; rerun in a normal shell or
  CI before treating that as an application failure.
- The dated deployment plan contains historical “current gaps” and old phase
  checklists. Confirm the source files and this document before acting on it.
- There is no repository-wide workspace package at the root; application package
  commands intentionally run from `apps/web/`.

## Operational rules

- Local migrations and local uploads are safe to exercise after setup.
- Remote migrations and Worker deployment are production mutations and require
  explicit approval.
- Never commit `.dev.vars`, session cookies, Cloudflare state, local databases,
  uploaded photos, or generated build output.

