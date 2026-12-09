import { NextResponse, type NextRequest } from "next/server";
import { resolveHost } from "./server/edge/resolve";
import {
  H_REQUEST_ID, H_TENANT_HOST, H_TENANT_ID, H_TENANT_SIG, H_TENANT_SLUG, requestHost, signTenant, stripTenantHeaders,
} from "./server/edge/sign";

/**
 * Edge tenant resolution (MT-1..5). Host -> KV -> tenant; rewrites to /[tenant]/... (URL unchanged).
 * - Client-supplied x-tenant-* / x-request-id are always stripped and re-issued (HMAC-signed).
 * - Unknown/suspended/pending host -> holding page (404/503). Never falls back to another tenant.
 * - KV failure -> last-known-good record from the in-memory cache, otherwise 503.
 */
export const config = { matcher: ["/((?!_next/static|_next/image|favicon\\.ico).*)"] };

const PLATFORM_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);
const PASSTHROUGH_PREFIXES = ["/api/", "/admin"];
const TENANT_FILES = new Set(["/sitemap.xml", "/robots.txt"]);

function holding(status: 404 | 503, title: string, message: string, requestId: string): NextResponse {
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="robots" content="noindex">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${title}</title>
<style>body{font-family:system-ui,sans-serif;display:grid;place-items:center;min-height:100vh;margin:0;background:#f8fafc;color:#0f172a}
main{max-width:420px;padding:32px;text-align:center}h1{font-size:1.4rem}p{color:#475569}</style></head>
<body><main data-holding="${status}"><h1>${title}</h1><p>${message}</p></main></body></html>`;
  return new NextResponse(html, {
    status, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "no-store", "x-request-id": requestId, "x-robots-tag": "noindex" },
  });
}

export async function middleware(req: NextRequest): Promise<NextResponse> {
  const started = Date.now();
  const secret = process.env.TENANT_HEADER_SECRET ?? "";
  const requestId = crypto.randomUUID();
  const { pathname } = req.nextUrl;

  const headers = new Headers(req.headers);
  stripTenantHeaders(headers);
  headers.set(H_REQUEST_ID, requestId);

  // Internal resolver endpoint must never recurse through tenant resolution.
  if (pathname.startsWith("/api/internal/")) {
    return NextResponse.next({ request: { headers } });
  }

  const hostname = requestHost(req.headers);
  const root = (process.env.PLATFORM_ROOT_DOMAIN ?? "platform.localtest.me").toLowerCase();
  if (!secret) return holding(503, "Service unavailable", "This site is temporarily unavailable.", requestId);

  // Platform-level host (marketing / admin console): no tenant context.
  if (hostname === root || PLATFORM_HOSTS.has(hostname)) {
    const res = NextResponse.next({ request: { headers } });
    res.headers.set("x-request-id", requestId);
    return res;
  }

  const result = await resolveHost(hostname, req.nextUrl.origin, secret);
  if (result.kind === "unavailable") return holding(503, "Temporarily unavailable", "We can't load this site right now. Please try again shortly.", requestId);
  if (result.kind === "unknown") return holding(404, "Site not found", "There is no site at this address.", requestId);
  const rec = result.record;
  if (rec.status === "suspended") return holding(503, "Site suspended", "This site is currently unavailable.", requestId);
  if (rec.status !== "active") return holding(503, "Coming soon", "This site is being set up. Please check back soon.", requestId);

  headers.set(H_TENANT_ID, rec.tenantId);
  headers.set(H_TENANT_SLUG, rec.slug);
  headers.set(H_TENANT_HOST, hostname);
  headers.set(H_TENANT_SIG, await signTenant(rec.tenantId, requestId, secret));

  const passthrough =
    PASSTHROUGH_PREFIXES.some((p) => pathname === p || pathname.startsWith(p.endsWith("/") ? p : `${p}/`)) ||
    (/\.[a-z0-9]+$/i.test(pathname) && !TENANT_FILES.has(pathname));

  let res: NextResponse;
  if (passthrough) {
    res = NextResponse.next({ request: { headers } });
  } else {
    const url = req.nextUrl.clone();
    url.pathname = `/${rec.slug}${pathname === "/" ? "" : pathname}`;
    res = NextResponse.rewrite(url, { request: { headers } });
  }
  res.headers.set("x-request-id", requestId);
  res.headers.set("x-tenant-resolve-ms", String(Date.now() - started));
  return res;
}
