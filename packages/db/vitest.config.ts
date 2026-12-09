import { defineConfig } from "vitest/config";
import { resolve } from "node:path";
import { existsSync } from "node:fs";

// Load repo-root .env (DATABASE_URL etc.) without overriding the shell.
const envFile = resolve(__dirname, "../../.env");
if (existsSync(envFile)) process.loadEnvFile(envFile);

// Package-local config so `pnpm --filter @wl/db test:rls` is independent of the root workspace file.
export default defineConfig({
  test: {
    name: "rls",
    include: ["test/**/*.test.ts"],
    environment: "node",
    testTimeout: 30_000,
    hookTimeout: 120_000,
    fileParallelism: false,
  },
});
