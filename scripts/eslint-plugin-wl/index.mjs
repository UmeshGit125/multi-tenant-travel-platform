// Custom ESLint rules enforcing the tenant-safety rules in CLAUDE.md (PRD AI-3/AI-4/AI-5).
const RAW_DB_MODULES = [/^@prisma\//, /^pg$/, /^pg\//, /^postgres$/, /^drizzle-orm/, /^@neondatabase\//, /^knex$/, /^mysql2?$/];

const noRawDbClient = {
  meta: { type: "problem", schema: [], messages: {
    raw: "Raw DB client '{{name}}' is banned outside packages/db. Use withTenant()/withAdmin() from @wl/db so RLS applies.",
  } },
  create(ctx) {
    const check = (node, name) => {
      if (typeof name === "string" && RAW_DB_MODULES.some((r) => r.test(name))) ctx.report({ node, messageId: "raw", data: { name } });
    };
    return {
      ImportDeclaration: (n) => check(n, n.source.value),
      ExportAllDeclaration: (n) => n.source && check(n, n.source.value),
      ExportNamedDeclaration: (n) => n.source && check(n, n.source.value),
      ImportExpression: (n) => n.source.type === "Literal" && check(n, n.source.value),
      CallExpression: (n) => {
        if (n.callee.type === "Identifier" && n.callee.name === "require" && n.arguments[0]?.type === "Literal") check(n, n.arguments[0].value);
      },
      NewExpression: (n) => {
        if (n.callee.type === "Identifier" && n.callee.name === "PrismaClient")
          ctx.report({ node: n, messageId: "raw", data: { name: "PrismaClient" } });
      },
    };
  },
};

const HEX = /#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{4}|[0-9a-fA-F]{3})\b/;
const noHexColors = {
  meta: { type: "problem", schema: [], messages: { hex: "Hex color '{{v}}' is banned in packages/ui. Use CSS variables, e.g. var(--color-primary)." } },
  create(ctx) {
    const test = (node, v) => { const m = typeof v === "string" && HEX.exec(v); if (m) ctx.report({ node, messageId: "hex", data: { v: m[0] } }); };
    return {
      Literal: (n) => test(n, n.value),
      TemplateElement: (n) => test(n, n.value.cooked),
    };
  },
};

const anyNeedsComment = {
  meta: { type: "problem", schema: [], messages: { any: "`any` requires an explanatory comment on the same or previous line (PRD AI-5)." } },
  create(ctx) {
    const src = ctx.sourceCode;
    return {
      TSAnyKeyword(node) {
        const line = node.loc.start.line;
        const comments = src.getAllComments();
        const ok = comments.some((c) => c.loc.end.line === line || c.loc.end.line === line - 1 || (c.loc.start.line <= line && c.loc.end.line >= line));
        if (!ok) ctx.report({ node, messageId: "any" });
      },
    };
  },
};

const noTenantFromRequest = {
  meta: { type: "problem", schema: [], messages: { t: "Never read tenant id from request body/query/params; use getTenant() (signed header)." } },
  create(ctx) {
    const isReq = (o) => o && o.type === "Identifier" && /^(body|query|searchParams|params)$/i.test(o.name);
    return {
      MemberExpression(n) {
        if (isReq(n.object) && n.property.type === "Identifier" && /^tenant_?id$/i.test(n.property.name)) ctx.report({ node: n, messageId: "t" });
      },
      CallExpression(n) {
        const c = n.callee;
        if (c.type === "MemberExpression" && isReq(c.object) && c.property.name === "get" && n.arguments[0]?.type === "Literal" && /^tenant_?id$/i.test(String(n.arguments[0].value)))
          ctx.report({ node: n, messageId: "t" });
      },
    };
  },
};

export default {
  meta: { name: "eslint-plugin-wl" },
  rules: { "no-raw-db-client": noRawDbClient, "no-hex-colors": noHexColors, "any-needs-comment": anyNeedsComment, "no-tenant-from-request": noTenantFromRequest },
};
