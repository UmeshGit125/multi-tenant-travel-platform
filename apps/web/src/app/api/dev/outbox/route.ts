import { requireSuperAdmin } from "@/server/admin-auth";
import { err, handle, json } from "@/server/http";
import { env } from "@/server/env";
import { redis } from "@/server/kv";

export const dynamic = "force-dynamic";

/** Dev/test only: last mails sent by the console transport (invite and sign-in links). */
export const GET = handle(async (req) => {
  if (env.isProd) throw err.notFound();
  await requireSuperAdmin(req, "audit:read");
  const raw = await redis().lrange("mail:outbox", 0, 49);
  return json({ mails: raw.map((r) => JSON.parse(r) as unknown) });
});
