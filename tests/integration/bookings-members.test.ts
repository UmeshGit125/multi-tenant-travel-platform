// B-006 routes: GET /api/tenant/bookings (agent/agency_admin: all; traveler: own only), GET /api/tenant/members.
import { describe, it, expect, beforeAll } from "vitest";
import { request, loginOk, ACME, GLOBEX } from "./helpers";
import pg from "pg";

let admin: string, agent: string, trav: string, trav2: string, globexAdmin: string, globexTrav: string;
const setup = new pg.Pool({ connectionString: process.env.RLS_SETUP_URL ?? "postgresql://postgres:postgres@localhost:5433/wl", max: 1 });
const get = (p: string, cookie?: string, host = ACME) => request(host, p, { cookie });
const ids = (r: { json: any }) => (r.json.bookings as any[]).map((b) => b.id); // any: shape

beforeAll(async () => {
  [admin, agent, trav, globexAdmin, globexTrav] = await Promise.all([
    loginOk(ACME, "agency_admin@acme.test"), loginOk(ACME, "agent@acme.test"), loginOk(ACME, "traveler@acme.test"),
    loginOk(GLOBEX, "agency_admin@globex.test"), loginOk(GLOBEX, "traveler@globex.test"),
  ]);
  trav2 = trav;
});

describe("GET /api/tenant/bookings", () => {
  it("401 without session", async () => expect((await get("/api/tenant/bookings")).status).toBe(401));
  it("agency_admin and agent see ALL of the tenant's bookings (3 seeded)", async () => {
    for (const c of [admin, agent]) {
      const r = await get("/api/tenant/bookings", c);
      expect(r.status).toBe(200);
      expect(r.json.bookings.length).toBeGreaterThanOrEqual(3);
      for (const b of r.json.bookings) expect(b).toMatchObject({ id: expect.any(String), status: expect.any(String), currency: expect.any(String) });
    }
  });
  it("traveler sees only their own bookings, a strict subset of the agent's view", async () => {
    const all = ids(await get("/api/tenant/bookings", agent)); const mine = await get("/api/tenant/bookings", trav2);
    expect(mine.status).toBe(200);
    expect(mine.json.bookings.length).toBeGreaterThan(0);
    expect(mine.json.bookings.length).toBeLessThan(all.length);
    const me = (await request(ACME, "/api/auth/session", { cookie: trav2 })).json.user.id;
    for (const b of mine.json.bookings) expect(b.userId).toBe(me);
  });
  it("no cross-tenant leakage: ids from tenant A never appear for tenant B and vice versa", async () => {
    const a = ids(await get("/api/tenant/bookings", admin)); const g = ids(await get("/api/tenant/bookings", globexAdmin, GLOBEX));
    expect(g.length).toBeGreaterThan(0);
    expect(a.filter((x) => g.includes(x))).toEqual([]);
    const gt = ids(await get("/api/tenant/bookings", globexTrav, GLOBEX));
    expect(gt.filter((x) => a.includes(x))).toEqual([]);
    const db = await setup.query("SELECT id, tenant_id FROM bookings WHERE id = ANY($1)", [[...a, ...g]]);
    const tenantsA = new Set(db.rows.filter((r) => a.includes(r.id)).map((r) => r.tenant_id));
    expect(tenantsA.size).toBe(1);
  });
  it("another tenant's cookie on this host is rejected", async () => {
    expect([401, 403]).toContain((await get("/api/tenant/bookings", globexAdmin)).status);
    expect([401, 403]).toContain((await get("/api/tenant/bookings", admin, GLOBEX)).status);
  });
  it("tenantId / userId query params cannot widen a traveler's view", async () => {
    const g = ids(await get("/api/tenant/bookings", globexAdmin, GLOBEX));
    const r = await get(`/api/tenant/bookings?tenantId=x&userId=y`, trav);
    expect(ids(r).filter((x) => g.includes(x))).toEqual([]);
    const mine = ids(await get("/api/tenant/bookings", trav));
    expect(ids(r)).toEqual(mine);
  });
  it("unknown host never returns bookings", async () => {
    const r = await get("/api/tenant/bookings", admin, "nope.example.test");
    expect(r.json?.bookings).toBeUndefined();
  });
});

describe("GET /api/tenant/members", () => {
  it("401 anonymous; 403 for agent and traveler", async () => {
    expect((await get("/api/tenant/members")).status).toBe(401);
    expect((await get("/api/tenant/members", agent)).status).toBe(403);
    expect((await get("/api/tenant/members", trav)).status).toBe(403);
  });
  it("agency_admin lists own tenant's four seeded members with roles, never another tenant's", async () => {
    const r = await get("/api/tenant/members", admin);
    expect(r.status).toBe(200);
    const emails: string[] = r.json.members.map((m: any) => m.email); // any: shape
    for (const role of ["super_admin", "agency_admin", "agent", "traveler"]) expect(emails).toContain(`${role}@acme.test`);
    expect(emails.some((e) => e.endsWith("@globex.test"))).toBe(false);
    expect(r.json.agents.every((m: any) => m.role === "agent")).toBe(true); // any: shape
    expect(JSON.stringify(r.json)).not.toMatch(/password|hash/i);
  });
  it("globex admin sees only globex members; acme admin's cookie rejected on globex", async () => {
    const r = await get("/api/tenant/members", globexAdmin, GLOBEX);
    const em: string[] = r.json.members.map((m: any) => m.email); // any: shape
    expect(em).toContain("agency_admin@globex.test");
    expect(em.some((e) => e.endsWith("@acme.test"))).toBe(false);
    expect([401, 403]).toContain((await get("/api/tenant/members", admin, GLOBEX)).status);
  });
});
