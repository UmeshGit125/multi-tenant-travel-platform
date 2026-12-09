import { describe, it, expect } from "vitest";
import { hashPassword, verifyPassword, MIN_PASSWORD_LENGTH, checkLimit, recordFailure, clearLimit, loginKey, LOGIN_LIMIT, issueMagicToken, consumeMagicToken, randomToken, sha256, AuthError, type RateLimitStore } from "@wl/auth";

class MemStore implements RateLimitStore {
  m = new Map<string, { v: number; exp?: number }>();
  async incr(k: string) { const e = this.m.get(k) ?? { v: 0 }; e.v++; this.m.set(k, e); return e.v; }
  async expire(k: string, s: number) { const e = this.m.get(k); if (e) e.exp = s; }
  async ttl(k: string) { return this.m.get(k)?.exp ?? -1; }
  async get(k: string) { const e = this.m.get(k); return e ? String(e.v) : null; }
  async del(k: string) { this.m.delete(k); }
}

describe("password hashing (AU-5)", () => {
  it("hashes with bcrypt, verifies, rejects wrong, never stores plaintext", async () => {
    const h = await hashPassword("Passw0rd!demo");
    expect(h).toMatch(/^\$2[aby]\$12\$/);
    expect(h).not.toContain("Passw0rd");
    expect(await verifyPassword("Passw0rd!demo", h)).toBe(true);
    expect(await verifyPassword("wrong", h)).toBe(false);
  });
  it("unknown user (null hash) always false but still compares", async () => {
    expect(await verifyPassword("x", null)).toBe(false);
    expect(await verifyPassword("x", undefined)).toBe(false);
  });
  it("two hashes of the same password differ (salted)", async () => expect(await hashPassword("abcdefghij1")).not.toBe(await hashPassword("abcdefghij1")));
  it("min length is at least 8", () => expect(MIN_PASSWORD_LENGTH).toBeGreaterThanOrEqual(8));
}, 30_000);

describe("login rate limiter (AU-5)", () => {
  it("allows up to max-1 failures then blocks at max", async () => {
    const s = new MemStore(); const k = loginKey("t1", "A@x.test");
    for (let i = 1; i < LOGIN_LIMIT.max; i++) expect((await recordFailure(s, k, LOGIN_LIMIT)).allowed).toBe(true);
    const last = await recordFailure(s, k, LOGIN_LIMIT);
    expect(last.allowed).toBe(false);
    expect((await checkLimit(s, k, LOGIN_LIMIT)).allowed).toBe(false);
    expect((await checkLimit(s, k, LOGIN_LIMIT)).retryAfterSeconds).toBeGreaterThan(0);
  });
  it("keys are per tenant and case-insensitive on email", () => {
    expect(loginKey("t1", "A@X.test")).toBe(loginKey("t1", " a@x.test "));
    expect(loginKey("t1", "a@x.test")).not.toBe(loginKey("t2", "a@x.test"));
  });
  it("sets the window only on first failure; clearLimit resets", async () => {
    const s = new MemStore(); const k = "k";
    await recordFailure(s, k, LOGIN_LIMIT);
    expect(s.m.get(k)!.exp).toBe(LOGIN_LIMIT.windowSeconds);
    await clearLimit(s, k);
    expect((await checkLimit(s, k, LOGIN_LIMIT)).remaining).toBe(LOGIN_LIMIT.max);
  });
});

describe("magic link tokens", () => {
  it("are single use and hashed at rest", async () => {
    const store = new Map<string, string>();
    const ts = { set: async (k: string, v: string) => { store.set(k, v); }, getdel: async (k: string) => { const v = store.get(k) ?? null; store.delete(k); return v; } };
    const tok = await issueMagicToken(ts, "t1", "A@x.test");
    expect([...store.keys()].every((k) => !k.includes(tok))).toBe(true);
    expect(await consumeMagicToken(ts, tok)).toEqual({ tenantId: "t1", email: "a@x.test" });
    expect(await consumeMagicToken(ts, tok)).toBeNull();
    expect(await consumeMagicToken(ts, "garbage")).toBeNull();
  });
  it("randomToken is unguessable-ish and sha256 is stable", () => {
    expect(randomToken()).not.toBe(randomToken());
    expect(randomToken().length).toBeGreaterThanOrEqual(32);
    expect(sha256("a")).toBe("ca978112ca1bbdcafac231b39a23dc4da786eff8147c4e72b9807785afee48bb");
  });
});

describe("AuthError status mapping", () => {
  it.each([["invalid", 422], ["not_found", 404], ["conflict", 409], ["forbidden", 403], ["rate_limited", 429], ["unauthorized", 401]] as const)("%s -> %i", (c, s) => expect(new AuthError(c, "m").status).toBe(s));
});
