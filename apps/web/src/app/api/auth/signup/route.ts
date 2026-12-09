import { z } from "zod";
import { registerTraveler, recordFailure } from "@wl/auth";
import { getTenantId } from "@/server/tenant";
import { redis } from "@/server/kv";
import { clientIpOf } from "@/server/guards";
import { err, handle, json, parseJson } from "@/server/http";

export const dynamic = "force-dynamic";

const body = z.object({ email: z.string().email().max(254), password: z.string().min(1).max(200), name: z.string().min(1).max(120).optional() });

/** Traveler self sign-up into the request's tenant (tenant comes from the signed header only). */
export const POST = handle(async (req) => {
  const tenantId = await getTenantId(req.headers);
  if (!tenantId) throw err.notFound("no tenant for this host");
  const rl = await recordFailure(redis(), `rl:signup:${tenantId}:${clientIpOf(req)}`, { max: 10, windowSeconds: 3600 });
  if (!rl.allowed) throw err.tooMany("too many sign-ups from this address", rl.retryAfterSeconds);
  const input = await parseJson(req, body);
  const user = await registerTraveler(tenantId, input);
  return json({ user: { id: user.id, email: user.email, role: user.role } }, 201);
});
