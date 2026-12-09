import { timingSafeEqual } from "node:crypto";
import { requireSuperAdmin } from "@/server/admin-auth";
import { pollDomainsOnce } from "@/server/domains";
import { handle, json } from "@/server/http";

export const dynamic = "force-dynamic";

/** One poll cycle. Called by cron (Vercel Cron sends `Authorization: Bearer $CRON_SECRET`) or a Super Admin. */
export const POST = handle(async (req) => {
  const cron = process.env.CRON_SECRET;
  const given = req.headers.get("authorization")?.replace(/^Bearer /, "") ?? "";
  const cronOk = !!cron && given.length === cron.length && timingSafeEqual(Buffer.from(given), Buffer.from(cron));
  if (!cronOk) await requireSuperAdmin(req, "domain:manage");
  return json(await pollDomainsOnce());
});
