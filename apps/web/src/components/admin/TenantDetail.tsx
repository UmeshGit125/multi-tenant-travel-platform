"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Badge, Button, EmptyState, Field, Input, Skeleton, Table, Textarea } from "@wl/ui";
import { api, errMsg } from "@/lib/api";
import type { TenantRow } from "./AdminConsole";

interface Dns { type: string; name: string; value: string }
interface Dom { domain: string; status: string; dnsRecords?: Dns[]; error?: string | null }
const tone = (s: string) => (s === "active" ? "ok" : s === "failed" ? "bad" : "warn");

export function TenantDetail({ adminKey, tenant, onBack, onChanged }: { adminKey: string; tenant: TenantRow; onBack: () => void; onChanged: (t: TenantRow) => void }) {
  return (
    <div className="wl-stack">
      <div className="wl-row"><Button variant="secondary" size="sm" onClick={onBack} data-testid="back-to-tenants">Back to tenants</Button><h2 style={{ margin: 0 }}>{tenant.name}</h2><Badge tone={tone(tenant.status)}>{tenant.status}</Badge></div>
      <Domains adminKey={adminKey} tenant={tenant} />
      <ConfigEditor adminKey={adminKey} tenant={tenant} onChanged={onChanged} />
    </div>
  );
}

function Domains({ adminKey, tenant }: { adminKey: string; tenant: TenantRow }) {
  const [doms, setDoms] = useState<Dom[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [domain, setDomain] = useState("");
  const [fe, setFe] = useState<string | null>(null);
  const base = `/api/admin/tenants/${tenant.id}/domains`;

  const load = useCallback(async () => {
    try { const r = await api<{ domains: Dom[] }>(base, { adminKey }); setDoms(r.domains ?? []); } catch (e) { setErr(errMsg(e)); setDoms((d) => d ?? []); }
  }, [base, adminKey]);
  useEffect(() => { void load(); }, [load]);

  // Poll while anything is still in flight.
  const pending = doms?.some((d) => d.status === "pending_dns" || d.status === "verifying");
  const loadRef = useRef(load); loadRef.current = load;
  useEffect(() => { if (!pending) return; const t = setInterval(() => void loadRef.current(), 3000); return () => clearInterval(t); }, [pending]);

  async function add(e: React.FormEvent) {
    e.preventDefault(); setErr(null); setFe(null);
    if (!/^(?=.{4,253}$)([a-z0-9-]+\.)+[a-z]{2,}$/i.test(domain.trim())) { setFe("Enter a full domain, such as book.partner.com."); return; }
    try { await api(base, { method: "POST", adminKey, json: { domain: domain.trim().toLowerCase() } }); setDomain(""); await load(); } catch (x) { setErr(errMsg(x)); }
  }
  async function remove(d: string) { setErr(null); try { await api(`${base}/${encodeURIComponent(d)}`, { method: "DELETE", adminKey }); await load(); } catch (x) { setErr(errMsg(x)); } }
  async function runPoll() { setErr(null); try { await api("/api/admin/jobs/domains/poll", { method: "POST", adminKey }); await load(); } catch (x) { setErr(errMsg(x)); } }
  async function mockVerify(d: string) { setErr(null); try { await api(`/api/admin/mock/vercel/${encodeURIComponent(d)}/verify`, { method: "POST", adminKey }); await load(); } catch (x) { setErr(errMsg(x)); } }

  return (
    <section aria-labelledby="dom-h" data-testid="domains-section">
      <div className="wl-row" style={{ justifyContent: "space-between" }}><h3 id="dom-h">Domains</h3><Button size="sm" variant="secondary" onClick={() => void runPoll()} data-testid="domain-poll">Check now</Button></div>
      {err && <Alert tone="error" data-testid="domain-error">{err}</Alert>}
      <form onSubmit={add} noValidate className="wl-row" style={{ alignItems: "start" }} data-testid="domain-form">
        <Field id="dom-in" label="Custom domain" error={fe}><Input value={domain} onChange={(e) => setDomain(e.target.value)} data-testid="domain-input" placeholder="book.partner.com" /></Field>
        <div className="wl-field" style={{ alignSelf: "end" }}><Button type="submit" data-testid="domain-add">Add domain</Button></div>
      </form>
      {doms === null ? <Skeleton /> : doms.length === 0 ? <EmptyState title="No custom domains">Add one to start DNS verification.</EmptyState> : doms.map((d) => (
        <div key={d.domain} className="wl-card" style={{ marginBottom: "1rem" }} data-testid="domain-row" data-domain={d.domain}>
          <div className="wl-row" style={{ justifyContent: "space-between" }}>
            <strong>{d.domain}</strong>
            <span className="wl-row"><Badge tone={tone(d.status)} data-testid="domain-status" aria-live="polite">{d.status}</Badge>
              {d.status !== "active" && <Button size="sm" variant="secondary" onClick={() => void mockVerify(d.domain)} data-testid="domain-mock-verify">Mark verified (mock)</Button>}
              <Button size="sm" variant="danger" onClick={() => void remove(d.domain)} data-testid="domain-delete">Delete</Button></span>
          </div>
          {d.error && <p className="wl-error-text">{d.error}</p>}
          {d.status !== "active" && d.dnsRecords && d.dnsRecords.length > 0 && (
            <Table caption={`DNS records for ${d.domain}`}>
              <thead><tr><th>Type</th><th>Name</th><th>Value</th></tr></thead>
              <tbody>{d.dnsRecords.map((r, i) => <tr key={i} data-testid="dns-record"><td>{r.type}</td><td><code>{r.name}</code></td><td><code>{r.value}</code></td></tr>)}</tbody>
            </Table>
          )}
        </div>
      ))}
    </section>
  );
}

function ConfigEditor({ adminKey, tenant, onChanged }: { adminKey: string; tenant: TenantRow; onChanged: (t: TenantRow) => void }) {
  const [text, setText] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  useEffect(() => {
    api<{ tenant?: { config?: { config?: unknown } | null } }>(`/api/admin/tenants/${tenant.id}`, { adminKey })
      .then((r) => { const { version: _v, ...rest } = (r.tenant?.config?.config ?? {}) as Record<string, unknown>; void _v; setText(JSON.stringify(rest, null, 2)); }).catch((e) => { setErr(errMsg(e)); setText(""); });
  }, [tenant.id, adminKey]);
  async function save() {
    setErr(null); setOk(false);
    let parsed: unknown;
    try { parsed = JSON.parse(text ?? ""); if (parsed && typeof parsed === "object") delete (parsed as Record<string, unknown>).version; } catch { setErr("This isn't valid JSON. Fix the syntax and try again."); return; }
    try { await api(`/api/admin/tenants/${tenant.id}`, { method: "PATCH", adminKey, json: { config: parsed } }); setOk(true); } catch (x) { setErr(errMsg(x)); }
  }
  async function setStatus(status: "active" | "suspended") {
    setErr(null);
    try { await api(`/api/admin/tenants/${tenant.id}`, { method: "PATCH", adminKey, json: { status } }); onChanged({ ...tenant, status }); } catch (x) { setErr(errMsg(x)); }
  }
  return (
    <section aria-labelledby="cfg-h" data-testid="config-section">
      <h3 id="cfg-h">Theme and config</h3>
      {err && <Alert tone="error" data-testid="admin-config-error">{err}</Alert>}
      {ok && <Alert tone="success" data-testid="admin-config-saved">Config saved.</Alert>}
      {text === null ? <Skeleton height="10rem" /> : <Field id="cfg-json" label="Tenant config (JSON)" hint="Colors, fonts, modules, markup, SEO and legal text. Changes merge into the current config and are validated on save."><Textarea rows={18} spellCheck={false} value={text} onChange={(e) => setText(e.target.value)} data-testid="admin-config-json" style={{ fontFamily: "ui-monospace,monospace" }} /></Field>}
      <div className="wl-row">
        <Button onClick={() => void save()} data-testid="admin-config-save">Save config</Button>
        {tenant.status === "suspended" ? <Button variant="secondary" onClick={() => void setStatus("active")}>Activate tenant</Button> : <Button variant="danger" onClick={() => void setStatus("suspended")}>Suspend tenant</Button>}
      </div>
    </section>
  );
}
