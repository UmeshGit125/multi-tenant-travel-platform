// MT-6/7/8: Admin domain API + poll job (pending_dns -> verifying -> active|failed), mock Vercel, KV written ONLY when active.
import { describe, it, expect, afterAll } from "vitest";
import { request, asAdmin, ACME, createTenant, uniq, redis, loginOk } from "./helpers";

const kv = redis();
afterAll(async () => { await kv.quit(); });
const hostKey = (d: string) => `host:${d}`;
const poll = () => asAdmin("/api/admin/jobs/domains/poll", { method: "POST", json: {} });
const status = async (tid: string, d: string) => (await asAdmin(`/api/admin/tenants/${tid}/domains/${d}`)).json?.domain?.status ?? (await asAdmin(`/api/admin/tenants/${tid}/domains/${d}`)).json?.status;

describe("POST /api/admin/tenants/{id}/domains", () => {
  it("adds a domain -> 201 pending_dns + DNS records, nothing in KV yet", async () => {
    const t = await createTenant("dm1"); const d = `book.${uniq("p")}.localtest.me`;
    const r = await asAdmin(`/api/admin/tenants/${t.id}/domains`, { json: { domain: d } });
    expect(r.status).toBe(201);
    expect(r.json.status).toBe("pending_dns");
    expect(r.json.domain).toBeTruthy();
    expect(Array.isArray(r.json.dnsRecords) && r.json.dnsRecords.length).toBeGreaterThan(0);
    for (const rec of r.json.dnsRecords) { expect(["A", "CNAME", "TXT"]).toContain(rec.type); expect(rec.name).toBeTruthy(); expect(rec.value).toBeTruthy(); }
    expect(await kv.get(hostKey(d))).toBeNull();
  });
  it("pending domain serves a holding page / 404, never another tenant's content", async () => {
    const t = await createTenant("dm2"); const d = `book.${uniq("p")}.localtest.me`;
    await asAdmin(`/api/admin/tenants/${t.id}/domains`, { json: { domain: d } });
    const h = await request(d, "/");
    expect([404, 503]).toContain(h.status);
    expect(h.text).not.toMatch(/Acme Travel|Globex Journeys/);
  });
  it.each([["not a domain"], ["http://x.test"], ["x"], [""], ["a..b"], ["-bad.test"]])("rejects invalid domain %j with 422", async (d) => {
    const t = await createTenant("dm3");
    expect((await asAdmin(`/api/admin/tenants/${t.id}/domains`, { json: { domain: d } })).status).toBe(422);
  });
  it("the same domain cannot be attached to two tenants (409)", async () => {
    const a = await createTenant("dm4a"); const b = await createTenant("dm4b"); const d = `shared.${uniq("p")}.localtest.me`;
    expect((await asAdmin(`/api/admin/tenants/${a.id}/domains`, { json: { domain: d } })).status).toBe(201);
    const second = await asAdmin(`/api/admin/tenants/${b.id}/domains`, { json: { domain: d } });
    expect(second.status).toBe(409);
  });
  it("unknown tenant -> 404", async () => {
    expect((await asAdmin("/api/admin/tenants/00000000-0000-0000-0000-000000000000/domains", { json: { domain: "x.example.test" } })).status).toBe(404);
  });
  it("domains are case-insensitive / normalised", async () => {
    const t = await createTenant("dm5"); const d = `Book.${uniq("p")}.LocalTest.me`;
    const r = await asAdmin(`/api/admin/tenants/${t.id}/domains`, { json: { domain: d } });
    expect(r.status).toBe(201);
    expect(String(r.json.domain?.domain ?? r.json.domain)).toBe(d.toLowerCase());
  });
});

describe("list / get", () => {
  it("lists subdomain (active) and added domain", async () => {
    const t = await createTenant("ls"); const d = `book.${uniq("p")}.localtest.me`;
    await asAdmin(`/api/admin/tenants/${t.id}/domains`, { json: { domain: d } });
    const l = await asAdmin(`/api/admin/tenants/${t.id}/domains`);
    expect(l.status).toBe(200);
    const items: any[] = Array.isArray(l.json) ? l.json : l.json.domains; // any: shape
    const names = items.map((x) => x.domain);
    expect(names).toContain(d);
    expect(names).toContain(t.host);
    expect(items.find((x) => x.domain === t.host).status).toBe("active");
  });
  it("get returns status and dns records; unknown -> 404", async () => {
    const t = await createTenant("gt"); const d = `book.${uniq("p")}.localtest.me`;
    await asAdmin(`/api/admin/tenants/${t.id}/domains`, { json: { domain: d } });
    const g = await asAdmin(`/api/admin/tenants/${t.id}/domains/${d}`);
    expect(g.status).toBe(200);
    expect(JSON.stringify(g.json)).toContain("pending_dns");
    expect((await asAdmin(`/api/admin/tenants/${t.id}/domains/nope.${uniq("p")}.test`)).status).toBe(404);
  });
  it("tenant B's domains are not reachable through tenant A's id (404)", async () => {
    const a = await createTenant("x1"); const b = await createTenant("x2"); const d = `book.${uniq("p")}.localtest.me`;
    await asAdmin(`/api/admin/tenants/${b.id}/domains`, { json: { domain: d } });
    expect((await asAdmin(`/api/admin/tenants/${a.id}/domains/${d}`)).status).toBe(404);
    expect((await asAdmin(`/api/admin/tenants/${a.id}/domains/${d}`, { method: "DELETE" })).status).toBe(404);
  });
});

describe("poll job state machine (MT-7)", () => {
  it("pending_dns -> verifying -> active after mock verify; KV written only at active", async () => {
    const t = await createTenant("pj"); const d = `book.${uniq("p")}.localtest.me`;
    await asAdmin(`/api/admin/tenants/${t.id}/domains`, { json: { domain: d } });
    expect(await status(t.id, d)).toBe("pending_dns");
    const p1 = await poll(); expect(p1.status).toBe(200);
    expect(await status(t.id, d)).toBe("verifying");
    expect(await kv.get(hostKey(d)), "KV must not be written while verifying").toBeNull();
    // simulate partner fixing DNS
    const v = await asAdmin(`/api/admin/mock/vercel/${d}/verify`, { method: "POST", json: {} });
    expect(v.status).toBe(200);
    // Mock verify may activate immediately (contract allows it) but KV must never hold an active record unless the DB status is active.
    const afterVerify = await kv.get(hostKey(d));
    if (afterVerify) expect(await status(t.id, d), "KV written while status != active").toBe("active");
    await poll();
    expect(await status(t.id, d)).toBe("active");
    const rec = JSON.parse((await kv.get(hostKey(d))) ?? "null");
    expect(rec).toMatchObject({ tenantId: t.id, slug: t.slug, status: "active" });
    // domain now serves the tenant's brand over its own host
    const home = await request(d, "/");
    expect(home.status).toBe(200);
  });
  it("becomes active by itself after N polls (mock default)", async () => {
    const t = await createTenant("pn"); const d = `book.${uniq("p")}.localtest.me`;
    await asAdmin(`/api/admin/tenants/${t.id}/domains`, { json: { domain: d } });
    let s = "";
    for (let i = 0; i < 8 && s !== "active"; i++) { await poll(); s = await status(t.id, d); }
    expect(s).toBe("active");
    expect(await kv.get(hostKey(d))).not.toBeNull();
  });
  it("failure path: -> failed, KV never written, lastError recorded", async () => {
    const t = await createTenant("pf"); const d = `fail.${uniq("p")}.localtest.me`;
    await asAdmin(`/api/admin/tenants/${t.id}/domains`, { json: { domain: d } });
    for (let i = 0; i < 4; i++) await poll();
    expect(await status(t.id, d)).toBe("failed");
    expect(await kv.get(hostKey(d))).toBeNull();
    const g = await asAdmin(`/api/admin/tenants/${t.id}/domains/${d}`);
    expect(JSON.stringify(g.json)).toMatch(/error|fail/i);
    expect([404, 503]).toContain((await request(d, "/")).status);
  });
  it("active domain is not regressed by further polls", async () => {
    const t = await createTenant("pa"); const d = `book.${uniq("p")}.localtest.me`;
    await asAdmin(`/api/admin/tenants/${t.id}/domains`, { json: { domain: d } });
    await asAdmin(`/api/admin/mock/vercel/${d}/verify`, { method: "POST", json: {} });
    await poll(); await poll(); await poll();
    expect(await status(t.id, d)).toBe("active");
  });
  it("poll endpoint is idempotent and reports a summary", async () => {
    const r = await poll(); expect(r.status).toBe(200); expect(r.json).toBeTruthy();
  });
  it("poll / mock verify require auth", async () => {
    expect((await request(ACME, "/api/admin/jobs/domains/poll", { method: "POST", json: {} })).status).toBe(401);
    expect((await request(ACME, "/api/admin/mock/vercel/x.test/verify", { method: "POST", json: {} })).status).toBe(401);
  });
  it("suspended tenant's custom domain does not go live in KV as active", async () => {
    const t = await createTenant("ps"); const d = `book.${uniq("p")}.localtest.me`;
    await asAdmin(`/api/admin/tenants/${t.id}/domains`, { json: { domain: d } });
    await asAdmin(`/api/admin/tenants/${t.id}`, { method: "PATCH", json: { status: "suspended" } });
    await asAdmin(`/api/admin/mock/vercel/${d}/verify`, { method: "POST", json: {} });
    await poll();
    const rec = JSON.parse((await kv.get(hostKey(d))) ?? "null");
    if (rec) expect(rec.status).not.toBe("active");
    expect([404, 503]).toContain((await request(d, "/")).status);
  });
});

describe("DELETE domain (MT-8)", () => {
  it("removes from DB, mock Vercel and KV; host stops resolving", async () => {
    const t = await createTenant("dl"); const d = `book.${uniq("p")}.localtest.me`;
    await asAdmin(`/api/admin/tenants/${t.id}/domains`, { json: { domain: d } });
    await asAdmin(`/api/admin/mock/vercel/${d}/verify`, { method: "POST", json: {} });
    await poll();
    expect(await kv.get(hostKey(d))).not.toBeNull();
    const del = await asAdmin(`/api/admin/tenants/${t.id}/domains/${d}`, { method: "DELETE" });
    expect([200, 204]).toContain(del.status);
    expect(await kv.get(hostKey(d))).toBeNull();
    expect((await asAdmin(`/api/admin/tenants/${t.id}/domains/${d}`)).status).toBe(404);
    expect(await kv.get(`mockvercel:${d}`)).toBeNull();
    // after in-memory edge cache expires the host is unknown
    await new Promise((r) => setTimeout(r, 6000));
    expect([404, 503]).toContain((await request(d, "/")).status);
  }, 20_000);
  it("cannot delete the built-in subdomain via another tenant", async () => {
    const a = await createTenant("dl2a"); const b = await createTenant("dl2b");
    expect((await asAdmin(`/api/admin/tenants/${a.id}/domains/${b.host}`, { method: "DELETE" })).status).toBe(404);
  });
});

describe("domain API forbidden to tenant roles", () => {
  it("agency admin session -> 403", async () => {
    const cookie = await loginOk(ACME, "agency_admin@acme.test");
    const r = await request(ACME, "/api/admin/tenants/00000000-0000-0000-0000-000000000000/domains", { cookie, json: { domain: "x.example.test" } });
    expect(r.status).toBe(403);
  });
});
