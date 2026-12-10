import { headers, cookies } from "next/headers";
import { cache } from "react";
import type { TenantConfig } from "@wl/config";
import { getTenant, getTenantConfig } from "@/server/tenant";
import { getSession } from "@/server/session";
import { rawRequestHost, trustsProxyHeaders } from "@/server/edge/sign";

/**
 * Frontend adapter over the backend's server helpers. Kept in one place so the
 * rest of the UI doesn't care how tenant data is resolved.
 */
export interface TenantCtx {
  tenant: { id: string; slug: string; status: string };
  config: TenantConfig;
}

export async function getHost(): Promise<string> {
  const h = await headers();
  return (rawRequestHost(h) ?? "localhost").split(",")[0]!.trim();
}

export async function getOrigin(): Promise<string> {
  const h = await headers();
  const host = await getHost();
  const proto = (trustsProxyHeaders() ? h.get("x-forwarded-proto") : null) ?? (/^(localhost|127\.|.*localtest\.me)/.test(host) ? "http" : "https");
  return `${proto}://${host}`;
}

export interface SessionInfo { userId?: string; email?: string; name?: string; role?: string; tenantId?: string }

export async function getSessionInfo(): Promise<SessionInfo | null> {
  const s = await getSession();
  return s ? { userId: s.userId, email: s.email, name: s.name ?? undefined, role: s.role, tenantId: s.tenantId } : null;
}

/** Server-side call to our own API with the visitor's cookies (role check happens in the API). */
export async function serverApi<T>(path: string): Promise<{ ok: boolean; status: number; data: T | null }> {
  const origin = await getOrigin();
  const ck = (await cookies()).toString();
  const res = await fetch(`${origin}${path}`, { headers: { cookie: ck }, cache: "no-store" });
  let data: T | null = null;
  try { data = (await res.json()) as T; } catch { /* empty */ }
  return { ok: res.ok, status: res.status, data };
}

export const getTenantCtx = cache(async (): Promise<TenantCtx | null> => {
  const t = await getTenant();
  if (!t || t.status !== "active") return null;
  const config = await getTenantConfig(t.id);
  return { tenant: { id: t.id, slug: t.slug, status: t.status }, config };
});
