import NextAuth from "next-auth";
import { headers } from "next/headers";
import { createAuthConfig, type ResolvedTenant } from "@wl/auth";
import type { Role } from "@wl/config";
import { env } from "./env";
import { redis } from "./kv";
import { getTenantId } from "./tenant";
import { requestHost } from "./edge/sign";

async function resolveTenant(req: Request): Promise<ResolvedTenant | null> {
  const tenantId = await getTenantId(req.headers);
  if (!tenantId) return null;
  return { tenantId, host: requestHost(req.headers) };
}

export const { handlers, auth, signIn, signOut } = NextAuth(() =>
  createAuthConfig({
    secret: env.authSecret,
    secureCookies: env.isProd,
    resolveTenant,
    redis: redis(),
  }),
);

export interface AppSession {
  userId: string;
  email: string;
  name: string | null;
  role: Role;
  tenantId: string;
  host: string;
}

/**
 * Current session, only if it is bound to THIS request's tenant and host.
 * A cookie minted on tenant B's host and replayed on tenant A's is rejected here
 * (browsers also never send it: the cookie is host-only).
 */
export async function getSession(): Promise<AppSession | null> {
  const s = await auth();
  const u = s?.user;
  if (!u?.id || !u.tenantId) return null;
  const h = await headers();
  const host = requestHost(h);
  const tenantId = await getTenantId(h);
  if (tenantId) {
    if (u.tenantId !== tenantId || u.host !== host) return null;
  } else if (u.role !== "super_admin" || u.host !== host) {
    return null; // platform host: only a super_admin session minted on this very host
  }
  return { userId: u.id, email: u.email, name: u.name ?? null, role: u.role, tenantId: u.tenantId, host: u.host };
}
