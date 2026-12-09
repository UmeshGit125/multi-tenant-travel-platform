import { createHash, randomBytes } from "node:crypto";

export const randomToken = (bytes = 32): string => randomBytes(bytes).toString("base64url");
export const sha256 = (s: string): string => createHash("sha256").update(s).digest("hex");

/** Subset of Redis used for single-use magic-link tokens. */
export interface TokenStore {
  set(key: string, value: string, mode: "EX", seconds: number): Promise<unknown>;
  getdel(key: string): Promise<string | null>;
}

const MAGIC_TTL = 15 * 60;

export async function issueMagicToken(store: TokenStore, tenantId: string, email: string): Promise<string> {
  const token = randomToken();
  await store.set(`magic:${sha256(token)}`, JSON.stringify({ tenantId, email: email.toLowerCase() }), "EX", MAGIC_TTL);
  return token;
}

/** Single use: the token is deleted when read. Caller must still check tenantId against the request tenant. */
export async function consumeMagicToken(store: TokenStore, token: string): Promise<{ tenantId: string; email: string } | null> {
  const raw = await store.getdel(`magic:${sha256(token)}`);
  if (!raw) return null;
  try {
    const v = JSON.parse(raw) as { tenantId: string; email: string };
    return v.tenantId && v.email ? v : null;
  } catch {
    return null;
  }
}
