import { spawnSync } from "node:child_process";
import { resolve } from "node:path";
const root = resolve(__dirname, "../..");
const r = spawnSync("pnpm", ["--filter", "@wl/db", "exec", "tsx", "scripts/reset.ts", "--seed"], { cwd: root, stdio: "inherit" });
process.exit(r.status ?? 1);
