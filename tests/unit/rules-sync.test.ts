// AI-1/AI-2: CLAUDE.md and .cursor/rules are generated from one source and must not drift.
import { describe, it, expect } from "vitest";
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";

const root = resolve(__dirname, "../..");
describe("AI rule files (AI-1..AI-3)", () => {
  it("sync-rules --check passes (generated files match rules/RULES.md)", () => {
    const r = spawnSync("node", ["scripts/sync-rules.mjs", "--check"], { cwd: root, encoding: "utf8" });
    expect(r.status, r.stderr).toBe(0);
  });
  it("drift is detected: stale generated file fails the check", () => {
    const p = resolve(root, ".cursor/rules/platform.mdc"); const orig = readFileSync(p, "utf8");
    try { writeFileSync(p, orig + "\nDRIFT"); expect(spawnSync("node", ["scripts/sync-rules.mjs", "--check"], { cwd: root }).status).toBe(1); }
    finally { writeFileSync(p, orig); }
  });
  it("root CLAUDE.md and .cursor/rules carry the mandatory rules", () => {
    for (const f of ["CLAUDE.md", ".cursor/rules/platform.mdc"]) {
      expect(existsSync(resolve(root, f)), f).toBe(true);
      const t = readFileSync(resolve(root, f), "utf8");
      for (const needle of ["withTenant", "withAdmin", "tenant_id", "FORCE", "can(", "x-tenant-sig", "hex", "any"]) expect(t, `${f} mentions ${needle}`).toContain(needle);
    }
  });
  it("package-level CLAUDE.md exist for db, auth, ui, config, adapters", () => {
    for (const p of ["db", "auth", "ui", "config", "adapters"]) expect(existsSync(resolve(root, `packages/${p}/CLAUDE.md`)), p).toBe(true);
  });
  it("PR template asks about tenant data and isolation testing (CI-5)", () => {
    const t = readFileSync(resolve(root, ".github/pull_request_template.md"), "utf8");
    expect(t).toMatch(/tenant data/i); expect(t).toMatch(/isolation/i);
  });
  it("CI workflows exist: ci, preview, staging, prod; staging migrates before deploy, prod after staging check", () => {
    const wf = (n: string) => readFileSync(resolve(root, `.github/workflows/${n}`), "utf8");
    for (const n of ["ci.yml", "deploy-preview.yml", "deploy-staging.yml", "deploy-prod.yml"]) expect(existsSync(resolve(root, `.github/workflows/${n}`)), n).toBe(true);
    expect(wf("ci.yml")).toMatch(/test:rls/); expect(wf("ci.yml")).toMatch(/typecheck/); expect(wf("ci.yml")).toMatch(/postgres/);
    expect(wf("deploy-staging.yml")).toMatch(/needs:\s*migrate-staging/);
    expect(wf("deploy-prod.yml")).toMatch(/verify-staging/); expect(wf("deploy-prod.yml")).toMatch(/needs:\s*verify-staging/);
  });
});
