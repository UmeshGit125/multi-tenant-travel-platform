import { hostRecordSchema, type HostRecord } from "@wl/config";

/**
 * Edge-safe host -> tenant resolution. No Node APIs.
 *  - Upstash/Vercel KV REST when KV_REST_API_URL + KV_REST_API_TOKEN are set (production on the edge).
 *  - Otherwise (local Redis over TCP, which the edge runtime can't open) asks the Node route
 *    /api/internal/host, authenticated with TENANT_HEADER_SECRET.
 * A tiny in-memory cache absorbs bursts; on KV failure the last known record is served (never
 * another tenant's). Unknown hosts are negatively cached briefly.
 */
const FRESH_MS = 5_000;
const STALE_MS = 60 * 60 * 1000;

interface Entry { rec: HostRecord | null; at: number }
const g = globalThis as unknown as { __wlHostMem?: Map<string, Entry> };
const mem = (g.__wlHostMem ??= new Map<string, Entry>());

export type ResolveResult =
  | { kind: "found"; record: HostRecord }
  | { kind: "unknown" }
  | { kind: "unavailable" };

function parseRecord(raw: unknown): HostRecord | null {
  if (!raw) return null;
  let v: unknown = raw;
  if (typeof raw === "string") { try { v = JSON.parse(raw); } catch { return null; } }
  const p = hostRecordSchema.safeParse(v);
  return p.success ? p.data : null;
}

async function fetchRecord(hostname: string, origin: string, secret: string): Promise<HostRecord | null> {
  const kvUrl = process.env.KV_REST_API_URL;
  const kvToken = process.env.KV_REST_API_TOKEN;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), process.env.NODE_ENV === "production" ? 1500 : 15000);
  try {
    if (kvUrl && kvToken) {
      const res = await fetch(`${kvUrl.replace(/\/$/, "")}/get/${encodeURIComponent(`host:${hostname}`)}`, {
        headers: { authorization: `Bearer ${kvToken}` }, signal: ctl.signal, cache: "no-store",
      });
      if (!res.ok) throw new Error(`kv ${res.status}`);
      const j = (await res.json()) as { result?: unknown };
      return parseRecord(j.result);
    }
    const res = await fetch(`${origin}/api/internal/host?h=${encodeURIComponent(hostname)}`, {
      headers: { "x-internal-secret": secret }, signal: ctl.signal, cache: "no-store",
    });
    if (!res.ok) throw new Error(`resolver ${res.status}`);
    const j = (await res.json()) as { record?: unknown };
    return parseRecord(j.record);
  } finally {
    clearTimeout(timer);
  }
}

export async function resolveHost(hostname: string, origin: string, secret: string): Promise<ResolveResult> {
  const now = Date.now();
  const hit = mem.get(hostname);
  if (hit && now - hit.at < FRESH_MS) return hit.rec ? { kind: "found", record: hit.rec } : { kind: "unknown" };
  try {
    const rec = await fetchRecord(hostname, origin, secret);
    mem.set(hostname, { rec, at: now });
    if (mem.size > 5000) mem.delete(mem.keys().next().value as string);
    return rec ? { kind: "found", record: rec } : { kind: "unknown" };
  } catch {
    if (hit && hit.rec && now - hit.at < STALE_MS) return { kind: "found", record: hit.rec }; // KV down: last known good
    return { kind: "unavailable" };
  }
}
