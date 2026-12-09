import { requireSuperAdmin } from "@/server/admin-auth";
import { mockVerifyDomain } from "@/server/domains";
import { handle, json, type Params } from "@/server/http";

export const dynamic = "force-dynamic";

/** Mock Vercel only: simulates the partner's DNS becoming valid. */
export const POST = handle<Params<{ domain: string }>>(async (req, { params }) => {
  await requireSuperAdmin(req, "domain:manage");
  return json(await mockVerifyDomain(decodeURIComponent((await params).domain)));
});
