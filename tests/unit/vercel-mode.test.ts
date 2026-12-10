// P0-4: production must not default to the mock Vercel client.
import { describe, it, expect, afterEach } from "vitest";
import { env } from "../../apps/web/src/server/env";

const saved = { n: process.env.NODE_ENV, m: process.env.VERCEL_MODE };
afterEach(() => { (process.env as Record<string, string | undefined>).NODE_ENV = saved.n; if (saved.m === undefined) delete process.env.VERCEL_MODE; else process.env.VERCEL_MODE = saved.m; });

describe("VERCEL_MODE default (P0-4)", () => {
  it("is real in production when unset", () => { delete process.env.VERCEL_MODE; (process.env as Record<string, string>).NODE_ENV = "production"; expect(env.vercelMode).toBe("real"); });
  it("is mock outside production when unset", () => { delete process.env.VERCEL_MODE; (process.env as Record<string, string>).NODE_ENV = "development"; expect(env.vercelMode).toBe("mock"); });
  it("an explicit setting wins", () => { process.env.VERCEL_MODE = "real"; (process.env as Record<string, string>).NODE_ENV = "development"; expect(env.vercelMode).toBe("real"); });
});
