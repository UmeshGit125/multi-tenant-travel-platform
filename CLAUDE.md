<!-- GENERATED from rules/RULES.md by scripts/sync-rules.mjs - do not edit; edit the source and run `node scripts/sync-rules.mjs`. -->
# CLAUDE.md

# Platform rules (single source of truth)

This repo is a multi-tenant white-label travel platform (one Next.js deployment, many partner brands). A cross-tenant data leak is a trust and compliance incident. These rules are enforced by lint, the RLS suite and CI, not by trust.
Edit THIS file only (`rules/RULES.md`), then run `node scripts/sync-rules.mjs`. CI runs `node scripts/sync-rules.mjs --check`.

## Layout
- `apps/web` Next.js app: `middleware.ts` (host -> tenant), `src/app/[tenant]/**` pages, `src/app/admin/**` Super Admin console, `src/app/api/**` routes, `src/server/**` server helpers.
- `packages/db` Prisma schema, migrations, RLS policies, `withTenant` / `withAdmin`.
- `packages/auth` sessions and the `can()` RBAC helper. `packages/config` tenant config Zod schema. `packages/ui` token-only components. `packages/adapters` supply API stubs.

## Commands
- `pnpm install`, `pnpm typecheck`, `pnpm lint`, `pnpm exec vitest run --project unit` (unit), `pnpm test:rls` (P0 isolation gate), `pnpm exec vitest run --project integration`, `pnpm test:e2e`, `pnpm infra:up`.

## Tenant rules (non-negotiable)
1. Always use the tenant-scoped DB client: `withTenant(tenantId, tx => ...)` from `@wl/db`. Super Admin work uses `withAdmin(actor, ...)` which writes `audit_log`.
2. Never import a raw DB client (`@prisma/client`, `pg`, `postgres`, ...) outside `packages/db` (lint: `wl/no-raw-db-client`).
3. Never read the tenant id from the request body, query string, params or client headers. Use `getTenant()` which verifies the signed `x-tenant-id`/`x-tenant-sig` headers set by middleware.
4. Every new table has `tenant_id uuid NOT NULL`, a `(tenant_id, ...)` index, `ENABLE` + `FORCE ROW LEVEL SECURITY` and a policy `tenant_id = current_setting('app.tenant_id', true)::uuid`. The RLS suite introspects the catalog and fails if any tenant table lacks these.
5. Every new route/server action checks `can(user, action, resource)` on the server. Hiding UI is not access control.
6. Never hard-code colors, fonts or logos. UI reads CSS variables only (`var(--color-primary)`, `--color-secondary`, `--color-accent`, `--color-bg`, `--color-text`, `--font-body`, `--font-heading`, `--radius`). Hex colors are banned in `packages/ui` (lint: `wl/no-hex-colors`).
7. Sessions are host-scoped: cookie `wl_session` has no Domain attribute and carries `tenantId` + `host`; reject on mismatch.
8. Uploads go to `tenants/<tenantId>/...` only; validate type and size.
9. TypeScript `strict`. `any` only with an explanatory comment (lint: `wl/any-needs-comment`).
10. Errors are JSON `{ error: { code, message } }` with 401/403/404/422/429.

## Adding a tenant-scoped table (checklist)
Prisma model with `tenantId` -> migration SQL adding `ENABLE`/`FORCE ROW LEVEL SECURITY`, the policy above, `GRANT` to `app_user` (no BYPASSRLS) -> index `(tenant_id, ...)` -> add a cross-tenant test in `packages/db/test` -> run `pnpm test:rls`.

## PR checklist
Does the change touch tenant data? How was isolation tested? (see `.github/pull_request_template.md`).
