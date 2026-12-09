// OB-2/OB-3: asset upload, per-tenant path, resize, type/size checks, cross-tenant list/read blocked.
import { describe, it, expect, beforeAll } from "vitest";
import { request, ACME, GLOBEX, loginOk, makePng } from "./helpers";
import { ListObjectsV2Command, S3Client } from "@aws-sdk/client-s3";
import sharp from "sharp";

const s3 = new S3Client({ region: "us-east-1", endpoint: process.env.S3_ENDPOINT ?? "http://localhost:9100", forcePathStyle: true, credentials: { accessKeyId: process.env.S3_ACCESS_KEY ?? "minio", secretAccessKey: process.env.S3_SECRET_KEY ?? "minio12345" } });
const BUCKET = process.env.S3_BUCKET ?? "wl-assets";
let adminA: string, adminB: string, agentA: string, travA: string, tenantA = "", tenantB = "";

const upload = (cookie: string | undefined, data: Buffer, type = "image/png", kind = "logo", name = "logo.png", host = ACME) =>
  request(host, "/api/tenant/assets", { cookie, multipart: { field: "file", filename: name, type, data, extra: { kind } } });

beforeAll(async () => {
  adminA = await loginOk(ACME, "agency_admin@acme.test"); adminB = await loginOk(GLOBEX, "agency_admin@globex.test");
  agentA = await loginOk(ACME, "agent@acme.test"); travA = await loginOk(ACME, "traveler@acme.test");
  tenantA = (await request(ACME, "/api/health")).json.tenantId; tenantB = (await request(GLOBEX, "/api/health")).json.tenantId;
});

describe("POST /api/tenant/assets", () => {
  it("401 unauthenticated, 403 agent/traveler", async () => {
    expect((await upload(undefined, makePng(8, 8))).status).toBe(401);
    expect((await upload(agentA, makePng(8, 8))).status).toBe(403);
    expect((await upload(travA, makePng(8, 8))).status).toBe(403);
  });
  it("stores under tenants/<tenantId>/ and returns a CDN URL that serves the image", async () => {
    const r = await upload(adminA, makePng(1200, 300));
    expect(r.status).toBe(201);
    const url: string = r.json.url ?? r.json.asset?.url;
    expect(url).toContain(`/tenants/${tenantA}/`);
    expect(url).not.toContain(tenantB);
    const served = await fetch(url);
    expect(served.status).toBe(200);
    expect(served.headers.get("content-type")).toMatch(/image\//);
    const meta = await sharp(Buffer.from(await served.arrayBuffer())).metadata();
    expect(meta.width).toBeLessThanOrEqual(512); // OB-3 resize for web delivery
  });
  it("object really lives under the tenant prefix in the bucket", async () => {
    const l = await s3.send(new ListObjectsV2Command({ Bucket: BUCKET, Prefix: `tenants/${tenantA}/` }));
    expect((l.Contents ?? []).length).toBeGreaterThan(0);
  });
  it("rejects wrong type (html disguised as png) with 415", async () => {
    expect((await upload(adminA, Buffer.from("<html><script>1</script></html>"), "image/png")).status).toBe(415);
  });
  it("rejects oversize with 413 (logo > 2MB)", async () => {
    const big = Buffer.concat([makePng(8, 8), Buffer.alloc(2 * 1024 * 1024 + 10)]);
    expect((await upload(adminA, big)).status).toBe(413);
  });
  it("rejects empty file and missing file with 422", async () => {
    expect((await upload(adminA, Buffer.alloc(0))).status).toBe(422);
    expect((await request(ACME, "/api/tenant/assets", { cookie: adminA, json: {} })).status).toBeGreaterThanOrEqual(400);
  });
  it("path traversal in filename / kind cannot escape the tenant prefix", async () => {
    const r = await upload(adminA, makePng(8, 8), "image/png", "logo", `../../${tenantB}/pwn.png`);
    if (r.status === 201) expect(JSON.stringify(r.json)).not.toContain(tenantB);
    const k = await upload(adminA, makePng(8, 8), "image/png", `../${tenantB}`);
    expect(k.status).toBe(422);
  });
  it("tenant_id in the form body is ignored (stored under the host's tenant)", async () => {
    const r = await request(ACME, "/api/tenant/assets", { cookie: adminA, multipart: { field: "file", filename: "l.png", type: "image/png", data: makePng(8, 8), extra: { kind: "logo", tenantId: tenantB } } });
    expect(r.status).toBe(201);
    expect(JSON.stringify(r.json)).not.toContain(tenantB);
  });
  it("Acme admin cookie on Globex host cannot upload to Globex", async () => {
    const r = await upload(adminA, makePng(8, 8), "image/png", "logo", "l.png", GLOBEX);
    expect([401, 403]).toContain(r.status);
  });
  it("tenant B's own upload lands under B's prefix only", async () => {
    const r = await upload(adminB, makePng(8, 8), "image/png", "logo", "l.png", GLOBEX);
    expect(r.status).toBe(201);
    expect(JSON.stringify(r.json)).toContain(`/tenants/${tenantB}/`);
  });
});

describe("cross-tenant list/read blocked", () => {
  it("anonymous listing of the bucket / other tenant prefix is denied", async () => {
    const base = process.env.CDN_BASE_URL ?? "http://localhost:9100/wl-assets";
    const list = await fetch(`${base}?list-type=2&prefix=tenants/${tenantB}/`);
    expect([401, 403, 404]).toContain(list.status);
    const root = await fetch(`${base}/`);
    expect([401, 403, 404]).toContain(root.status);
  });
  it("assets API offers no way for A to list or read B's files", async () => {
    for (const p of [`/api/tenant/assets?prefix=tenants/${tenantB}/`, `/api/tenant/assets?tenantId=${tenantB}`, `/api/tenant/assets?key=tenants/${tenantB}/logo/x.webp`]) {
      const r = await request(ACME, p, { cookie: adminA });
      expect(r.text).not.toContain(tenantB);
      expect(r.status).toBeLessThan(500);
    }
  });
});
