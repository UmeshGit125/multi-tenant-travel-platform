import { z } from "zod";
import { requireSuperAdmin } from "@/server/admin-auth";
import { addDomain, listDomains } from "@/server/domains";
import { err, handle, json, parseJson, type Params } from "@/server/http";

export const dynamic = "force-dynamic";
type Ctx = Params<{ id: string }>;

function tid(raw: string): string {
  if (!z.string().uuid().safeParse(raw).success) throw err.notFound("tenant not found");
  return raw;
}

export const POST = handle<Ctx>(async (req, { params }) => {
  const actor = await requireSuperAdmin(req, "domain:manage");
  const { domain } = await parseJson(req, z.object({ domain: z.string().min(3).max(253) }));
  const d = await addDomain(actor, tid((await params).id), domain);
  return json({ domain: d.domain, status: d.status, dnsRecords: d.dnsRecords }, 201);
});

export const GET = handle<Ctx>(async (req, { params }) => {
  await requireSuperAdmin(req, "domain:manage");
  return json({ domains: await listDomains(tid((await params).id)) });
});
