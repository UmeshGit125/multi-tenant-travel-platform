import { existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";

/** Loads the repo-root .env for CLI scripts (does not override already-set vars). */
export function loadRootEnv(): void {
  const root = resolve(dirname(fileURLToPath(import.meta.url)), "../../../.env");
  if (existsSync(root)) process.loadEnvFile(root);
}

export const superuserUrl = (): string =>
  process.env.DATABASE_SUPERUSER_URL ?? "postgresql://postgres:postgres@localhost:5433/wl";
