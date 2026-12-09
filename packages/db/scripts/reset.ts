import pg from "pg";
import { loadRootEnv, superuserUrl } from "./env";
import { migrate } from "./migrate";

loadRootEnv();

/** DEV ONLY: drops and recreates the public schema, re-migrates, and (with --seed) reseeds. */
async function main(): Promise<void> {
  if (process.env.NODE_ENV === "production") throw new Error("refusing to reset in production");
  const client = new pg.Client({ connectionString: superuserUrl() });
  await client.connect();
  await client.query("DROP SCHEMA public CASCADE; CREATE SCHEMA public;");
  await client.end();
  await migrate();
  if (process.argv.includes("--seed")) {
    const { seed } = await import("./seed");
    await seed();
  }
  console.log("database reset");
}
main().catch((e) => { console.error(e); process.exit(1); });
