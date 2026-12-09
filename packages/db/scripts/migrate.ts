import { spawnSync } from "node:child_process";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";
import { loadRootEnv, superuserUrl } from "./env";

loadRootEnv();
const pkgDir = resolve(dirname(fileURLToPath(import.meta.url)), "..");

/** Applies SQL migrations as the owner/superuser, then syncs app_user/admin_user passwords from env URLs. */
export async function migrate(): Promise<void> {
  const url = superuserUrl();
  const r = spawnSync("npx", ["prisma", "migrate", "deploy", "--schema", "prisma/schema.prisma"], {
    cwd: pkgDir, stdio: "inherit", env: { ...process.env, DATABASE_URL: url },
  });
  if (r.status !== 0) throw new Error("prisma migrate deploy failed");

  const client = new pg.Client({ connectionString: url });
  await client.connect();
  try {
    for (const [role, envKey] of [["app_user", "DATABASE_URL"], ["admin_user", "DATABASE_ADMIN_URL"]] as const) {
      const raw = process.env[envKey];
      if (!raw) continue;
      const u = new URL(raw);
      if (decodeURIComponent(u.username) !== role) continue;
      const pw = decodeURIComponent(u.password).replace(/'/g, "''");
      await client.query(`ALTER ROLE ${role} PASSWORD '${pw}'`);
    }
  } finally {
    await client.end();
  }
}

if (import.meta.url === `file://${process.argv[1]}`) {
  migrate().then(() => console.log("migrations applied"), (e) => { console.error(e); process.exit(1); });
}
