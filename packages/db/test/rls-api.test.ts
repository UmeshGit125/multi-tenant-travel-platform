// Exercises the real @wl/db API (withTenant / withAdmin) rather than raw SQL.
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { randomUUID } from "node:crypto";
import { withTenant, withAdmin, adminRead, disconnectAll } from "../src/index";
import { createFixtureTenant, dropFixtureTenants, closePools, setupPool, type Fixture } from "./helpers";

let A: Fixture, B: Fixture;
beforeAll(async () => { await dropFixtureTenants(); A = await createFixtureTenant("a"); B = await createFixtureTenant("b"); });
afterAll(async () => { await dropFixtureTenants(); await disconnectAll(); await closePools(); });

describe("withTenant", () => {
  it("a query WITHOUT a tenant filter returns only the current tenant's rows", async () => {
    const rows = await withTenant(A.id, (tx) => tx.booking.findMany());
    expect(rows.length).toBeGreaterThan(0);
    expect(rows.every((r) => r.tenantId === A.id)).toBe(true);
    const users = await withTenant(A.id, (tx) => tx.user.findMany());
    expect(users.every((u) => u.tenantId === A.id)).toBe(true);
    const rules = await withTenant(A.id, (tx) => tx.markupRule.findMany());
    expect(rules.every((u) => u.tenantId === A.id)).toBe(true);
  });
  it("explicit filter on B's tenant_id still returns nothing", async () => {
    expect(await withTenant(A.id, (tx) => tx.booking.findMany({ where: { tenantId: B.id } }))).toHaveLength(0);
    expect(await withTenant(A.id, (tx) => tx.booking.findUnique({ where: { id: B.bookingId } }))).toBeNull();
  });
  it("updateMany/deleteMany on B's rows affect 0", async () => {
    expect((await withTenant(A.id, (tx) => tx.booking.updateMany({ where: { id: B.bookingId }, data: { status: "x" } }))).count).toBe(0);
    expect((await withTenant(A.id, (tx) => tx.booking.deleteMany({ where: { id: B.bookingId } }))).count).toBe(0);
    expect((await withTenant(A.id, (tx) => tx.user.deleteMany({ where: { id: B.userId } }))).count).toBe(0);
  });
  it("create with B's tenantId is rejected", async () => {
    await expect(withTenant(A.id, (tx) => tx.booking.create({ data: { tenantId: B.id, module: "flights" } }))).rejects.toThrow();
  });
  it("rejects non-uuid tenant ids (no SQL injection through set_config)", async () => {
    await expect(withTenant("x' OR 1=1 --", (tx) => tx.booking.findMany())).rejects.toThrow();
  });
  it("tenant context does not persist after the transaction", async () => {
    await withTenant(A.id, (tx) => tx.booking.findMany());
    const r = await setupPool.query("SELECT 1"); // setup pool untouched
    expect(r.rowCount).toBe(1);
    await expect(withTenant(B.id, (tx) => tx.booking.findMany())).resolves.toSatisfy((rows: { tenantId: string }[]) => rows.every((x) => x.tenantId === B.id));
  });
});

describe("withAdmin (audited super-admin path, DB-4)", () => {
  it("can read across tenants", async () => {
    const t = await withAdmin({ id: "rlstest-actor" }, "test.read", (tx) => tx.tenant.findMany({ where: { id: { in: [A.id, B.id] } } }));
    expect(t).toHaveLength(2);
  });
  it("writes an audit_log row with actor, action, tenant, time", async () => {
    const actor = `rlstest-${randomUUID()}`;
    const before = Date.now() - 60_000; // created_at is naive UTC; compared via epoch
    await withAdmin({ id: actor, role: "super_admin", tenantId: A.id }, "tenant.suspend", async (tx) => tx.tenant.findUnique({ where: { id: A.id } }), { target: A.id });
    const rows = await setupPool.query("SELECT *, extract(epoch from created_at)*1000 AS ms FROM audit_log WHERE actor=$1", [actor]);
    expect(rows.rowCount).toBe(1);
    expect(rows.rows[0]).toMatchObject({ action: "tenant.suspend", tenant_id: A.id, actor_role: "super_admin", target: A.id });
    expect(Number(rows.rows[0].ms)).toBeGreaterThan(before);
  });
  it("audit row is rolled back with the action when the action fails (atomic)", async () => {
    const actor = `rlstest-${randomUUID()}`;
    await expect(withAdmin({ id: actor }, "boom", async () => { throw new Error("fail"); })).rejects.toThrow("fail");
    expect((await setupPool.query("SELECT 1 FROM audit_log WHERE actor=$1", [actor])).rowCount).toBe(0);
  });
  it("audit_log rows of tenant A are invisible to tenant B's app session", async () => {
    const actor = `rlstest-${randomUUID()}`;
    await withAdmin({ id: actor, tenantId: A.id }, "x.y", async () => 1);
    const seenByB = await withTenant(B.id, (tx) => tx.auditLog.findMany({ where: { actor } }));
    expect(seenByB).toHaveLength(0);
  });
  it("app role cannot rewrite or delete audit rows", async () => {
    await expect(withTenant(A.id, (tx) => tx.auditLog.deleteMany({}))).rejects.toThrow(/permission denied/i);
    await expect(withTenant(A.id, (tx) => tx.auditLog.updateMany({ data: { action: "tampered" } }))).rejects.toThrow(/permission denied/i);
  });
  it("adminRead exists for actor-less infra reads", async () => {
    expect((await adminRead((tx) => tx.tenant.count())).valueOf()).toBeGreaterThanOrEqual(2);
  });
});
