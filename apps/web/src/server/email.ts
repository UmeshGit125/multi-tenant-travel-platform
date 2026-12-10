import type { TenantConfig } from "@wl/config";
import { redis } from "./kv";

export interface Mail { to: string; from: string; subject: string; html: string; text: string; tenantId?: string; kind: string }

export interface MailTransport { send(mail: Mail): Promise<void> }

/** Dev transport: logs and keeps the last 100 mails in Redis (`mail:outbox`) for tests/dev. */
export class ConsoleTransport implements MailTransport {
  async send(mail: Mail): Promise<void> {
    // Mail bodies contain one-time links: never log or keep them in production.
    if (process.env.NODE_ENV === "production") { console.log(`[mail] ${mail.kind} -> ${mail.to} | ${mail.subject}`); return; }
    console.log(`[mail] ${mail.kind} -> ${mail.to} | ${mail.subject}\n${mail.text}`);
    try {
      await redis().lpush("mail:outbox", JSON.stringify({ ...mail, at: new Date().toISOString() }));
      await redis().ltrim("mail:outbox", 0, 99);
    } catch { /* outbox is best effort */ }
  }
}

let transport: MailTransport = new ConsoleTransport();
export const setMailTransport = (t: MailTransport): void => { transport = t; };

const esc = (s: string): string => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

interface Brand { name: string; senderName: string; primary: string; text: string; bg: string; fromAddress: string }

export function brandFor(config: TenantConfig, host: string): Brand {
  const senderDomain = config.email.senderDomain ?? host.replace(/:\d+$/, "");
  return {
    name: config.brand.name, senderName: config.email.senderName,
    primary: config.brand.colors.primary, text: config.brand.colors.text, bg: config.brand.colors.bg,
    fromAddress: `"${config.email.senderName}" <no-reply@${senderDomain}>`,
  };
}

function layout(b: Brand, heading: string, body: string, cta?: { label: string; url: string }): string {
  return `<!doctype html><html><body style="margin:0;background:${b.bg};font-family:Arial,sans-serif;color:${b.text}">
<div style="max-width:520px;margin:0 auto;padding:24px"><h2 style="color:${b.primary};margin:0 0 16px">${esc(b.name)}</h2>
<h3>${esc(heading)}</h3><p>${body}</p>
${cta ? `<p><a href="${esc(cta.url)}" style="background:${b.primary};color:#fff;padding:12px 20px;border-radius:6px;text-decoration:none;display:inline-block">${esc(cta.label)}</a></p><p style="font-size:12px">Or open: ${esc(cta.url)}</p>` : ""}
<p style="font-size:12px;opacity:.7">Sent by ${esc(b.senderName)}</p></div></body></html>`;
}

export function inviteEmail(b: Brand, to: string, url: string, role: string, tenantId?: string): Mail {
  const text = `You have been invited to ${b.name} as ${role}. Accept: ${url}`;
  return { kind: "invite", to, from: b.fromAddress, tenantId, subject: `You're invited to ${b.name}`, text,
    html: layout(b, "You're invited", `You have been invited to join ${esc(b.name)} as <b>${esc(role)}</b>.`, { label: "Accept invite", url }) };
}

export function magicLinkEmail(b: Brand, to: string, url: string, tenantId?: string): Mail {
  const text = `Sign in to ${b.name}: ${url} (valid 15 minutes)`;
  return { kind: "magic_link", to, from: b.fromAddress, tenantId, subject: `Your sign-in link for ${b.name}`, text,
    html: layout(b, "Sign in", "Use the button below to sign in. The link works once and expires in 15 minutes.", { label: "Sign in", url }) };
}

export function passwordResetEmail(b: Brand, to: string, url: string, tenantId?: string): Mail {
  const text = `Reset your ${b.name} password: ${url}`;
  return { kind: "password_reset", to, from: b.fromAddress, tenantId, subject: `Reset your ${b.name} password`, text,
    html: layout(b, "Reset your password", "We received a request to reset your password.", { label: "Reset password", url }) };
}

export function domainStatusEmail(b: Brand, to: string, domain: string, ok: boolean, tenantId?: string): Mail {
  const text = ok ? `Your domain ${domain} is live.` : `We could not verify ${domain}. Check your DNS records.`;
  return { kind: ok ? "domain_live" : "domain_failed", to, from: b.fromAddress, tenantId,
    subject: ok ? `${domain} is live` : `${domain} could not be verified`, text, html: layout(b, ok ? "Domain live" : "Domain verification failed", esc(text)) };
}

export async function sendMail(mail: Mail): Promise<void> {
  await transport.send(mail);
}
