#!/usr/bin/env node
// Generates .cursor/rules/platform.mdc and CLAUDE.md (root + package) from rules/RULES.md.
//   node scripts/sync-rules.mjs          write files
//   node scripts/sync-rules.mjs --check  exit 1 if any generated file is stale
import { readFileSync, writeFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const src = readFileSync(resolve(root, "rules/RULES.md"), "utf8").trimEnd() + "\n";
const GEN = "GENERATED from rules/RULES.md by scripts/sync-rules.mjs - do not edit; edit the source and run `node scripts/sync-rules.mjs`.";

const pkgNotes = {
  db: "## @wl/db\nOnly package allowed to touch the raw client. Export `withTenant`/`withAdmin` only. New table => migration with RLS + FORCE + policy + grants, and RLS suite coverage.\n",
  auth: "## @wl/auth\n`can(user, action, resource)` is pure and the only authorization check. Cookie `wl_session` is host-only; verify `tenantId` and `host`.\n",
  ui: "## @wl/ui\nCSS variables only. No hex colors, no hard-coded fonts or logos.\n",
  config: "## @wl/config\nShared schema. Change only via a NOTES request to the owner; bump `version` semantics carefully.\n",
  adapters: "## @wl/adapters\nInterfaces and stubs for supply APIs. Must never receive tenant ids from the client.\n",
};

const outputs = {
  "CLAUDE.md": `<!-- ${GEN} -->\n# CLAUDE.md\n\n${src}`,
  ".cursor/rules/platform.mdc": `---\ndescription: Multi-tenant platform rules (generated)\nalwaysApply: true\n---\n<!-- ${GEN} -->\n\n${src}`,
};
for (const [p, note] of Object.entries(pkgNotes)) {
  outputs[`packages/${p}/CLAUDE.md`] = `<!-- ${GEN} -->\n# CLAUDE.md (packages/${p})\n\nSee the root CLAUDE.md for the full rules. Package notes:\n\n${note}`;
}

let stale = 0;
for (const [rel, content] of Object.entries(outputs)) {
  const abs = resolve(root, rel);
  const cur = existsSync(abs) ? readFileSync(abs, "utf8") : null;
  if (cur === content) continue;
  if (process.argv.includes("--check")) { console.error(`STALE: ${rel}`); stale++; continue; }
  mkdirSync(dirname(abs), { recursive: true });
  writeFileSync(abs, content);
  console.log(`wrote ${rel}`);
}
if (stale) { console.error("Run `node scripts/sync-rules.mjs`."); process.exit(1); }
