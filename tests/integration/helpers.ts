// HTTP helpers for API integration tests. Talks to a RUNNING apps/web (started by global-setup) using
// node:http so we control the Host header (tenant resolution is host-based) and never follow redirects.
import http from "node:http";
import { randomUUID } from "node:crypto";
import Redis from "ioredis";

export const PORT = Number(process.env.WEB_PORT ?? 3100);
export const ROOT = process.env.PLATFORM_ROOT_DOMAIN ?? "platform.localtest.me";
export const ACME = `acme.${ROOT}`;
export const GLOBEX = "book.partner-b.localtest.me";
export const ADMIN_KEY = process.env.ADMIN_API_KEY ?? "dev-admin-key";
export const PASSWORD = "Passw0rd!demo";
export const REDIS_URL = process.env.REDIS_URL ?? "redis://localhost:6380";

export interface Res { status: number; headers: http.IncomingHttpHeaders; text: string; json: any; setCookies: string[] } // any: arbitrary JSON bodies

export interface ReqOpts { method?: string; json?: unknown; form?: Record<string, string>; headers?: Record<string, string>; cookie?: string; admin?: boolean | string; multipart?: { field: string; filename: string; type: string; data: Buffer; extra?: Record<string, string> } }

export function request(host: string, path: string, o: ReqOpts = {}): Promise<Res> {
  return new Promise((resolve, reject) => {
    const headers: Record<string, string> = { host: `${host}:${PORT}`, ...o.headers };
    let body: Buffer | undefined;
    if (o.json !== undefined) { body = Buffer.from(JSON.stringify(o.json)); headers["content-type"] = "application/json"; }
    else if (o.form) { body = Buffer.from(new URLSearchParams(o.form).toString()); headers["content-type"] = "application/x-www-form-urlencoded"; }
    else if (o.multipart) {
      const b = "----wl" + randomUUID();
      const m = o.multipart;
      const parts: Buffer[] = [];
      for (const [k, v] of Object.entries(m.extra ?? {})) parts.push(Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="${k}"\r\n\r\n${v}\r\n`));
      parts.push(Buffer.from(`--${b}\r\nContent-Disposition: form-data; name="${m.field}"; filename="${m.filename}"\r\nContent-Type: ${m.type}\r\n\r\n`), m.data, Buffer.from(`\r\n--${b}--\r\n`));
      body = Buffer.concat(parts);
      headers["content-type"] = `multipart/form-data; boundary=${b}`;
    }
    if (body) headers["content-length"] = String(body.length);
    if (o.cookie) headers.cookie = o.cookie;
    if (o.admin) headers.authorization = `Bearer ${o.admin === true ? ADMIN_KEY : o.admin}`;
    const r = http.request({ host: "127.0.0.1", port: PORT, path, method: o.method ?? (body ? "POST" : "GET"), headers }, (res) => {
      const chunks: Buffer[] = [];
      res.on("data", (c) => chunks.push(c));
      res.on("end", () => {
        const text = Buffer.concat(chunks).toString("utf8");
        let json: any = null; // any: arbitrary JSON bodies
        try { json = JSON.parse(text); } catch { /* not json */ }
        resolve({ status: res.statusCode ?? 0, headers: res.headers, text, json, setCookies: [res.headers["set-cookie"] ?? []].flat() });
      });
    });
    r.on("error", reject);
    if (body) r.write(body);
    r.end();
  });
}

const cookiePairs = (setCookies: string[]) => setCookies.map((c) => c.split(";")[0]!).filter((c) => !/=\s*$/.test(c)).join("; ");

/** Credentials sign-in through Auth.js on a given tenant host. Returns the cookie header value + raw Set-Cookie list. */
export async function login(host: string, email: string, password = PASSWORD): Promise<{ cookie: string; res: Res }> {
  const csrf = await request(host, "/api/auth/csrf");
  const jar = cookiePairs(csrf.setCookies);
  const res = await request(host, "/api/auth/callback/credentials", {
    method: "POST", cookie: jar, form: { csrfToken: csrf.json?.csrfToken ?? "", email, password, json: "true" },
  });
  const cookie = [jar, cookiePairs(res.setCookies)].filter(Boolean).join("; ");
  return { cookie, res };
}

export async function loginOk(host: string, email: string, password = PASSWORD): Promise<string> {
  const { cookie, res } = await login(host, email, password);
  if (!/wl_session=[^;]+/.test(cookie)) throw new Error(`login failed for ${email}@${host}: ${res.status} ${res.text.slice(0, 200)}`);
  return cookie;
}

export const asAdmin = (path: string, o: ReqOpts = {}) => request(ACME, path, { ...o, admin: true });

export function redis() { return new Redis(REDIS_URL, { maxRetriesPerRequest: 2 }); }

export const uniq = (p = "t") => `${p}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

/** Create a throwaway tenant via the Admin API. */
export async function createTenant(slugPrefix = "it") {
  const slug = uniq(slugPrefix).toLowerCase();
  const res = await asAdmin("/api/admin/tenants", { json: { name: `Test ${slug}`, slug, adminEmail: `admin@${slug}.test` } });
  return { slug, res, host: `${slug}.${ROOT}`, id: res.json?.tenant?.id as string, adminEmail: `admin@${slug}.test` };
}

/** Tiny valid PNG of given size (no deps). */
import zlib from "node:zlib";
export function makePng(w: number, h: number): Buffer {
  const crcT = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
  const crc = (b: Buffer) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255]! ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (t: string, d: Buffer) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 2;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w * 3; x++) raw[y * (w * 3 + 1) + 1 + x] = (x * 7 + y) & 255;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}

/** Invite tokens are only delivered by email: read the latest invite mail for `to` from the dev outbox. */
export async function inviteTokenFor(to: string): Promise<string> {
  for (let i = 0; i < 15; i++) {
    const r = await asAdmin("/api/dev/outbox");
    const m = ((r.json?.mails ?? []) as { kind: string; to: string; text: string }[]).find((x) => x.kind === "invite" && x.to === to.toLowerCase());
    const t = m && /token=([A-Za-z0-9_-]+)/.exec(m.text)?.[1];
    if (t) return t;
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`no invite mail for ${to}`);
}
