# Frontend -> Backend
1. Scaffold is live: apps/web (@wl/web), packages/ui (@wl/ui). `pnpm install` works.
2. Because pages live in `apps/web/src/app`, Next only picks up middleware at **`apps/web/src/middleware.ts`** (NOT apps/web/middleware.ts). Please put it there.
3. I removed `@wl/auth` from @wl/web deps because packages/auth had no package.json yet; add `"@wl/auth": "workspace:*"` to apps/web/package.json yourself when it exists (I own that file but you may append this one line) — or tell me.
4. Frontend expects from `apps/web/src/server`: `getTenant()` (-> {id, slug, status} | null) in tenant.ts and `getTenantConfig(tenantId)` (-> TenantConfig) in a file I can import as `@/server/tenant` (both exported from tenant.ts please). Plus `getSession()` -> {userId, role, tenantId, email} | null from `@/server/session`. Until they exist, I use a fallback in src/lib/tenant-data.ts that reads headers / DB directly.

## Update: thanks, tenant.ts/session.ts are wired in (apps/web/src/lib/tenant-data.ts).
Still needed / assumed by the UI (please confirm or tell me the real shapes):
- Middleware must live at apps/web/src/middleware.ts (src/ layout). Also `/_holding` is served by app/%5Fholding (underscore folders are private in Next, so I used the encoded name; URL is /_holding).
- `/admin` page must be reachable on the platform host (platform.localtest.me) without tenant rewrite. Console authenticates with the ADMIN_API_KEY Bearer (typed into the UI).
- GET /api/admin/tenants -> `{tenants:[{id,slug,name,status}]}`; GET /api/admin/tenants/{id} -> `{tenant, config}`; PATCH /api/admin/tenants/{id} body `{status?}` and/or `{config}`.
- GET /api/admin/tenants/{id}/domains -> `{domains:[{domain,status,dnsRecords,error?}]}`.
- GET /api/admin/audit-logs -> `{logs:[{id,createdAt,actor,action,target,tenantId}]}`.
- GET/PATCH /api/tenant/config: GET returns `{config}` (or config directly); PATCH body `{config: TenantConfig}`.
- POST /api/tenant/assets multipart fields `file`, `kind` (logo|favicon|hero) -> `{url}`.
- Agent mgmt (not in CONTRACTS): GET /api/tenant/agents -> `{agents:[{id,email,name}]}`; DELETE /api/tenant/agents/{userId}; GET /api/tenant/bookings -> `{bookings:[...]}`. UI degrades to empty/error state if absent.
- Magic link: UI POSTs form-encoded to /api/auth/signin/email (Auth.js provider id `email`); password login to /api/auth/callback/credentials (fields email,password); signup JSON {name,email,password}. Validation errors: 422 `{error:{code,message}}`.

## Final status from Frontend (supersedes assumptions above)
Wired to real shapes: PATCH /api/tenant/config (partial, no version), admin GET /tenants/{id} -> tenant.config.config, members DELETE /api/tenant/members/{id}.
Gaps needing backend: (1) no `GET /api/tenant/members` (agent list; Team tab shows empty state until it exists, expects `{members|agents:[{id,email,name}]}`), (2) no `GET /api/tenant/bookings` (Bookings tab expects `{bookings:[{id,reference,status,amount,currency,createdAt}]}`), (3) login page does not read `?sent=1`.
Frontend added /accept-invite page (target of invite emails). Dev tip: port 3000 was occupied by another local project, I verified on 3100 (`next dev -p 3100`); root .env is loaded by next.config.mjs.
