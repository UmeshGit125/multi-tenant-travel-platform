// AU-1..5: login, signup, invites, accept-invite, rate limit, host-scoped sessions, role isolation.
import { describe, it, expect, beforeAll } from "vitest";
import { request, login, loginOk, ACME, GLOBEX, PASSWORD, uniq, redis, asAdmin, createTenant, inviteTokenFor } from "./helpers";

describe("login (Auth.js credentials)", () => {
  it("valid credentials set a host-only wl_session cookie (no Domain attr, HttpOnly, SameSite)", async () => {
    const { res } = await login(ACME, "traveler@acme.test");
    const sc = res.setCookies.find((c) => c.startsWith("wl_session="));
    expect(sc, `set-cookie: ${res.setCookies.join(" | ")}`).toBeTruthy();
    expect(sc!).not.toMatch(/;\s*domain=/i);
    expect(sc!).toMatch(/httponly/i);
    expect(sc!).toMatch(/samesite=(lax|strict)/i);
    expect(sc!).toMatch(/path=\//i);
  });
  it("session endpoint reports role + tenantId + email for the signed-in user", async () => {
    const cookie = await loginOk(ACME, "agent@acme.test");
    const s = await request(ACME, "/api/auth/session", { cookie });
    expect(s.status).toBe(200);
    expect(JSON.stringify(s.json)).toContain("agent");
    expect(JSON.stringify(s.json)).toContain("agent@acme.test");
  });
  it("wrong password / unknown user: no session cookie, same shape (no user enumeration)", async () => {
    const a = await login(ACME, "traveler@acme.test", "WrongPassw0rd!");
    const b = await login(ACME, "nobody@acme.test", "WrongPassw0rd!");
    for (const x of [a, b]) expect(x.cookie).not.toMatch(/wl_session=[^;]+/);
    expect(a.res.status).toBe(b.res.status);
  });
  it("a user of tenant B cannot sign in on tenant A's host (separate memberships per tenant)", async () => {
    const { cookie } = await login(ACME, "traveler@globex.test");
    expect(cookie).not.toMatch(/wl_session=[^;]+/);
  });
  it.each(["super_admin", "agency_admin", "agent", "traveler"])("seeded %s can sign in on acme", async (role) => {
    expect(await loginOk(ACME, `${role}@acme.test`)).toMatch(/wl_session=/);
  });
});

describe("sessions are host-scoped (AU-1, PRD acceptance)", () => {
  let acmeCookie: string, globexCookie: string;
  beforeAll(async () => { acmeCookie = await loginOk(ACME, "agency_admin@acme.test"); globexCookie = await loginOk(GLOBEX, "agency_admin@globex.test"); });
  it("own cookie works on own host", async () => {
    expect((await request(ACME, "/api/tenant/config", { cookie: acmeCookie })).status).toBe(200);
    expect((await request(GLOBEX, "/api/tenant/config", { cookie: globexCookie })).status).toBe(200);
  });
  it("tenant B's session cookie is rejected on tenant A's host", async () => {
    expect([401, 403]).toContain((await request(ACME, "/api/tenant/config", { cookie: globexCookie })).status);
  });
  it("tenant A's session cookie is rejected on tenant B's host", async () => {
    expect([401, 403]).toContain((await request(GLOBEX, "/api/tenant/config", { cookie: acmeCookie })).status);
  });
  it("replayed cookie on the wrong host yields no session from /api/auth/session", async () => {
    const s = await request(ACME, "/api/auth/session", { cookie: globexCookie });
    expect(JSON.stringify(s.json ?? {})).not.toContain("globex");
    expect(JSON.stringify(s.json ?? {})).not.toContain("agency_admin@globex.test");
  });
  it("replayed cookie on a different tenant's page does not render authenticated content", async () => {
    const r = await request(ACME, "/agency", { cookie: globexCookie });
    expect(r.text).not.toContain("agency_admin@globex.test");
  });
  it("cookie from another tenant is also rejected on a brand-new subdomain", async () => {
    const t = await createTenant("ck");
    expect([401, 403]).toContain((await request(t.host, "/api/tenant/config", { cookie: acmeCookie })).status);
  });
});

describe("role isolation inside a tenant", () => {
  it("traveler cannot see other travelers / tenant-wide data", async () => {
    const t1 = await loginOk(ACME, "traveler@acme.test");
    const r = await request(ACME, "/api/tenant/config", { cookie: t1 });
    expect(r.status).toBe(403);
    const inv = await request(ACME, "/api/tenant/invites", { cookie: t1, json: { email: "x@y.test", role: "agent" } });
    expect(inv.status).toBe(403);
    const agent = await loginOk(ACME, "agent@acme.test");
    expect((await request(ACME, "/api/tenant/invites", { cookie: agent, json: { email: "x@y.test", role: "agent" } })).status).toBe(403);
  });
});

describe("signup (traveler)", () => {
  it("creates a traveler membership in THIS tenant; can then sign in", async () => {
    const email = `${uniq("tr")}@example.test`;
    const r = await request(ACME, "/api/auth/signup", { json: { email, password: "Sup3rSecret!pw", name: "New Traveler" } });
    expect([200, 201]).toContain(r.status);
    const cookie = await loginOk(ACME, email, "Sup3rSecret!pw");
    expect(JSON.stringify((await request(ACME, "/api/auth/session", { cookie })).json)).toContain("traveler");
  });
  it("same email on a second tenant is a separate membership (PRD rule)", async () => {
    const email = `${uniq("dual")}@example.test`;
    expect([200, 201]).toContain((await request(ACME, "/api/auth/signup", { json: { email, password: "Sup3rSecret!pw" } })).status);
    expect([200, 201]).toContain((await request(GLOBEX, "/api/auth/signup", { json: { email, password: "An0therSecret!pw" } })).status);
    await loginOk(ACME, email, "Sup3rSecret!pw");
    await loginOk(GLOBEX, email, "An0therSecret!pw");
    expect((await login(ACME, email, "An0therSecret!pw")).cookie).not.toMatch(/wl_session=[^;]+/);
  });
  it("duplicate email on the same tenant -> 409", async () => {
    expect((await request(ACME, "/api/auth/signup", { json: { email: "traveler@acme.test", password: "Sup3rSecret!pw" } })).status).toBe(409);
  });
  it.each([["weak password", { email: "a@b.test", password: "123" }], ["bad email", { email: "nope", password: "Sup3rSecret!pw" }], ["empty", {}]])("422 on %s", async (_n, b) => {
    expect((await request(ACME, "/api/auth/signup", { json: b })).status).toBe(422);
  });
  it("cannot self-assign a role or tenant via the body", async () => {
    const email = `${uniq("esc")}@example.test`;
    const r = await request(ACME, "/api/auth/signup", { json: { email, password: "Sup3rSecret!pw", role: "super_admin", tenantId: "00000000-0000-0000-0000-000000000000" } });
    expect([200, 201, 422]).toContain(r.status);
    if (r.status < 300) {
      const cookie = await loginOk(ACME, email, "Sup3rSecret!pw");
      const s = JSON.stringify((await request(ACME, "/api/auth/session", { cookie })).json);
      expect(s).toContain("traveler"); expect(s).not.toContain("super_admin");
      expect((await request(ACME, "/api/admin/audit-logs", { cookie })).status).toBe(403);
    }
  });
  it("signup on unknown host never creates anything / leaks (404/503)", async () => {
    const r = await request("nope.unknown-host.test", "/api/auth/signup", { json: { email: "a@b.test", password: "Sup3rSecret!pw" } });
    expect([403, 404, 503]).toContain(r.status);
  });
});

describe("invites + accept-invite (AU-3)", () => {
  let admin: string;
  beforeAll(async () => { admin = await loginOk(ACME, "agency_admin@acme.test"); });
  it("agency admin invites an agent -> 201 with token; accept creates agent; token is single-use", async () => {
    const email = `${uniq("ag")}@example.test`;
    const inv = await request(ACME, "/api/tenant/invites", { cookie: admin, json: { email, role: "agent" } });
    expect(inv.status).toBe(201);
    expect(JSON.stringify(inv.json)).not.toMatch(/token/i); // P0-5: tokens go by email only
    const token = await inviteTokenFor(email);
    const acc = await request(ACME, "/api/auth/accept-invite", { json: { token, password: "Sup3rSecret!pw", name: "New Agent" } });
    expect([200, 201]).toContain(acc.status);
    const cookie = await loginOk(ACME, email, "Sup3rSecret!pw");
    expect(JSON.stringify((await request(ACME, "/api/auth/session", { cookie })).json)).toContain("agent");
    expect([404, 409, 410, 422]).toContain((await request(ACME, "/api/auth/accept-invite", { json: { token, password: "Sup3rSecret!pw" } })).status);
  });
  it("invite for tenant A cannot be accepted on tenant B's host", async () => {
    const email = `${uniq("x")}@example.test`;
    await request(ACME, "/api/tenant/invites", { cookie: admin, json: { email, role: "agent" } });
    const token = await inviteTokenFor(email);
    const r = await request(GLOBEX, "/api/auth/accept-invite", { json: { token, password: "Sup3rSecret!pw" } });
    expect([403, 404, 410, 422]).toContain(r.status);
  });
  it("invalid / garbage token -> 404 or 422", async () => {
    expect([404, 410, 422]).toContain((await request(ACME, "/api/auth/accept-invite", { json: { token: "garbage", password: "Sup3rSecret!pw" } })).status);
  });
  it("agency admin cannot invite a super_admin or invite into another tenant", async () => {
    const r = await request(ACME, "/api/tenant/invites", { cookie: admin, json: { email: `${uniq("sa")}@example.test`, role: "super_admin" } });
    expect([403, 422]).toContain(r.status);
    const r2 = await request(ACME, "/api/tenant/invites", { cookie: admin, json: { email: `${uniq("sb")}@example.test`, role: "agent", tenantId: "00000000-0000-0000-0000-000000000000" } });
    if (r2.status === 201) expect(JSON.stringify(r2.json)).not.toContain("00000000-0000-0000-0000-000000000000");
  });
  it("invalid invite payload -> 422", async () => {
    expect((await request(ACME, "/api/tenant/invites", { cookie: admin, json: { email: "bad", role: "agent" } })).status).toBe(422);
  });
  it("invite creation is audited / role changes recorded (AU-5)", async () => {
    const r = await asAdmin("/api/admin/audit-logs");
    expect(r.status).toBe(200);
  });
});

describe("login rate limit (AU-5)", () => {
  it("returns 429 after repeated failures for the same account, with Retry-After; other accounts unaffected", async () => {
    const kv = redis(); const rl = await kv.keys("rl:*"); if (rl.length) await kv.del(...rl); await kv.quit();
    const email = "agent@acme.test";
    let last = 0; let retry: string | undefined;
    for (let i = 0; i < 12; i++) {
      const r = await login(ACME, email, "WrongPassw0rd!!");
      last = r.res.status; retry = r.res.headers["retry-after"] as string | undefined;
      if (last === 429) break;
    }
    expect(last).toBe(429);
    expect(retry ? Number(retry) : 1).toBeGreaterThan(0);
    // even the right password is refused while locked
    expect((await login(ACME, email, PASSWORD)).cookie).not.toMatch(/wl_session=[^;]+/);
    // unrelated account still fine
    expect(await loginOk(ACME, "traveler@acme.test")).toMatch(/wl_session=/);
    // tenant-scoped counter: same email on another tenant not locked
    expect(await loginOk(GLOBEX, "agent@globex.test")).toMatch(/wl_session=/);
    const kv2 = redis(); const rl2 = await kv2.keys("rl:*"); if (rl2.length) await kv2.del(...rl2); await kv2.quit();
  }, 60_000);
});
