import { timingSafeEqual } from "node:crypto";
import { env } from "@/server/env";
import { getHostRecord } from "@/server/kv";
import { ApiError, err, handle, json } from "@/server/http";

export const dynamic = "force-dynamic";

/** Node-side host lookup for the edge middleware when KV isn't reachable over REST (local Redis). */
export const GET = handle(async (req) => {
  const given = req.headers.get("x-internal-secret") ?? "";
  const expected = env.tenantHeaderSecret;
  if (given.length !== expected.length || !timingSafeEqual(Buffer.from(given), Buffer.from(expected))) throw err.notFound();
  const host = new URL(req.url).searchParams.get("h") ?? "";
  if (!host) throw err.invalid("h is required");
  try {
    return json({ record: await getHostRecord(host) });
  } catch {
    throw new ApiError(503, "kv_unavailable", "host map unavailable");
  }
});
