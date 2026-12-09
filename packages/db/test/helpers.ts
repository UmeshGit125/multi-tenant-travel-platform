// Test helpers for the RLS suite. Uses raw `pg` on purpose (packages/db is allowed to).
import pg from "pg";
import { randomUUID } from "node:crypto";

export const APP_URL = process.env.DATABASE_URL ?? "postgresql://app_user:app_pass@localhost:5433/wl";
// Fixtures are created through a role that bypasses RLS (superuser in local/CI).
export const SETUP_URL = process.env.RLS_SETUP_URL ?? "postgresql://postgres:postgres@localhost:5433/wl";

export const appPool = new pg.Pool({ connectionString: APP_URL, max: 4 });
export const setupPool = new pg.Pool({ connectionString: SETUP_URL, max: 2 });

export interface Fixture { id: string; slug: string; userId: string; userEmail: string; bookingId: string; markupId: string; domain: string }

/** Run fn as app_user inside a txn with app.tenant_id set (or unset when tenantId === null). */
export async function asTenant<T>(tenantId: string | null, fn: (q: pg.PoolClient) => Promise<T>): Promise<T> {
  const c = await appPool.connect();
  try {
    await c.query("BEGIN");
    if (tenantId !== null) await c.query("SELECT set_config('app.tenant_id', $1, true)", [tenantId]);
    const r = await fn(c);
    await c.query("COMMIT");
    return r;
  } catch (e) {
    await c.query("ROLLBACK").catch(() => {});
    throw e;
  } finally { c.release(); }
}

/** Create a fully-populated tenant using the RLS-bypassing setup role. */
export async function createFixtureTenant(label: string): Promise<Fixture> {
  const id = randomUUID(); const userId = randomUUID(); const bookingId = randomUUID(); const markupId = randomUUID();
  const slug = `rlstest-${label}-${id.slice(0, 8)}`;
  const userEmail = `u@${slug}.test`; const domain = `${slug}.platform.localtest.me`;
  const c = await setupPool.connect();
  try {
    await c.query("BEGIN");
    await c.query("INSERT INTO tenants (id, slug, name, status, updated_at) VALUES ($1,$2,$3,'active', now())", [id, slug, `T ${label}`]);
    await c.query("INSERT INTO tenant_domains (id, tenant_id, domain, is_subdomain, status, updated_at) VALUES ($1,$2,$3,true,'active', now())", [randomUUID(), id, domain]);
    await c.query("INSERT INTO tenant_config (tenant_id, version, config, updated_at) VALUES ($1,1,'{}'::jsonb, now())", [id]);
    await c.query("INSERT INTO users (id, tenant_id, email, name) VALUES ($1,$2,$3,'U')", [userId, id, userEmail]);
    await c.query("INSERT INTO memberships (id, tenant_id, user_id, role) VALUES ($1,$2,$3,'traveler')", [randomUUID(), id, userId]);
    await c.query("INSERT INTO markup_rules (id, tenant_id, module, type, value) VALUES ($1,$2,'flights','percentage',5)", [markupId, id]);
    await c.query("INSERT INTO bookings (id, tenant_id, user_id, module, status, total_amount) VALUES ($1,$2,$3,'flights','confirmed',100)", [bookingId, id, userId]);
    await c.query("COMMIT");
  } catch (e) { await c.query("ROLLBACK"); throw e; } finally { c.release(); }
  return { id, slug, userId, userEmail, bookingId, markupId, domain };
}

export async function dropFixtureTenants() {
  // tenants cascade to every child table
  await setupPool.query("DELETE FROM audit_log WHERE actor LIKE 'rlstest-%' OR tenant_id IN (SELECT id FROM tenants WHERE slug LIKE 'rlstest-%')");
  await setupPool.query("DELETE FROM tenants WHERE slug LIKE 'rlstest-%'");
}

export async function closePools() { await appPool.end(); await setupPool.end(); }
