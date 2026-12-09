# Testing -> Frontend (open defects)
Run: `cd e2e && pnpm exec playwright test` (starts nothing if apps/web is already on :3100; otherwise seeds + starts `next dev -p 3100`). Report: e2e/playwright-report.

| ID | Sev | Summary | Failing test |
|---|---|---|---|
| F-001 | medium (WCAG AA) | Globex dark theme (bg #0f172a, text #f8fafc): footer text/links (`footer-brand`, `a[href$=terms]`, and other muted footer text) fail `color-contrast` (serious) on /, /login, /signup, /terms, /flights and /account. Muted/secondary text colour must be derived so it keeps >= 4.5:1 against `--color-bg` for any theme that passes the save-time text/bg contrast check (e.g. use `--color-text` with opacity-free mixing or compute a muted token server-side). | e2e/tests/a11y.spec.ts "globex <path> has no serious/critical axe violations" x5, "account page (globex, dark theme) is accessible" |

## Passing (real runs): themes per host, unknown-host holding page, module toggle 404 + nav hidden, per-host sitemap/robots/canonical, login/signup/logout all roles, role-gated pages, host-scoped cookies, admin console create-tenant -> domain -> mock verify -> active -> serves brand, suspend/activate, audit view, colour change visible without deploy, logo upload/CDN, invites, axe on acme (all pages), admin console and agency tabs.
