// Introspects pg catalogs so that any NEW table without tenant_id + RLS makes this suite FAIL (PRD DB-2/DB-3/AI-3).
import { describe, it, expect, afterAll } from "vitest";
import { appPool, setupPool, closePools } from "./helpers";

// Tables that legitimately have no tenant_id column. Must be justified; additions need review.
const NON_TENANT_TABLES = new Set<string>(["_prisma_migrations"]);
// `tenants` is keyed by id (it IS the tenant). audit_log.tenant_id is nullable because platform-level
// super-admin actions have no tenant; it still needs RLS.
const TENANT_ID_COLUMN_EXEMPT = new Set<string>(["tenants"]);
const TENANT_ID_NULLABLE_OK = new Set<string>(["audit_log"]);

afterAll(closePools);

async function tables() {
  const r = await setupPool.query(`
    SELECT c.relname AS name, c.relrowsecurity AS rls, c.relforcerowsecurity AS forced,
           (SELECT count(*)::int FROM pg_policy p WHERE p.polrelid = c.oid) AS policies
    FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'public' AND c.relkind IN ('r','p')`);
  return r.rows.filter((x: any) => !NON_TENANT_TABLES.has(x.name)); // any: pg row
}

describe("database roles (DB-3)", () => {
  it("app_user has neither BYPASSRLS nor SUPERUSER", async () => {
    const r = await appPool.query("SELECT rolsuper, rolbypassrls, rolcreaterole, rolcreatedb FROM pg_roles WHERE rolname = current_user");
    expect(r.rows[0]).toMatchObject({ rolsuper: false, rolbypassrls: false });
    const who = await appPool.query("SELECT current_user AS u");
    expect(who.rows[0].u).toBe("app_user");
  });
  it("app_user does not own tenant tables (owners bypass RLS unless FORCE)", async () => {
    const r = await setupPool.query(`SELECT c.relname FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace
      JOIN pg_roles o ON o.oid=c.relowner WHERE n.nspname='public' AND c.relkind='r' AND o.rolname='app_user'`);
    expect(r.rows.map((x: any) => x.relname)).toEqual([]); // any: pg row
  });
  it("app_user is not a member of a superuser/bypassrls role", async () => {
    const r = await setupPool.query(`SELECT b.rolname FROM pg_auth_members m JOIN pg_roles a ON a.oid=m.member JOIN pg_roles b ON b.oid=m.roleid
      WHERE a.rolname='app_user' AND (b.rolsuper OR b.rolbypassrls)`);
    expect(r.rowCount).toBe(0);
  });
});

describe("every public table is tenant-owned and protected", () => {
  it("there is at least the 8 core tables", async () => {
    const names = (await tables()).map((t: any) => t.name); // any: pg row
    for (const n of ["tenants", "tenant_domains", "tenant_config", "users", "memberships", "markup_rules", "bookings", "audit_log"]) expect(names).toContain(n);
  });
  it("RLS is ENABLED on every table", async () => {
    const bad = (await tables()).filter((t: any) => !t.rls).map((t: any) => t.name); // any: pg row
    expect(bad, `tables without ENABLE ROW LEVEL SECURITY: ${bad}`).toEqual([]);
  });
  it("RLS is FORCED on every table", async () => {
    const bad = (await tables()).filter((t: any) => !t.forced).map((t: any) => t.name); // any: pg row
    expect(bad, `tables without FORCE ROW LEVEL SECURITY: ${bad}`).toEqual([]);
  });
  it("every table has at least one policy", async () => {
    const bad = (await tables()).filter((t: any) => t.policies < 1).map((t: any) => t.name); // any: pg row
    expect(bad, `tables without a policy: ${bad}`).toEqual([]);
  });
  it("every table has tenant_id NOT NULL (except justified exemptions)", async () => {
    const names = (await tables()).map((t: any) => t.name as string); // any: pg row
    const cols = await setupPool.query(`SELECT table_name, is_nullable FROM information_schema.columns WHERE table_schema='public' AND column_name='tenant_id'`);
    const byTable = new Map(cols.rows.map((r: any) => [r.table_name, r.is_nullable])); // any: pg row
    const missing = names.filter((n) => !TENANT_ID_COLUMN_EXEMPT.has(n) && !byTable.has(n));
    expect(missing, `tables lacking tenant_id: ${missing}`).toEqual([]);
    const nullable = names.filter((n) => byTable.get(n) === "YES" && !TENANT_ID_NULLABLE_OK.has(n));
    expect(nullable, `tenant_id must be NOT NULL: ${nullable}`).toEqual([]);
  });
  it("every policy references app.tenant_id", async () => {
    const r = await setupPool.query(`SELECT c.relname, pg_get_expr(p.polqual, p.polrelid) AS q, pg_get_expr(p.polwithcheck, p.polrelid) AS w, p.polroles::regrole[]::text AS roles
      FROM pg_policy p JOIN pg_class c ON c.oid=p.polrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='public'`);
    const byTable = new Map<string, string>();
    for (const row of r.rows) byTable.set(row.relname, (byTable.get(row.relname) ?? "") + " " + (row.q ?? "") + " " + (row.w ?? ""));
    const bad = (await tables()).map((t: any) => t.name as string).filter((n) => !/app\.tenant_id/.test(byTable.get(n) ?? "")); // any: pg row
    expect(bad, `policies not keyed on app.tenant_id: ${bad}`).toEqual([]);
  });
  it("no policy is a blanket `true` / PUBLIC permissive allow-all", async () => {
    const r = await setupPool.query(`SELECT c.relname, pg_get_expr(p.polqual, p.polrelid) AS q FROM pg_policy p JOIN pg_class c ON c.oid=p.polrelid
      WHERE p.polpermissive AND (pg_get_expr(p.polqual, p.polrelid) IS NULL OR pg_get_expr(p.polqual, p.polrelid) = 'true')`);
    expect(r.rows).toEqual([]);
  });
  it("tenant tables have an index with tenant_id as the leading column (DB-7)", async () => {
    const r = await setupPool.query(`SELECT t.relname AS tbl, a.attname AS lead
      FROM pg_index i JOIN pg_class t ON t.oid=i.indrelid JOIN pg_namespace n ON n.oid=t.relnamespace
      JOIN pg_attribute a ON a.attrelid=t.oid AND a.attnum=i.indkey[0] WHERE n.nspname='public'`);
    const leading = new Set(r.rows.filter((x: any) => x.lead === "tenant_id" || (x.tbl === "tenants" && x.lead === "id")).map((x: any) => x.tbl)); // any: pg row
    const missing = (await tables()).map((t: any) => t.name as string).filter((n) => !leading.has(n)); // any: pg row
    expect(missing, `no tenant_id-leading index on: ${missing}`).toEqual([]);
  });
});
