import type { NextRequest } from "next/server";
import { checkLimit, clientIp, issueMagicToken, findSessionUser, loginKey, LOGIN_LIMIT, recordFailure } from "@wl/auth";
import { handlers } from "@/server/auth";
import { redis } from "@/server/kv";
import { getTenantId, getTenantConfig } from "@/server/tenant";
import { brandFor, magicLinkEmail, sendMail } from "@/server/email";
import { err, errorResponse, json } from "@/server/http";
import { originOfRequest } from "@/server/tenants";
import { requestHost } from "@/server/edge/sign";

export const dynamic = "force-dynamic";

/** /api/auth/session must not reveal a session minted for another tenant/host (cookie replay). */
export async function GET(req: NextRequest) {
  const res = await handlers.GET(req);
  if (!new URL(req.url).pathname.endsWith("/session")) return res;
  try {
    const data = (await res.clone().json()) as { user?: { tenantId?: string; host?: string; role?: string } } | null;
    if (!data?.user) return res;
    const tenantId = await getTenantId(req.headers);
    const host = requestHost(req.headers);
    const u = data.user;
    const ok = tenantId ? u.tenantId === tenantId && u.host === host : u.role === "super_admin" && u.host === host;
    if (ok) return res;
  } catch { /* fall through: no session */ }
  const out = json(null);
  out.headers.set("cache-control", "no-store");
  return out;
}

async function formField(req: Request, name: string): Promise<string> {
  try {
    const f = await req.clone().formData();
    const v = f.get(name);
    return typeof v === "string" ? v : "";
  } catch { return ""; }
}

/** POST /api/auth/signin/email: request a magic link (single-use, 15 min). Always 200 to avoid user enumeration. */
async function requestMagicLink(req: NextRequest) {
  const tenantId = await getTenantId(req.headers);
  if (!tenantId) return errorResponse(err.notFound("no tenant for this host"));
  const email = (await formField(req, "email")).trim().toLowerCase();
  if (!email || !email.includes("@")) return errorResponse(err.invalid("a valid email is required"));
  const rl = await recordFailure(redis(), `rl:magic:${tenantId}:${email}`, { max: 5, windowSeconds: 15 * 60 });
  const ip = await recordFailure(redis(), `rl:magicip:${tenantId}:${clientIp(req)}`, { max: 20, windowSeconds: 15 * 60 });
  if (!rl.allowed || !ip.allowed) return errorResponse(err.tooMany("too many sign-in link requests", Math.max(rl.retryAfterSeconds, ip.retryAfterSeconds)));
  const user = await findSessionUser(tenantId, email);
  if (user) {
    const token = await issueMagicToken(redis(), tenantId, email);
    const host = requestHost(req.headers);
    const url = `${originOfRequest(req)}/api/auth/magic-link/verify?token=${encodeURIComponent(token)}`;
    const cfg = await getTenantConfig(tenantId);
    await sendMail(magicLinkEmail(brandFor(cfg, host), email, url, tenantId));
  }
  return json({ url: "/login?sent=1" });
}

export async function POST(req: NextRequest) {
  const path = new URL(req.url).pathname;
  if (path.endsWith("/signin/email")) return requestMagicLink(req);
  if (path.endsWith("/callback/credentials")) {
    const tenantId = await getTenantId(req.headers);
    const email = await formField(req, "email");
    if (tenantId && email) {
      const r = await checkLimit(redis(), loginKey(tenantId, email), LOGIN_LIMIT);
      if (!r.allowed) return errorResponse(err.tooMany("too many failed sign-in attempts; try again later", r.retryAfterSeconds));
    }
  }
  return handlers.POST(req);
}
