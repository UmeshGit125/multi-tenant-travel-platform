## What and why

## Tenant data & isolation (required)
- [ ] Does this PR touch tenant data (tables, queries, uploads, cache keys, sessions)?  yes / no
- [ ] If yes, how was isolation tested? (RLS suite case added in `packages/db/test`, cross-tenant API test, e2e) :
- [ ] New table? It has `tenant_id NOT NULL`, RLS enabled + forced, policy, `(tenant_id, ...)` index.
- [ ] New route / server action calls `can()` and takes the tenant from `getTenant()` (never body/query).
- [ ] No hard-coded colors/fonts/logos; no raw DB client outside `packages/db`.

## Checks
- [ ] `pnpm typecheck` / `pnpm lint` / unit / `test:rls` green locally
- [ ] Preview deployment URL verified
