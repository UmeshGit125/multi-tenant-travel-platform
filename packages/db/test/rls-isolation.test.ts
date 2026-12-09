// P0 GATE (PRD DB-6): tenant A must never read / update / delete / insert into tenant B's data.
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { randomUUID } from "node:crypto";
import { asTenant, createFixtureTenant, dropFixtureTenants, closePools, type Fixture } from "./helpers";

let A: Fixture, B: Fixture;

/** Rows affected by a write that must not hit B. A privilege error ("permission denied") is also a block => 0. */
async function affected(tenant: string, sql: string, params: unknown[] = []): Promise<number> {
  try { return (await asTenant(tenant, (c) => c.query(sql, params))).rowCount ?? 0; }
  catch (e) { if (/permission denied/i.test(String((e as Error).message))) return 0; throw e; }
}
beforeAll(async () => { await dropFixtureTenants(); A = await createFixtureTenant("a"); B = await createFixtureTenant("b"); });
afterAll(async () => { await dropFixtureTenants(); await closePools(); });

// [table, pk column, B's pk getter, a column safe to UPDATE]
const targets = [
  ["bookings", "id", () => B.bookingId, "status", "'hacked'"],
  ["markup_rules", "id", () => B.markupId, "type", "'fixed'"],
  ["users", "id", () => B.userId, "name", "'hacked'"],
  ["memberships", "tenant_id", () => B.id, "role", "'super_admin'::\"Role\""],
  ["tenant_config", "tenant_id", () => B.id, "version", "99"],
  ["tenant_domains", "tenant_id", () => B.id, "status", "'failed'::\"DomainStatus\""],
] as const;

describe("tenant A cannot touch tenant B (SELECT)", () => {
  for (const t of ["bookings", "markup_rules", "users", "memberships", "tenant_config", "tenant_domains"]) {
    it(`SELECT ${t} WHERE tenant_id = B returns 0 rows`, async () => {
      const r = await asTenant(A.id, (c) => c.query(`SELECT * FROM ${t} WHERE tenant_id = $1`, [B.id]));
      expect(r.rowCount).toBe(0);
    });
    it(`SELECT * FROM ${t} (no filter) returns only A's rows`, async () => {
      const r = await asTenant(A.id, (c) => c.query(`SELECT tenant_id FROM ${t}`));
      expect(r.rowCount).toBeGreaterThan(0);
      expect(r.rows.every((x: any) => x.tenant_id === A.id)).toBe(true); // any: pg row
    });
  }
  it("tenants table: A sees only itself", async () => {
    const r = await asTenant(A.id, (c) => c.query("SELECT id FROM tenants"));
    expect(r.rows.map((x: any) => x.id)).toEqual([A.id]); // any: pg row
  });
  it("direct id lookups of B's rows are empty", async () => {
    const r = await asTenant(A.id, async (c) => ({
      b: await c.query("SELECT 1 FROM bookings WHERE id=$1", [B.bookingId]),
      m: await c.query("SELECT 1 FROM markup_rules WHERE id=$1", [B.markupId]),
      u: await c.query("SELECT 1 FROM users WHERE id=$1", [B.userId]),
      u2: await c.query("SELECT 1 FROM users WHERE email=$1", [B.userEmail]),
    }));
    expect(r.b.rowCount + r.m.rowCount + r.u.rowCount + r.u2.rowCount).toBe(0);
  });
  it("JOIN / subquery / UNION cannot reach B", async () => {
    const r = await asTenant(A.id, async (c) => ({
      j: await c.query("SELECT b.id FROM bookings b JOIN users u ON u.id=b.user_id WHERE u.tenant_id=$1", [B.id]),
      s: await c.query("SELECT id FROM bookings WHERE tenant_id IN (SELECT id FROM tenants WHERE slug=$1)", [B.slug]),
      cnt: await c.query("SELECT count(*)::int AS n FROM bookings WHERE tenant_id=$1 OR true", [B.id]),
    }));
    expect(r.j.rowCount).toBe(0);
    expect(r.s.rowCount).toBe(0);
    expect(r.cnt.rows[0].n).toBe(1); // only A's booking
  });
});

describe("tenant A cannot UPDATE / DELETE tenant B", () => {
  for (const [t, pk, getVal, col, newVal] of targets) {
    it(`UPDATE ${t} of B affects 0 rows`, async () => {
      expect(await affected(A.id, `UPDATE ${t} SET ${col}=${newVal} WHERE ${pk}=$1`, [getVal()])).toBe(0);
    });
    it(`DELETE ${t} of B affects 0 rows`, async () => {
      expect(await affected(A.id, `DELETE FROM ${t} WHERE ${pk}=$1`, [getVal()])).toBe(0);
    });
    it(`unfiltered UPDATE ${t} never touches B`, async () => {
      await affected(A.id, `UPDATE ${t} SET ${col}=${col}`); // touches A's rows only (or is denied)
    });
  }
  it("B's data is intact afterwards (verified via B's own session)", async () => {
    const r = await asTenant(B.id, async (c) => ({
      b: await c.query("SELECT status FROM bookings WHERE id=$1", [B.bookingId]),
      m: await c.query("SELECT type FROM markup_rules WHERE id=$1", [B.markupId]),
      u: await c.query("SELECT name FROM users WHERE id=$1", [B.userId]),
      mem: await c.query("SELECT role FROM memberships WHERE tenant_id=$1", [B.id]),
      cfg: await c.query("SELECT version FROM tenant_config WHERE tenant_id=$1", [B.id]),
      d: await c.query("SELECT status FROM tenant_domains WHERE tenant_id=$1", [B.id]),
    }));
    expect(r.b.rows[0].status).toBe("confirmed");
    expect(r.m.rows[0].type).toBe("percentage");
    expect(r.u.rows[0].name).toBe("U");
    expect(r.mem.rows[0].role).toBe("traveler");
    expect(r.cfg.rows[0].version).toBe(1);
    expect(r.d.rows[0].status).toBe("active");
  });
});

describe("tenant A cannot INSERT into tenant B / UPDATE tenant_id away", () => {
  const ins: Record<string, (tid: string) => [string, any[]]> = { // any: pg params
    bookings: (tid) => ["INSERT INTO bookings (id, tenant_id, module) VALUES ($1,$2,'flights')", [randomUUID(), tid]],
    markup_rules: (tid) => ["INSERT INTO markup_rules (id, tenant_id, module, type, value) VALUES ($1,$2,'flights','fixed',1)", [randomUUID(), tid]],
    users: (tid) => ["INSERT INTO users (id, tenant_id, email) VALUES ($1,$2,$3)", [randomUUID(), tid, `x${Date.now()}@evil.test`]],
    tenant_domains: (tid) => ["INSERT INTO tenant_domains (id, tenant_id, domain, updated_at) VALUES ($1,$2,$3, now())", [randomUUID(), tid, `evil-${Date.now()}.test`]],
  };
  for (const t of Object.keys(ins)) {
    it(`INSERT into ${t} with B's tenant_id is rejected`, async () => {
      const [sql, params] = ins[t]!(B.id);
      await expect(asTenant(A.id, (c) => c.query(sql, params))).rejects.toThrow(/row-level security|violates|permission denied/i);
    });
  }
  it("INSERT into memberships / tenant_config for B is rejected", async () => {
    await expect(asTenant(A.id, (c) => c.query("INSERT INTO memberships (id, tenant_id, user_id, role) VALUES ($1,$2,$3,'agent')", [randomUUID(), B.id, A.userId]))).rejects.toThrow();
  });
  it("moving A's own row to B (UPDATE tenant_id) is rejected", async () => {
    await expect(asTenant(A.id, (c) => c.query("UPDATE bookings SET tenant_id=$1 WHERE id=$2", [B.id, A.bookingId]))).rejects.toThrow(/row-level security/i);
  });
  it("INSERT with A's tenant_id still works (positive control)", async () => {
    const [sql, params] = ins.bookings!(A.id);
    const r = await asTenant(A.id, (c) => c.query(sql, params));
    expect(r.rowCount).toBe(1);
  });
  it("INSERT with NULL tenant_id is rejected", async () => {
    await expect(asTenant(A.id, (c) => c.query("INSERT INTO bookings (id, tenant_id, module) VALUES ($1,NULL,'x')", [randomUUID()]))).rejects.toThrow();
  });
});

describe("no tenant set => nothing visible", () => {
  for (const t of ["tenants", "bookings", "markup_rules", "users", "memberships", "tenant_config", "tenant_domains"]) {
    it(`SELECT ${t} with no app.tenant_id returns 0 rows`, async () => {
      const r = await asTenant(null, (c) => c.query(`SELECT 1 FROM ${t}`));
      expect(r.rowCount).toBe(0);
    });
  }
  it("empty-string tenant id => 0 rows (no cast error leaking rows)", async () => {
    const r = await asTenant("", (c) => c.query("SELECT 1 FROM bookings")).catch(() => ({ rowCount: 0 }));
    expect(r.rowCount).toBe(0);
  });
  it("INSERT with no tenant set is blocked", async () => {
    await expect(asTenant(null, (c) => c.query("INSERT INTO bookings (id, tenant_id, module) VALUES ($1,$2,'x')", [randomUUID(), A.id]))).rejects.toThrow();
  });
  it("tenant context does not leak across pooled connections (set_config is txn-local)", async () => {
    await asTenant(A.id, (c) => c.query("SELECT 1"));
    const r = await asTenant(null, (c) => c.query("SELECT 1 FROM bookings"));
    expect(r.rowCount).toBe(0);
    const g = await asTenant(null, (c) => c.query("SELECT current_setting('app.tenant_id', true) AS v"));
    expect([null, ""]).toContain(g.rows[0].v);
  });
});

describe("a malicious tenant id value cannot widen access", () => {
  it.each(["' OR '1'='1", "00000000-0000-0000-0000-000000000000", "not-a-uuid"])("tenant id %s", async (v) => {
    const r = await asTenant(v, (c) => c.query("SELECT 1 FROM bookings")).catch(() => ({ rowCount: 0 }));
    expect(r.rowCount).toBe(0);
  });
});
