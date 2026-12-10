/** Signed tenant header helpers. WebCrypto only: usable in edge middleware and Node. */
export const H_TENANT_ID = "x-tenant-id";
export const H_TENANT_SIG = "x-tenant-sig";
export const H_TENANT_SLUG = "x-tenant-slug";
export const H_REQUEST_ID = "x-request-id";
export const H_TENANT_HOST = "x-tenant-host";

const enc = new TextEncoder();

function toHex(buf: ArrayBuffer): string {
  return Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
}

/** HMAC-SHA256(tenantId + requestId, secret), hex. */
export async function signTenant(tenantId: string, requestId: string, secret: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return toHex(await crypto.subtle.sign("HMAC", key, enc.encode(tenantId + requestId)));
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let r = 0;
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return r === 0;
}

export async function verifyTenantSig(tenantId: string, requestId: string, sig: string, secret: string): Promise<boolean> {
  if (!tenantId || !requestId || !sig) return false;
  return timingSafeEqual(await signTenant(tenantId, requestId, secret), sig);
}

/** Returns the verified tenant id from headers, or null if absent / forged. */
export async function verifiedTenantId(h: Headers, secret: string): Promise<string | null> {
  const id = h.get(H_TENANT_ID);
  const rid = h.get(H_REQUEST_ID);
  const sig = h.get(H_TENANT_SIG);
  if (!id || !rid || !sig) return null;
  return (await verifyTenantSig(id, rid, sig, secret)) ? id : null;
}

/** Removes every client-suppliable tenant header. */
export function stripTenantHeaders(h: Headers): void {
  for (const k of [...h.keys()]) if (k.toLowerCase().startsWith("x-tenant-")) h.delete(k);
  h.delete(H_REQUEST_ID);
}

/** Host the client really used. X-Forwarded-Host is honoured only behind a trusted proxy (TRUST_PROXY_HEADERS=1 or Vercel). */
/** True only when a trusted proxy (Vercel, or TRUST_PROXY_HEADERS=1) sets x-forwarded-* headers. */
export function trustsProxyHeaders(): boolean {
  return process.env.TRUST_PROXY_HEADERS === "1" || !!process.env.VERCEL;
}

/** Raw host header (port kept). x-forwarded-host is honoured only behind a trusted proxy. */
export function rawRequestHost(h: Headers): string | null {
  return (trustsProxyHeaders() ? h.get("x-forwarded-host") : null) ?? h.get("host");
}

export function requestHost(h: Headers): string {
  return hostnameOf(rawRequestHost(h));
}

export function hostnameOf(hostHeader: string | null | undefined): string {
  return (hostHeader ?? "").split(",")[0]!.trim().toLowerCase().replace(/:\d+$/, "").replace(/\.$/, "");
}
