import { getTenantCtx, getOrigin } from "@/lib/tenant-data";

export const dynamic = "force-dynamic";

export async function GET() {
  const ctx = await getTenantCtx();
  if (!ctx) return new Response("Not found", { status: 404 });
  const origin = await getOrigin();
  const body = `User-agent: *\nAllow: /\nDisallow: /api/\nDisallow: /account\nDisallow: /agency\nDisallow: /login\n\nHost: ${new URL(origin).host}\nSitemap: ${origin}/sitemap.xml\n`;
  return new Response(body, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=300" } });
}
