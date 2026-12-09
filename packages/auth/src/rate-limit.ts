/** Minimal Redis surface (ioredis satisfies it) so the limiter is testable. */
export interface RateLimitStore {
  incr(key: string): Promise<number>;
  expire(key: string, seconds: number): Promise<unknown>;
  ttl(key: string): Promise<number>;
  get(key: string): Promise<string | null>;
  del(key: string): Promise<unknown>;
}

export interface LimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

export interface LimiterOptions {
  max: number;
  windowSeconds: number;
}

export const LOGIN_LIMIT: LimiterOptions = { max: 5, windowSeconds: 15 * 60 };
export const LOGIN_IP_LIMIT: LimiterOptions = { max: 30, windowSeconds: 15 * 60 };

export const loginKey = (tenantId: string, email: string): string =>
  `rl:login:${tenantId}:${email.trim().toLowerCase()}`;
export const loginIpKey = (tenantId: string, ip: string): string => `rl:loginip:${tenantId}:${ip}`;

/** Read-only check (does not consume an attempt). */
async function openOnError<T>(fn: () => Promise<T>, fallback: T): Promise<T> {
  try { return await fn(); } catch { return fallback; } // limiter fails open if Redis is down
}
const OPEN: LimitResult = { allowed: true, remaining: 1, retryAfterSeconds: 0 };

export function checkLimit(store: RateLimitStore, key: string, opts: LimiterOptions): Promise<LimitResult> {
  return openOnError(() => checkLimitRaw(store, key, opts), OPEN);
}
async function checkLimitRaw(store: RateLimitStore, key: string, opts: LimiterOptions): Promise<LimitResult> {
  const n = Number((await store.get(key)) ?? 0);
  if (n >= opts.max) {
    const ttl = await store.ttl(key);
    return { allowed: false, remaining: 0, retryAfterSeconds: ttl > 0 ? ttl : opts.windowSeconds };
  }
  return { allowed: true, remaining: opts.max - n, retryAfterSeconds: 0 };
}

/** Records one failed attempt; the window starts at the first failure. */
export function recordFailure(store: RateLimitStore, key: string, opts: LimiterOptions): Promise<LimitResult> {
  return openOnError(() => recordFailureRaw(store, key, opts), OPEN);
}
async function recordFailureRaw(store: RateLimitStore, key: string, opts: LimiterOptions): Promise<LimitResult> {
  const n = await store.incr(key);
  if (n === 1) await store.expire(key, opts.windowSeconds);
  if (n >= opts.max) {
    const ttl = await store.ttl(key);
    return { allowed: false, remaining: 0, retryAfterSeconds: ttl > 0 ? ttl : opts.windowSeconds };
  }
  return { allowed: true, remaining: opts.max - n, retryAfterSeconds: 0 };
}

export async function clearLimit(store: RateLimitStore, key: string): Promise<void> {
  await openOnError(async () => { await store.del(key); }, undefined);
}
