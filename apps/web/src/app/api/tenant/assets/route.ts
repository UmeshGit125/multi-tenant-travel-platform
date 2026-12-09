import { z } from "zod";
import { requireTenantCaller } from "@/server/guards";
import { ApiError, err, handle, json } from "@/server/http";
import { storeAsset, UploadError, type AssetKind } from "@/server/storage";
import { auditTenant } from "@/server/audit";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

const MAX_REQUEST_BYTES = 9 * 1024 * 1024;
const kindSchema = z.enum(["logo", "favicon", "hero", "font"]);

/** Multipart: `file` + `kind` (logo|favicon|hero|font). Stored under tenants/<tenantId>/ only. */
export const POST = handle(async (req) => {
  const { tenantId, session } = await requireTenantCaller(req, "asset:upload");
  const len = Number(req.headers.get("content-length") ?? 0);
  if (len > MAX_REQUEST_BYTES) throw new ApiError(413, "payload_too_large", "upload too large");
  let form: FormData;
  try { form = await req.formData(); } catch { throw err.invalid("expected multipart/form-data"); }
  const file = form.get("file");
  if (!(file instanceof File)) throw err.invalid("file is required");
  const kind: AssetKind = kindSchema.parse(form.get("kind") ?? "logo");
  try {
    const out = await storeAsset(tenantId, kind, Buffer.from(await file.arrayBuffer()));
    await auditTenant(tenantId, { id: session.userId, role: session.role }, "asset.upload", out.key, { kind, bytes: out.bytes });
    return json({ url: out.url, key: out.key, kind, contentType: out.contentType, bytes: out.bytes }, 201);
  } catch (e) {
    if (e instanceof UploadError) throw new ApiError(e.status === 422 ? 422 : e.status, e.status === 413 ? "payload_too_large" : e.status === 415 ? "unsupported_media_type" : "invalid_request", e.message);
    throw e;
  }
});
