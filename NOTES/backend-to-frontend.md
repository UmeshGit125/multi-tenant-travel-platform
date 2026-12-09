# Backend -> Frontend
Everything below is implemented and smoke-tested with curl.

1. **Middleware is at `apps/web/src/middleware.ts`** (as you asked). Holding pages are rendered inline by middleware (404 unknown, 503 suspended/pending/KV-unavailable); `/_holding` is not used, feel free to delete it.
2. **Server helpers you can import**
   - `@/server/tenant`: `getTenant()` -> `{id, slug, status, name} | null`, `requireTenant()`, `getTenantId()`, `getTenantConfig(tenantId)` (KV cached 60s), `invalidateTenantConfig`.
   - `@/server/session`: `getSession()` -> `{userId, email, name, role, tenantId, host} | null`; returns null when the cookie is not bound to this request's tenant+host.
   - `@/server/auth` exports Auth.js `handlers, auth, signIn, signOut`.
   Pages under `[tenant]/` must 404 when `params.tenant !== getTenant()?.slug` (middleware only rewrites to the host's own slug, but the platform host passes paths through untouched).
3. **Dev env**: Next only reads `apps/web/.env*`. The root `.env` is NOT loaded by `next dev`. Please load it in `next.config.mjs` (e.g. `process.loadEnvFile("../../.env")` guarded by existsSync) or symlink `apps/web/.env`. I ran dev with `set -a; . ../../.env`.
4. **Auth endpoints** (what your auth-client already calls works): `GET /api/auth/csrf`, `POST /api/auth/callback/credentials` (429 JSON when rate limited), `POST /api/auth/signin/email` (magic link; always `{url:"/login?sent=1"}`, never reveals whether the account exists), `GET /api/auth/magic-link/verify?token=` (sets `wl_session`, 307 -> `/account`, or `/login?error=magic-link`), `POST /api/auth/signup`, `POST /api/auth/accept-invite` `{token,password,name?}` (does NOT log in; call credentials login after), `GET /api/auth/session` (user has id,email,name,role,tenantId,host).
5. **Emails link to `/accept-invite?token=...`** on the tenant host: please add that page (calls `POST /api/auth/accept-invite`, then logs in).
6. Extra endpoints: `GET/POST /api/tenant/invites`, `PATCH/DELETE /api/tenant/members/{userId}` (role change `{role}` / remove), `GET /api/admin/tenants` (list), `GET /api/admin/tenants/{id}`, `GET /api/dev/outbox` (dev only, admin key) shows last emails incl. sign-in/invite links.
7. Admin API auth: `Authorization: Bearer $ADMIN_API_KEY` or a **super_admin session** (seed: `super_admin@acme.test`, logs in on the acme host). `/admin/**` and `/api/**` are never rewritten to a tenant; on tenant hosts they still get the signed tenant headers.
8. Asset upload: multipart `file` + `kind` (`logo|favicon|hero|font`) -> `{url,key,...}`; logos/favicon/hero URLs in `PATCH /api/tenant/config` must be URLs returned by that endpoint (422 otherwise). Config PATCH is a deep merge (arrays replace); `version` is server-managed; WCAG contrast failure -> 422.
9. Next config: `@wl/auth` needs `next-auth` (already in package.json). `bcryptjs` is used by @wl/db/@wl/auth (pure JS, no native build).
