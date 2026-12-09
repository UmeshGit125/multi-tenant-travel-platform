// KV-outage simulation. Runs in its OWN vitest project, strictly after the integration project, because
// CLIENT PAUSE stalls every Redis client on the shared server. Pause is short (2.5 s < app command timeout).
import { describe, it, expect, afterAll } from "vitest";
import { request, ACME, redis } from "../integration/helpers";

const kv = redis();
afterAll(async () => { await kv.call("CLIENT", "UNPAUSE").catch(() => undefined); await kv.quit(); });

describe("KV outage serves last cached config (NFR availability)", () => {
  it("a tenant keeps serving its own brand when KV is unreachable; never another tenant", async () => {
    expect((await request(ACME, "/")).status).toBe(200);
    await kv.call("CLIENT", "PAUSE", "2500", "ALL");
    const r = await request(ACME, "/");
    await kv.call("CLIENT", "UNPAUSE");
    expect(r.status).toBe(200);
    expect(r.text).toContain("Acme Travel");
    expect(r.text).not.toContain("Globex Journeys");
    await new Promise((res) => setTimeout(res, 3000)); // let clients recover
    expect((await request(ACME, "/api/health")).status).toBe(200);
  }, 30_000);
  it("login during an outage degrades to 503 envelope or succeeds, never 500", async () => {
    await kv.call("CLIENT", "PAUSE", "2500", "ALL");
    const r = await request(ACME, "/api/auth/csrf");
    await kv.call("CLIENT", "UNPAUSE");
    expect(r.status).toBeLessThan(500);
    await new Promise((res) => setTimeout(res, 3000));
  }, 30_000);
});
