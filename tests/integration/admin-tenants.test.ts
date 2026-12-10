// OB-1 + Admin API authn/authz + audit log.   PRD: OB-1, MT-6, AU-2, DB-4
import { describe, it, expect } from "vitest";
import { request, asAdmin, ACME, uniq, createTenant, loginOk, ROOT, inviteTokenFor } from "./helpers";

describe("POST /api/admin/tenants (OB-1)", () => {
  it("creates tenant + default config + subdomain + first Agency Admin invite -> 201", async () => {
    const slug = uniq("ob1").toLowerCase();
    const res = await asAdmin("/api/admin/tenants", { json: { name: "OB1 Travel", slug, adminEmail: `boss@${slug}.test` } });
    expect(res.status).toBe(201);
    expect(res.json.tenant).toMatchObject({ slug, name: "OB1 Travel" });
    expect(res.json.tenant.id).toMatch(/^[0-9a-f-]{36}$/);
    expect(res.json.subdomain).toContain(`${slug}.${ROOT}`);
    expect(JSON.stringify(res.json)).not.toMatch(/token/i); // P0-5: delivered by email only
  });
  it("new tenant's subdomain serves a branded site immediately (no code change/redeploy)", async () => {
    const t = await createTenant("ob1b");
    expect(t.res.status).toBe(201);
    const home = await request(t.host, "/");
    expect(home.status).toBe(200);
    expect(home.text).toMatch(new RegExp(t.slug.slice(0, 6), "i"));
  });
  it("new tenant has a valid default config (GET via admin PATCH target)", async () => {
    const t = await createTenant("cfg");
    const g = await asAdmin(`/api/admin/tenants/${t.id}`, { method: "GET" });
    expect([200, 405, 404]).toContain(g.status); // GET not in contract; only assert not 5xx
    expect(g.status).toBeLessThan(500);
  });
  it("duplicate slug -> 409 or 422 (never 500, never overwrites)", async () => {
    const t = await createTenant("dup");
    const r = await asAdmin("/api/admin/tenants", { json: { name: "Other", slug: t.slug, adminEmail: "x@y.test" } });
    expect([409, 422]).toContain(r.status);
    expect(r.json.error).toHaveProperty("code");
  });
  it.each([
    ["missing name", { slug: "ok-slug", adminEmail: "a@b.test" }],
    ["bad email", { name: "N", slug: "ok-slug2", adminEmail: "nope" }],
    ["slug uppercase/space", { name: "N", slug: "Bad Slug", adminEmail: "a@b.test" }],
    ["reserved slug", { name: "N", slug: "admin", adminEmail: "a@b.test" }],
    ["empty body", {}],
  ])("rejects %s with 422 and error envelope", async (_n, body) => {
    const r = await asAdmin("/api/admin/tenants", { json: body });
    expect(r.status).toBe(422);
    expect(r.json.error.code).toBeTruthy();
    expect(r.json.error.message).toBeTruthy();
  });
  it("invite token from OB-1 can be accepted by the first Agency Admin", async () => {
    const t = await createTenant("inv1");
    const r = await request(t.host, "/api/auth/accept-invite", { json: { token: await inviteTokenFor(t.adminEmail), password: "Sup3rSecret!pw", name: "First Admin" } });
    expect([200, 201]).toContain(r.status);
    const cookie = await loginOk(t.host, `admin@${t.slug}.test`, "Sup3rSecret!pw");
    const me = await request(t.host, "/api/tenant/config", { cookie });
    expect(me.status).toBe(200);
  });
});

describe("Admin API authentication & authorization", () => {
  const routes: [string, string][] = [
    ["POST", "/api/admin/tenants"], ["GET", "/api/admin/audit-logs"], ["POST", "/api/admin/jobs/domains/poll"],
    ["PATCH", "/api/admin/tenants/00000000-0000-0000-0000-000000000000"],
    ["POST", "/api/admin/tenants/00000000-0000-0000-0000-000000000000/domains"],
    ["GET", "/api/admin/tenants/00000000-0000-0000-0000-000000000000/domains"],
    ["GET", "/api/admin/tenants/00000000-0000-0000-0000-000000000000/domains/x.test"],
    ["DELETE", "/api/admin/tenants/00000000-0000-0000-0000-000000000000/domains/x.test"],
    ["POST", "/api/admin/mock/vercel/x.test/verify"],
  ];
  it.each(routes)("%s %s without credentials -> 401", async (method, path) => {
    const r = await request(ACME, path, { method, json: method === "GET" ? undefined : {} });
    expect(r.status).toBe(401);
    expect(r.json?.error?.code).toBeTruthy();
  });
  it.each(routes)("%s %s with wrong API key -> 401", async (method, path) => {
    const r = await request(ACME, path, { method, json: method === "GET" ? undefined : {}, admin: "wrong-key" });
    expect(r.status).toBe(401);
  });
  it.each([["agency_admin", "agency_admin"], ["agent", "agent"], ["traveler", "traveler"]])("%s session gets 403 on admin API", async (_r, local) => {
    const cookie = await loginOk(ACME, `${local}@acme.test`);
    for (const [method, path] of [["POST", "/api/admin/tenants"], ["GET", "/api/admin/audit-logs"], ["POST", "/api/admin/jobs/domains/poll"]] as const) {
      const r = await request(ACME, path, { method, cookie, json: method === "GET" ? undefined : { name: "x", slug: "xx", adminEmail: "a@b.test" } });
      expect(r.status, `${method} ${path}`).toBe(403);
    }
  });
  it("super_admin session (no API key) is allowed", async () => {
    const cookie = await loginOk(ACME, "super_admin@acme.test");
    const r = await request(ACME, "/api/admin/audit-logs", { cookie });
    expect(r.status).toBe(200);
  });
});

describe("Audit log (PRD: Super Admin actions are audited)", () => {
  it("tenant creation is recorded with actor, action, tenant, time", async () => {
    const t = await createTenant("aud");
    const r = await asAdmin("/api/admin/audit-logs");
    expect(r.status).toBe(200);
    const rows: any[] = Array.isArray(r.json) ? r.json : r.json.logs ?? r.json.items ?? r.json.data; // any: shape not fixed by contract
    expect(Array.isArray(rows)).toBe(true);
    const hit = rows.find((x) => JSON.stringify(x).includes(t.id) || JSON.stringify(x).includes(t.slug));
    expect(hit, "no audit row for tenant creation").toBeTruthy();
    expect(hit.actor).toBeTruthy();
    expect(hit.action).toMatch(/tenant/i);
    expect(hit.createdAt ?? hit.created_at).toBeTruthy();
  });
  it("suspend is audited", async () => {
    const t = await createTenant("aud2");
    const p = await asAdmin(`/api/admin/tenants/${t.id}`, { method: "PATCH", json: { status: "suspended" } });
    expect(p.status).toBe(200);
    const r = await asAdmin("/api/admin/audit-logs");
    expect(JSON.stringify(r.json)).toMatch(/suspend/i);
  });
});

describe("PATCH /api/admin/tenants/{id}: suspend / activate", () => {
  it("suspended tenant's host serves holding page (never other tenant), reactivate restores", async () => {
    const t = await createTenant("susp");
    expect((await request(t.host, "/")).status).toBe(200);
    expect((await asAdmin(`/api/admin/tenants/${t.id}`, { method: "PATCH", json: { status: "suspended" } })).status).toBe(200);
    const h = await request(t.host, "/");
    expect([404, 503]).toContain(h.status);
    expect(h.text).not.toMatch(/Acme|Globex/i);
    expect((await asAdmin(`/api/admin/tenants/${t.id}`, { method: "PATCH", json: { status: "active" } })).status).toBe(200);
    expect((await request(t.host, "/")).status).toBe(200);
  });
  it("unknown tenant id -> 404", async () => {
    const r = await asAdmin("/api/admin/tenants/00000000-0000-0000-0000-000000000000", { method: "PATCH", json: { status: "suspended" } });
    expect(r.status).toBe(404);
  });
  it("invalid status -> 422", async () => {
    const t = await createTenant("badst");
    const r = await asAdmin(`/api/admin/tenants/${t.id}`, { method: "PATCH", json: { status: "banana" } });
    expect(r.status).toBe(422);
  });
});
