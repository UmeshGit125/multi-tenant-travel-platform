import { z } from "zod";
import { requireSuperAdmin } from "@/server/admin-auth";
import { getDomain, removeDomain } from "@/server/domains";
import { err, handle, json, type Params } from "@/server/http";

export const dynamic = "force-dynamic";
type Ctx = Params<{ id: string; domain: string }>;

function tid(raw: string): string {
  if (!z.string().uuid().safeParse(raw).success) throw err.notFound("tenant not found");
  return raw;
}

export const GET = handle<Ctx>(async (req, { params }) => {
  await requireSuperAdmin(req, "domain:manage");
  const p = await params;
  return json(await getDomain(tid(p.id), decodeURIComponent(p.domain)));
});

export const DELETE = handle<Ctx>(async (req, { params }) => {
  const actor = await requireSuperAdmin(req, "domain:manage");
  const p = await params;
  await removeDomain(actor, tid(p.id), decodeURIComponent(p.domain));
  return json({ ok: true });
});
