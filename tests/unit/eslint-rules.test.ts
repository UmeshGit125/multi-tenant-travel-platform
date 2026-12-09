import { describe, it, expect } from "vitest";
import { ESLint } from "eslint";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(__dirname, "../..");
const eslint = new ESLint({ cwd: root, overrideConfigFile: resolve(root, "eslint.config.mjs") });
const fx = (n: string) => readFileSync(resolve(root, "tests/lint-fixtures", n), "utf8");
async function lint(name: string, asPath: string) {
  const [res] = await eslint.lintText(fx(name), { filePath: resolve(root, asPath) });
  return res!.messages.filter((m) => m.severity === 2);
}

describe("custom lint rules (PRD AI-4 / AI-5)", () => {
  it("bans raw DB client outside packages/db", async () => {
    const m = await lint("raw-db.ts", "apps/web/src/server/bad.ts");
    expect(m.filter((x) => x.ruleId === "wl/no-raw-db-client").length).toBeGreaterThanOrEqual(3);
  });
  it("allows raw DB client inside packages/db", async () => {
    const m = await lint("raw-db.ts", "packages/db/src/client.ts");
    expect(m.filter((x) => x.ruleId === "wl/no-raw-db-client")).toHaveLength(0);
  });
  it("bans hex colors in packages/ui", async () => {
    const m = await lint("hex-color.tsx", "packages/ui/src/Button.tsx");
    expect(m.filter((x) => x.ruleId === "wl/no-hex-colors").length).toBeGreaterThanOrEqual(2);
  });
  it("allows hex colors outside packages/ui (e.g. config defaults)", async () => {
    const m = await lint("hex-color.tsx", "packages/config/src/x.tsx");
    expect(m.filter((x) => x.ruleId === "wl/no-hex-colors")).toHaveLength(0);
  });
  it("allows CSS variables in packages/ui", async () => {
    const m = await lint("clean-ui.tsx", "packages/ui/src/Button.tsx");
    expect(m).toHaveLength(0);
  });
  it("requires a comment on `any`", async () => {
    const m = await lint("any-no-comment.ts", "packages/auth/src/x.ts");
    expect(m.some((x) => x.ruleId === "wl/any-needs-comment")).toBe(true);
  });
  it("accepts `any` with an explanatory comment", async () => {
    const m = await lint("any-with-comment.ts", "packages/auth/src/x.ts");
    expect(m.filter((x) => x.ruleId === "wl/any-needs-comment")).toHaveLength(0);
  });
  it("bans reading tenantId from request body", async () => {
    const m = await lint("tenant-from-body.ts", "apps/web/src/app/api/x/route.ts");
    expect(m.some((x) => x.ruleId === "wl/no-tenant-from-request")).toBe(true);
  });
});
