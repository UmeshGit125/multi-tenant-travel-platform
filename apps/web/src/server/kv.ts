import Redis from "ioredis";
import { hostRecordSchema, type HostRecord } from "@wl/config";
import { env } from "./env";

const g = globalThis as unknown as { __wlRedis?: Redis };

/** Node-only Redis client (local Redis / any Redis URL). Edge code uses edge/resolve.ts instead. */
export function redis(): Redis {
  if (!g.__wlRedis) {
    g.__wlRedis = new Redis(env.redisUrl, { maxRetriesPerRequest: 2, connectTimeout: 2000, commandTimeout: Number(process.env.KV_COMMAND_TIMEOUT_MS ?? (env.isProd ? 3000 : 5500)),
      retryStrategy: (n) => Math.min(n * 100, 1000), reconnectOnError: () => true });
    g.__wlRedis.on("error", () => { /* surfaced per-command; avoid unhandled 'error' events */ });
  }
  return g.__wlRedis;
}

export const hostKey = (hostname: string): string => `host:${hostname.toLowerCase()}`;
export const configKey = (tenantId: string): string => `tenantcfg:${tenantId}`;
export const metaKey = (tenantId: string): string => `tenantmeta:${tenantId}`;

export async function getHostRecord(hostname: string): Promise<HostRecord | null> {
  const raw = await redis().get(hostKey(hostname));
  if (!raw) return null;
  const parsed = hostRecordSchema.safeParse(JSON.parse(raw));
  return parsed.success ? parsed.data : null;
}

export async function setHostRecord(hostname: string, rec: HostRecord): Promise<void> {
  await redis().set(hostKey(hostname), JSON.stringify(rec));
}

export async function deleteHostRecord(hostname: string): Promise<void> {
  await redis().del(hostKey(hostname));
}
