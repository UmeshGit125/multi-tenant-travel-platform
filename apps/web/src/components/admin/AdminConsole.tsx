"use client";
import { useCallback, useEffect, useState } from "react";
import { Alert, Badge, Button, Container, EmptyState, Field, Input, Skeleton, Table, Tabs } from "@wl/ui";
import { api, errMsg } from "@/lib/api";
import { TenantDetail } from "./TenantDetail";

export interface TenantRow { id: string; slug: string; name: string; status: string; subdomain?: string; domains?: { domain: string; status: string }[] }
const KEY = "wl_admin_key";

export function AdminConsole() {
  const [key, setKey] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => { setKey(sessionStorage.getItem(KEY)); setReady(true); }, []);
  if (!ready) return <Container style={{ paddingBlock: "2rem" }}><Skeleton /></Container>;
  if (!key) return <KeyGate onKey={(k) => { sessionStorage.setItem(KEY, k); setKey(k); }} />;
  return <Console adminKey={key} onSignOut={() => { sessionStorage.removeItem(KEY); setKey(null); }} />;
}

function KeyGate({ onKey }: { onKey: (k: string) => void }) {
  const [v, setV] = useState("");
  const [err, setErr] = useState<string | null>(null);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setErr(null);
    try { await api("/api/admin/tenants", { adminKey: v }); onKey(v); }
    catch (x) { setErr(errMsg(x)); }
  }
  return (
    <Container style={{ paddingBlock: "4rem", maxWidth: "28rem" }}>
      <h1>Platform admin</h1>
      <form onSubmit={submit} data-testid="admin-login-form" noValidate>
        {err && <Alert tone="error" data-testid="admin-login-error">{err}</Alert>}
        <Field id="adm-key" label="Admin API key" hint="Kept in this browser tab only."><Input type="password" autoComplete="off" value={v} onChange={(e) => setV(e.target.value)} data-testid="admin-key" /></Field>
        <Button type="submit" data-testid="admin-login-submit">Open console</Button>
      </form>
    </Container>
  );
}

function Console({ adminKey, onSignOut }: { adminKey: string; onSignOut: () => void }) {
  const [tab, setTab] = useState("tenants");
  const [selected, setSelected] = useState<TenantRow | null>(null);
  return (
    <Container style={{ paddingBlock: "2rem" }} data-testid="admin-console">
      <div className="wl-row" style={{ justifyContent: "space-between" }}><h1>Platform admin</h1><Button variant="secondary" onClick={onSignOut} data-testid="admin-signout">Lock console</Button></div>
      <Tabs label="Admin sections" value={tab} onChange={(t) => { setTab(t); setSelected(null); }} tabs={[{ id: "tenants", label: "Tenants" }, { id: "audit", label: "Audit log" }]} />
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === "tenants" && (selected ? <TenantDetail adminKey={adminKey} tenant={selected} onBack={() => setSelected(null)} onChanged={setSelected} /> : <Tenants adminKey={adminKey} onOpen={setSelected} />)}
        {tab === "audit" && <Audit adminKey={adminKey} />}
      </div>
    </Container>
  );
}

function statusTone(s: string) { return s === "active" ? "ok" : s === "suspended" || s === "failed" ? "bad" : "warn"; }

function Tenants({ adminKey, onOpen }: { adminKey: string; onOpen: (t: TenantRow) => void }) {
  const [rows, setRows] = useState<TenantRow[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [f, setF] = useState({ name: "", slug: "", adminEmail: "" });
  const [fe, setFe] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try { const r = await api<{ tenants: TenantRow[] }>("/api/admin/tenants", { adminKey }); setRows(r.tenants ?? []); setErr(null); }
    catch (e) { setErr(errMsg(e)); setRows([]); }
  }, [adminKey]);
  useEffect(() => { void load(); }, [load]);

  async function create(e: React.FormEvent) {
    e.preventDefault(); setOk(null); setErr(null);
    const l: Record<string, string> = {};
    if (!f.name.trim()) l.name = "Enter the partner's name.";
    if (!/^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/.test(f.slug)) l.slug = "Use 3 to 40 lowercase letters, numbers or hyphens.";
    if (!f.adminEmail.includes("@")) l.adminEmail = "Enter the first admin's email.";
    setFe(l); if (Object.keys(l).length) return;
    setBusy(true);
    try {
      const r = await api<{ subdomain?: string | { host?: string; domain?: string }; inviteToken?: string }>("/api/admin/tenants", { method: "POST", adminKey, json: f });
      const sub = typeof r.subdomain === "string" ? r.subdomain : (r.subdomain?.domain ?? r.subdomain?.host);
      setOk(`Created ${f.name}${sub ? ` at ${sub}` : ""}.${r.inviteToken ? ` Admin invite token: ${r.inviteToken}` : ""}`);
      setF({ name: "", slug: "", adminEmail: "" }); void load();
    } catch (x) { setErr(errMsg(x)); }
    setBusy(false);
  }

  async function setStatus(t: TenantRow, status: "active" | "suspended") {
    setErr(null);
    try { await api(`/api/admin/tenants/${t.id}`, { method: "PATCH", adminKey, json: { status } }); void load(); } catch (x) { setErr(errMsg(x)); }
  }

  return (
    <div className="wl-stack">
      {err && <Alert tone="error" data-testid="admin-error">{err}</Alert>}
      <section aria-labelledby="new-t">
        <h2 id="new-t">Onboard a partner</h2>
        {ok && <Alert tone="success" data-testid="tenant-created">{ok}</Alert>}
        <form onSubmit={create} noValidate data-testid="tenant-create-form" className="wl-grid" style={{ alignItems: "start" }}>
          <Field id="t-name" label="Partner name" error={fe.name}><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} data-testid="tenant-name" /></Field>
          <Field id="t-slug" label="Subdomain slug" error={fe.slug}><Input value={f.slug} onChange={(e) => setF({ ...f, slug: e.target.value.toLowerCase() })} data-testid="tenant-slug" /></Field>
          <Field id="t-email" label="First admin email" error={fe.adminEmail}><Input type="email" value={f.adminEmail} onChange={(e) => setF({ ...f, adminEmail: e.target.value })} data-testid="tenant-admin-email" /></Field>
          <div className="wl-field" style={{ alignSelf: "end" }}><Button type="submit" disabled={busy} data-testid="tenant-create-submit">{busy ? "Creating..." : "Create tenant"}</Button></div>
        </form>
      </section>
      <section aria-labelledby="all-t">
        <h2 id="all-t">Tenants</h2>
        {rows === null ? <Skeleton /> : rows.length === 0 ? <EmptyState title="No tenants yet">Create the first partner above.</EmptyState> : (
          <Table caption="Tenants">
            <thead><tr><th>Name</th><th>Slug</th><th>Domains</th><th>Status</th><th><span className="wl-sr">Actions</span></th></tr></thead>
            <tbody>{rows.map((t) => (
              <tr key={t.id} data-testid="tenant-row" data-slug={t.slug}>
                <td>{t.name}</td><td><code>{t.slug}</code></td><td>{(t.domains ?? []).map((d) => d.domain).join(", ")}</td><td><Badge tone={statusTone(t.status)} data-testid="tenant-status">{t.status}</Badge></td>
                <td className="wl-row">
                  <Button size="sm" variant="secondary" onClick={() => onOpen(t)} data-testid="tenant-open">Manage</Button>
                  {t.status === "suspended" ? <Button size="sm" onClick={() => void setStatus(t, "active")} data-testid="tenant-activate">Activate</Button> : <Button size="sm" variant="danger" onClick={() => void setStatus(t, "suspended")} data-testid="tenant-suspend">Suspend</Button>}
                </td>
              </tr>))}</tbody>
          </Table>
        )}
      </section>
    </div>
  );
}

interface LogRow { id?: string; at?: string; createdAt?: string; actor?: string; action: string; tenantId?: string | null; target?: string | null }
function Audit({ adminKey }: { adminKey: string }) {
  const [rows, setRows] = useState<LogRow[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const load = useCallback(() => {
    api<{ logs?: LogRow[]; auditLogs?: LogRow[]; items?: LogRow[] }>("/api/admin/audit-logs", { adminKey })
      .then((r) => { setRows(r.logs ?? r.auditLogs ?? r.items ?? []); setErr(null); }).catch((e) => { setErr(errMsg(e)); setRows([]); });
  }, [adminKey]);
  useEffect(load, [load]);
  return (
    <div data-testid="audit-view">
      <div className="wl-row" style={{ justifyContent: "space-between" }}><h2>Audit log</h2><Button variant="secondary" size="sm" onClick={load}>Refresh</Button></div>
      {err && <Alert tone="error">{err}</Alert>}
      {rows === null ? <Skeleton /> : rows.length === 0 ? <EmptyState title="No audit entries">Admin actions will be recorded here.</EmptyState> : (
        <Table caption="Audit log"><thead><tr><th>Time</th><th>Actor</th><th>Action</th><th>Target</th></tr></thead>
          <tbody>{rows.map((r, i) => <tr key={r.id ?? i} data-testid="audit-row"><td>{r.createdAt ?? r.at}</td><td>{r.actor}</td><td><code>{r.action}</code></td><td>{r.target ?? r.tenantId ?? ""}</td></tr>)}</tbody></Table>
      )}
    </div>
  );
}
