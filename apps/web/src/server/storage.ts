import {
  S3Client, PutObjectCommand, GetObjectCommand, ListObjectsV2Command, DeleteObjectCommand,
  HeadBucketCommand, CreateBucketCommand, PutBucketPolicyCommand,
} from "@aws-sdk/client-s3";
import { createHash } from "node:crypto";
import sharp from "sharp";
import { env } from "./env";

export type AssetKind = "logo" | "favicon" | "hero" | "font";

const IMAGE_MIMES = ["image/png", "image/jpeg", "image/webp", "image/svg+xml"] as const;
const FONT_MIMES = ["font/woff2", "font/woff"] as const;

interface KindRule { mimes: readonly string[]; maxBytes: number; maxWidth?: number }
export const ASSET_RULES: Record<AssetKind, KindRule> = {
  logo: { mimes: IMAGE_MIMES, maxBytes: 2 * 1024 * 1024, maxWidth: 512 },
  favicon: { mimes: ["image/png", "image/svg+xml", "image/webp"], maxBytes: 512 * 1024, maxWidth: 128 },
  hero: { mimes: IMAGE_MIMES, maxBytes: 8 * 1024 * 1024, maxWidth: 2000 },
  font: { mimes: FONT_MIMES, maxBytes: 1024 * 1024 },
};

export class UploadError extends Error {
  constructor(readonly status: 413 | 415 | 422, message: string) { super(message); }
}

/** Detects the real type from magic bytes; the client-declared type is never trusted. */
export function sniffMime(b: Buffer): string | null {
  if (b.length >= 8 && b.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  if (b.length >= 12 && b.subarray(0, 4).toString() === "RIFF" && b.subarray(8, 12).toString() === "WEBP") return "image/webp";
  if (b.length >= 4 && b.subarray(0, 4).toString() === "wOF2") return "font/woff2";
  if (b.length >= 4 && b.subarray(0, 4).toString() === "wOFF") return "font/woff";
  const head = b.subarray(0, 512).toString("utf8").trimStart();
  if (/^(<\?xml[^>]*>\s*)?(<!--[\s\S]*?-->\s*)*<svg[\s>]/i.test(head)) return "image/svg+xml";
  return null;
}

/** Strips scripts/handlers/foreign refs from SVG so an uploaded logo can't carry XSS. */
export function sanitizeSvg(svg: string): string {
  return svg
    .replace(/<script[\s\S]*?<\/script>/gi, "")
    .replace(/<foreignObject[\s\S]*?<\/foreignObject>/gi, "")
    .replace(/\son[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(/(href|xlink:href)\s*=\s*("\s*javascript:[^"]*"|'\s*javascript:[^']*')/gi, "");
}

export interface ProcessedAsset { body: Buffer; contentType: string; ext: string }

export async function processUpload(kind: AssetKind, data: Buffer): Promise<ProcessedAsset> {
  const rule = ASSET_RULES[kind];
  if (data.length === 0) throw new UploadError(422, "file is empty");
  if (data.length > rule.maxBytes) throw new UploadError(413, `file too large (max ${rule.maxBytes} bytes for ${kind})`);
  const mime = sniffMime(data);
  if (!mime || !rule.mimes.includes(mime)) throw new UploadError(415, `unsupported file type for ${kind}${mime ? `: ${mime}` : ""}`);

  if (mime === "image/svg+xml") return { body: Buffer.from(sanitizeSvg(data.toString("utf8"))), contentType: mime, ext: "svg" };
  if (mime.startsWith("font/")) return { body: data, contentType: mime, ext: mime === "font/woff2" ? "woff2" : "woff" };

  try {
    // Resize for web delivery, strip metadata, re-encode to WebP (favicons stay PNG for browser support).
    const img = sharp(data, { failOn: "error" }).rotate().resize({ width: rule.maxWidth, withoutEnlargement: true });
    if (kind === "favicon") return { body: await img.png().toBuffer(), contentType: "image/png", ext: "png" };
    return { body: await img.webp({ quality: 82 }).toBuffer(), contentType: "image/webp", ext: "webp" };
  } catch {
    throw new UploadError(422, "image could not be decoded");
  }
}

const g = globalThis as unknown as { __wlS3?: S3Client; __wlBucketReady?: Promise<void> };

export function s3(): S3Client {
  return (g.__wlS3 ??= new S3Client({
    region: "us-east-1", endpoint: env.s3Endpoint, forcePathStyle: true,
    credentials: { accessKeyId: env.s3AccessKey, secretAccessKey: env.s3SecretKey },
  }));
}

/** Creates the bucket on first use and allows anonymous GET of tenants/* (CDN origin). Listing stays private. */
export function ensureBucket(): Promise<void> {
  return (g.__wlBucketReady ??= (async () => {
    const Bucket = env.s3Bucket;
    try { await s3().send(new HeadBucketCommand({ Bucket })); } catch { await s3().send(new CreateBucketCommand({ Bucket })); }
    await s3().send(new PutBucketPolicyCommand({
      Bucket,
      Policy: JSON.stringify({
        Version: "2012-10-17",
        Statement: [{ Effect: "Allow", Principal: { AWS: ["*"] }, Action: ["s3:GetObject"], Resource: [`arn:aws:s3:::${Bucket}/tenants/*`] }],
      }),
    })).catch(() => undefined);
  })().catch((e) => { g.__wlBucketReady = undefined; throw e; }));
}

const TENANT_ID_RE = /^[0-9a-f-]{36}$/i;

/** Every tenant key lives under tenants/<tenantId>/. Rejects traversal and foreign prefixes. */
export function tenantPrefix(tenantId: string): string {
  if (!TENANT_ID_RE.test(tenantId)) throw new Error("invalid tenant id");
  return `tenants/${tenantId}/`;
}

export function assertTenantKey(tenantId: string, key: string): string {
  if (!key.startsWith(tenantPrefix(tenantId)) || key.includes("..") || key.includes("//")) {
    throw new UploadError(422, "key does not belong to this tenant");
  }
  return key;
}

export const cdnUrl = (key: string): string => `${env.cdnBaseUrl}/${key}`;

export async function storeAsset(tenantId: string, kind: AssetKind, data: Buffer): Promise<{ key: string; url: string; contentType: string; bytes: number }> {
  const out = await processUpload(kind, data);
  const hash = createHash("sha256").update(out.body).digest("hex").slice(0, 16);
  const key = `${tenantPrefix(tenantId)}${kind}/${hash}.${out.ext}`;
  await ensureBucket();
  await s3().send(new PutObjectCommand({
    Bucket: env.s3Bucket, Key: key, Body: out.body, ContentType: out.contentType,
    CacheControl: "public, max-age=31536000, immutable",
  }));
  return { key, url: cdnUrl(key), contentType: out.contentType, bytes: out.body.length };
}

export async function readAsset(tenantId: string, key: string): Promise<{ body: Buffer; contentType: string | undefined }> {
  assertTenantKey(tenantId, key);
  const r = await s3().send(new GetObjectCommand({ Bucket: env.s3Bucket, Key: key }));
  return { body: Buffer.from(await r.Body!.transformToByteArray()), contentType: r.ContentType };
}

export async function listAssets(tenantId: string): Promise<string[]> {
  await ensureBucket();
  const r = await s3().send(new ListObjectsV2Command({ Bucket: env.s3Bucket, Prefix: tenantPrefix(tenantId) }));
  return (r.Contents ?? []).map((o) => o.Key!).filter(Boolean);
}

export async function deleteAsset(tenantId: string, key: string): Promise<void> {
  assertTenantKey(tenantId, key);
  await s3().send(new DeleteObjectCommand({ Bucket: env.s3Bucket, Key: key }));
}
