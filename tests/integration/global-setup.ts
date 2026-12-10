// Integration global setup: reset + seed DB, make sure apps/web is running (starts `next dev` if not), flush tenant caches.
import { spawn, spawnSync, type ChildProcess } from "node:child_process";
import { resolve } from "node:path";
import { existsSync } from "node:fs";
import http from "node:http";

const root = resolve(__dirname, "../..");
if (existsSync(resolve(root, ".env"))) process.loadEnvFile(resolve(root, ".env"));
const PORT = Number(process.env.WEB_PORT ?? 3100);
let child: ChildProcess | undefined;

const ping = () => new Promise<boolean>((ok) => {
  const r = http.get({ host: "127.0.0.1", port: PORT, path: "/api/health", headers: { host: `acme.platform.localtest.me:${PORT}` }, timeout: 3000 }, (res) => { res.resume(); ok((res.statusCode ?? 500) < 500); });
  r.on("error", () => ok(false)); r.on("timeout", () => { r.destroy(); ok(false); });
});

export async function setup() {
  // Default: NON-destructive (idempotent seed). Developers' dev server + DB stay intact; the seed restores
  // demo tenants' config/passwords and re-warms KV host keys. FULL_RESET=1 (CI/fresh DB) drops + migrates + seeds.
  if (process.env.SKIP_DB_RESET !== "1") {
    const script = process.env.FULL_RESET === "1" ? ["scripts/reset.ts", "--seed"] : ["scripts/seed.ts"];
    if (process.env.FULL_RESET === "1") { const { default: Redis } = await import("ioredis"); const rd = new Redis(process.env.REDIS_URL ?? "redis://localhost:6380"); await rd.flushdb(); await rd.quit(); }
    const r = spawnSync("pnpm", ["--filter", "@wl/db", "exec", "tsx", ...script], { cwd: root, stdio: "inherit", env: process.env });
    if (r.status !== 0) throw new Error("DB seed/reset failed");
  }
  // Rate-limit counters (rl:*) persist for up to an hour in the shared dev Redis; a fresh CI run starts without them.
  { const { default: Redis } = await import("ioredis"); const rd = new Redis(process.env.REDIS_URL ?? "redis://localhost:6380");
    const keys = await rd.keys("rl:*"); if (keys.length) await rd.del(...keys); await rd.quit(); }
  if (!(await ping())) {
    child = spawn("pnpm", ["--filter", "@wl/web", "exec", "next", "dev", "-p", String(PORT)], { cwd: root, stdio: "ignore", env: { ...process.env, PORT: String(PORT) } });
    const t0 = Date.now();
    while (Date.now() - t0 < 120_000 && !(await ping())) await new Promise((r) => setTimeout(r, 1500));
    if (!(await ping())) throw new Error(`apps/web did not come up on :${PORT} (GET /api/health)`);
  }
  await warm();
}
/** Next dev compiles routes on first hit; the edge resolver has a 1.5s budget, so pre-compile everything (else first hits 503). */
async function warm() {
  const routes = ["/api/health", "/", "/flights", "/trains", "/planner", "/login", "/signup", "/account", "/agency", "/terms", "/privacy", "/robots.txt", "/sitemap.xml",
    "/api/auth/csrf", "/api/auth/session", "/api/tenant/config", "/api/tenant/assets", "/api/tenant/invites", "/api/auth/signup", "/api/auth/accept-invite",
    "/api/admin/tenants", "/api/admin/audit-logs", "/api/admin/jobs/domains/poll", "/api/internal/host", "/_holding"];
  const get = (host: string, path: string) => new Promise<number>((ok) => {
    const r = http.request({ host: "127.0.0.1", port: PORT, path, method: "GET", headers: { host: `${host}:${PORT}` }, timeout: 90_000 }, (res) => { res.resume(); res.on("end", () => ok(res.statusCode ?? 0)); });
    r.on("error", () => ok(0)); r.on("timeout", () => { r.destroy(); ok(0); }); r.end();
  });
  for (const host of ["acme.platform.localtest.me", "book.partner-b.localtest.me", "unknown.example.test"])
    for (const p of routes) for (let i = 0; i < 3; i++) { const c = await get(host, p); if (c !== 503 && c !== 0) break; await new Promise((r) => setTimeout(r, 1000)); }
}

export async function teardown() { child?.kill("SIGTERM"); }
