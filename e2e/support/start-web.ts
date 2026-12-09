// Playwright webServer: reset+seed the DB, flush Redis, then start apps/web.
import { spawnSync, spawn } from "node:child_process";
import { resolve } from "node:path";
import { existsSync } from "node:fs";
import Redis from "ioredis";

const root = resolve(__dirname, "../..");
if (existsSync(resolve(root, ".env"))) process.loadEnvFile(resolve(root, ".env"));
const PORT = process.env.WEB_PORT ?? "3100";

async function main() {
  // Non-destructive by default (idempotent seed); FULL_RESET=1 drops + migrates + seeds (CI / fresh DB).
  const full = process.env.FULL_RESET === "1";
  if (full) { const rd = new Redis(process.env.REDIS_URL ?? "redis://localhost:6380"); await rd.flushdb(); await rd.quit(); }
  const r = spawnSync("pnpm", ["--filter", "@wl/db", "exec", "tsx", ...(full ? ["scripts/reset.ts", "--seed"] : ["scripts/seed.ts"])], { cwd: root, stdio: "inherit" });
  if (r.status !== 0) { console.error("DB reset+seed failed"); process.exit(1); }
  const mode = process.env.E2E_PROD === "1" ? "start" : "dev";
  const child = spawn("pnpm", ["--filter", "@wl/web", "exec", "next", mode, "-p", PORT], { cwd: root, stdio: "inherit", env: process.env });
  for (const s of ["SIGINT", "SIGTERM"] as const) process.on(s, () => child.kill(s));
  child.on("exit", (c) => process.exit(c ?? 0));
}
main();
