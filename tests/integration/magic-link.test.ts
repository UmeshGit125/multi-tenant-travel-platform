// AU-1 magic-link sign-in: request link -> read token from dev mail outbox -> verify -> session; single use; host-bound.
import { describe, it, expect } from "vitest";
import { request, asAdmin, ACME, GLOBEX, uniq } from "./helpers";

/** Same wire format the login page uses: csrf token + urlencoded form to Auth.js email provider. */
async function requestLink(email: string, host = ACME) {
  const csrf = await request(host, "/api/auth/csrf");
  const jar = csrf.setCookies.map((c) => c.split(";")[0]).join("; ");
  return request(host, "/api/auth/signin/email", { cookie: jar, form: { csrfToken: csrf.json.csrfToken, json: "true", email, callbackUrl: "/account" } });
}

async function linkFor(email: string, host = ACME): Promise<string | null> {
  for (let i = 0; i < 10; i++) {
    const r = await asAdmin("/api/dev/outbox");
    const m = (r.json.mails as any[]).find((x) => x.kind === "magic_link" && x.to === email); // any: shape
    if (m) return /https?:\/\/[^\s"<]+/.exec(m.text)![0].replace(/[).,]+$/, "");
    await new Promise((r) => setTimeout(r, 300));
  }
  void host; return null;
}
const toLocal = (url: string, host: string) => { const u = new URL(url); return { host, path: u.pathname + u.search, urlHost: u.host }; };

describe("magic link sign-in", () => {
  it("request -> outbox -> verify signs the user in; link works once", async () => {
    const email = "traveler@acme.test";
    const req = await requestLink(email);
    expect(req.status).toBeLessThan(400);
    const url = await linkFor(email);
    expect(url, "no magic_link mail in outbox").toBeTruthy();
    const { path, urlHost } = toLocal(url!, ACME);
    expect(urlHost).toContain("acme.platform.localtest.me");
    const v = await request(ACME, path);
    expect([302, 307]).toContain(v.status);
    expect(v.headers.location).toMatch(/\/account/);
    const sc = v.setCookies.find((c) => c.startsWith("wl_session="))!;
    expect(sc).toBeTruthy(); expect(sc).not.toMatch(/domain=/i); expect(sc).toMatch(/httponly/i);
    const cookie = sc.split(";")[0]!;
    const s = await request(ACME, "/api/auth/session", { cookie });
    expect(s.json.user.email).toBe(email);
    expect(s.json.user.role).toBe("traveler");
    const again = await request(ACME, path);
    expect(again.setCookies.find((c) => c.startsWith("wl_session=") && !/=;|max-age=0/i.test(c))).toBeUndefined();
    expect(again.headers.location ?? "").toMatch(/error/);
  });
  it("response never reveals whether the account exists", async () => {
    const a = await requestLink("traveler@acme.test");
    const b = await requestLink(`${uniq("ghost")}@nowhere.test`);
    expect(a.status).toBe(b.status);
    expect(JSON.stringify(a.json)).toBe(JSON.stringify(b.json));
  });
  it("a link minted for acme cannot sign in on globex's host", async () => {
    const email = "agent@acme.test";
    await requestLink(email);
    const url = await linkFor(email);
    const { path } = toLocal(url!, GLOBEX);
    const v = await request(GLOBEX, path);
    expect(v.setCookies.find((c) => c.startsWith("wl_session=") && !/=;|max-age=0/i.test(c))).toBeUndefined();
  });
  it("garbage token is rejected", async () => {
    const v = await request(ACME, "/api/auth/magic-link/verify?token=garbage");
    expect(v.setCookies.find((c) => c.startsWith("wl_session=") && !/=;|max-age=0/i.test(c))).toBeUndefined();
  });
});
