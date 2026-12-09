import { getTenantCtx, getOrigin } from "@/lib/tenant-data";

export const dynamic = "force-dynamic";

export async function GET() {
  const ctx = await getTenantCtx();
  if (!ctx) return new Response("Not found", { status: 404 });
  const origin = await getOrigin();
  const m = ctx.config.modules;
  const paths = ["/", ...(m.flights ? ["/flights"] : []), ...(m.trains ? ["/trains"] : []), ...(m.planner ? ["/planner"] : []), "/terms", "/privacy"];
  const body = `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${paths.map((p) => `  <url><loc>${origin}${p === "/" ? "/" : p}</loc></url>`).join("\n")}\n</urlset>\n`;
  return new Response(body, { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=300" } });
}
