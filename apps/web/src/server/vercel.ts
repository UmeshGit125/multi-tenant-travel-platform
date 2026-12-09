import type { DomainStatus } from "@wl/config";
import { env } from "./env";
import { redis } from "./kv";

export type DnsRecord = { type: "A" | "CNAME" | "TXT"; name: string; value: string };

export interface DomainCheck {
  status: Exclude<DomainStatus, "pending_dns"> | "pending_dns";
  error?: string;
}

/** Abstraction over the Vercel Domains API so it can be mocked locally. */
export interface VercelDomainsClient {
  addDomain(domain: string): Promise<{ dnsRecords: DnsRecord[] }>;
  /** Checks verification + SSL; the poll job calls this repeatedly. */
  checkDomain(domain: string): Promise<DomainCheck>;
  removeDomain(domain: string): Promise<void>;
}

const isApex = (d: string): boolean => d.split(".").length <= 2;

export function dnsRecordsFor(domain: string): DnsRecord[] {
  return isApex(domain)
    ? [{ type: "A", name: "@", value: "76.76.21.21" }]
    : [{ type: "CNAME", name: domain.split(".")[0]!, value: "cname.vercel-dns.com" }];
}

/**
 * Mock: state lives in Redis (survives hot reload / multiple workers).
 * pending_dns -> verifying on first poll -> active after MOCK_VERCEL_VERIFY_AFTER_POLLS polls,
 * or immediately when verifyNow() is called. Domains whose first label starts with "fail" end `failed`.
 */
export class MockVercelClient implements VercelDomainsClient {
  private key = (d: string) => `mockvercel:${d}`;

  async addDomain(domain: string) {
    await redis().set(this.key(domain), JSON.stringify({ polls: 0, verified: false }));
    return { dnsRecords: dnsRecordsFor(domain) };
  }

  async verifyNow(domain: string): Promise<boolean> {
    const raw = await redis().get(this.key(domain));
    if (!raw) return false;
    const s = JSON.parse(raw) as { polls: number; verified: boolean };
    await redis().set(this.key(domain), JSON.stringify({ ...s, verified: true }));
    return true;
  }

  async checkDomain(domain: string): Promise<DomainCheck> {
    const raw = await redis().get(this.key(domain));
    if (!raw) return { status: "failed", error: "domain not found in project" };
    const s = JSON.parse(raw) as { polls: number; verified: boolean };
    s.polls += 1;
    await redis().set(this.key(domain), JSON.stringify(s));
    if (domain.split(".")[0]!.startsWith("fail")) return { status: "failed", error: "DNS verification failed (mock)" };
    if (s.verified || s.polls >= env.mockVerifyAfterPolls) return { status: "active" };
    return { status: "verifying" };
  }

  async removeDomain(domain: string): Promise<void> {
    await redis().del(this.key(domain));
  }
}

/** Real client for the Vercel REST API (implemented per docs; not exercised against the live API). */
export class RealVercelClient implements VercelDomainsClient {
  private base(path: string): string {
    const q = env.vercelTeamId ? `?teamId=${encodeURIComponent(env.vercelTeamId)}` : "";
    return `https://api.vercel.com${path}${q}`;
  }
  private async call<T>(method: string, path: string, body?: unknown): Promise<{ status: number; data: T }> {
    const res = await fetch(this.base(path), {
      method,
      headers: { authorization: `Bearer ${env.vercelToken}`, "content-type": "application/json" },
      body: body ? JSON.stringify(body) : undefined,
    });
    const text = await res.text();
    return { status: res.status, data: (text ? JSON.parse(text) : {}) as T };
  }

  async addDomain(domain: string) {
    const r = await this.call<{ error?: { code: string; message: string } }>(
      "POST", `/v10/projects/${env.vercelProjectId}/domains`, { name: domain },
    );
    if (r.status >= 400 && r.data.error?.code !== "domain_already_in_use") {
      throw new Error(`vercel addDomain failed: ${r.data.error?.message ?? r.status}`);
    }
    return { dnsRecords: dnsRecordsFor(domain) };
  }

  async checkDomain(domain: string): Promise<DomainCheck> {
    const d = await this.call<{ verified?: boolean; error?: { message: string } }>(
      "GET", `/v9/projects/${env.vercelProjectId}/domains/${encodeURIComponent(domain)}`,
    );
    if (d.status === 404) return { status: "failed", error: "domain not found in project" };
    if (!d.data.verified) {
      await this.call("POST", `/v9/projects/${env.vercelProjectId}/domains/${encodeURIComponent(domain)}/verify`);
      return { status: "verifying" };
    }
    const cfg = await this.call<{ misconfigured?: boolean }>("GET", `/v6/domains/${encodeURIComponent(domain)}/config`);
    return cfg.data.misconfigured ? { status: "verifying" } : { status: "active" };
  }

  async removeDomain(domain: string): Promise<void> {
    await this.call("DELETE", `/v9/projects/${env.vercelProjectId}/domains/${encodeURIComponent(domain)}`);
  }
}

let client: VercelDomainsClient | undefined;
export function vercelClient(): VercelDomainsClient {
  return (client ??= env.vercelMode === "real" ? new RealVercelClient() : new MockVercelClient());
}
export const isMockVercel = (): boolean => env.vercelMode !== "real";
export function mockVercel(): MockVercelClient | null {
  const c = vercelClient();
  return c instanceof MockVercelClient ? c : null;
}
