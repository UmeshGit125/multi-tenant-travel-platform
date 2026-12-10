"use client";
import { useCallback, useEffect, useState } from "react";
import { Alert, Badge, Button, Card, Container, EmptyState, Field, Input, Select, SideNav, Skeleton, Stat, Switch, Table } from "@wl/ui";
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
    <Container className="wl-narrow wl-auth">
      <Card>
      <h1>Platform admin</h1>
      <p className="wl-muted">Enter the admin key to manage partner sites.</p>
      <form onSubmit={submit} data-testid="admin-login-form" noValidate>
        {err && <Alert tone="error" data-testid="admin-login-error">{err}</Alert>}
        <Field id="adm-key" label="Admin API key" hint="Kept in this browser tab only."><Input type="password" autoComplete="off" value={v} onChange={(e) => setV(e.target.value)} data-testid="admin-key" /></Field>
        <Button type="submit" block data-testid="admin-login-submit">Open console</Button>
      </form>
      </Card>
    </Container>
  );
}

function Console({ adminKey, onSignOut }: { adminKey: string; onSignOut: () => void }) {
  const [tab, setTab] = useState("tenants");
  const [selected, setSelected] = useState<TenantRow | null>(null);
  return (
    <div data-testid="admin-console">
      <div className="wl-adminbar"><Container className="wl-adminbar__inner"><strong>Platform admin</strong><Button variant="secondary" size="sm" onClick={onSignOut} data-testid="admin-signout">Lock console</Button></Container></div>
      <Container className="wl-page">
        <div className="wl-admin">
          <SideNav label="Admin sections" value={tab} onChange={(t) => { setTab(t); setSelected(null); }} items={[{ id: "tenants", label: "Tenants" }, { id: "audit", label: "Audit log" }]} />
          <div id={`panel-${tab}`} style={{ minWidth: 0 }}>
            {tab === "tenants" && (selected ? <TenantDetail adminKey={adminKey} tenant={selected} onBack={() => setSelected(null)} onChanged={setSelected} /> : <Tenants adminKey={adminKey} onOpen={setSelected} />)}
            {tab === "audit" && <Audit adminKey={adminKey} />}
          </div>
        </div>
      </Container>
    </div>
  );
}

export function statusTone(s: string) { return s === "active" ? "ok" : s === "suspended" || s === "failed" ? "bad" : "warn"; }
const PAGE = 25;

function Tenants({ adminKey, onOpen }: { adminKey: string; onOpen: (t: TenantRow) => void }) {
  const [rows, setRows] = useState<TenantRow[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [f, setF] = useState({ name: "", slug: "", adminEmail: "" });
  const [fe, setFe] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [q, setQ] = useState("");
  const [limit, setLimit] = useState(PAGE);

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
      const r = await api<{ subdomain?: string | { host?: string; domain?: string }; }>("/api/admin/tenants", { method: "POST", adminKey, json: f });
      const sub = typeof r.subdomain === "string" ? r.subdomain : (r.subdomain?.domain ?? r.subdomain?.host);
      setOk(`Created ${f.name}${sub ? ` at ${sub}` : ""}. An invite was emailed to ${f.adminEmail}.`);
      setF({ name: "", slug: "", adminEmail: "" }); void load();
    } catch (x) { setErr(errMsg(x)); }
    setBusy(false);
  }

  async function setStatus(t: TenantRow, status: "active" | "suspended") {
    setErr(null);
    try { await api(`/api/admin/tenants/${t.id}`, { method: "PATCH", adminKey, json: { status } }); void load(); } catch (x) { setErr(errMsg(x)); }
  }

  const all = rows ?? [];
  const pendingDomains = all.reduce((n, t) => n + (t.domains ?? []).filter((d) => d.status === "pending_dns" || d.status === "verifying").length, 0);
  const needle = q.trim().toLowerCase();
  const filtered = needle ? all.filter((t) => t.name.toLowerCase().includes(needle) || t.slug.toLowerCase().includes(needle) || (t.domains ?? []).some((d) => d.domain.toLowerCase().includes(needle))) : all;
  const shown = filtered.slice(0, limit);

  return (
    <div className="wl-stack">
      {err && <Alert tone="error" data-testid="admin-error">{err}</Alert>}
      <div className="wl-kpis" data-testid="kpi-cards" aria-label="Tenant totals" role="group">
        <Stat label="Total tenants" value={rows ? all.length : "-"} data-testid="kpi-total" />
        <Stat label="Active tenants" value={rows ? all.filter((t) => t.status === "active").length : "-"} data-testid="kpi-active" />
        <Stat label="Suspended tenants" value={rows ? all.filter((t) => t.status === "suspended").length : "-"} data-testid="kpi-suspended" />
        <Stat label="Domains pending" value={rows ? pendingDomains : "-"} hint="DNS or verifying" data-testid="kpi-pending" />
      </div>
      <section className="wl-card" aria-labelledby="new-t">
        <h2 id="new-t">Onboard a partner</h2>
        {ok && <Alert tone="success" data-testid="tenant-created">{ok}</Alert>}
        <form onSubmit={create} noValidate data-testid="tenant-create-form" className="wl-toolbar" style={{ alignItems: "start" }}>
          <Field id="t-name" label="Partner name" error={fe.name}><Input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} data-testid="tenant-name" /></Field>
          <Field id="t-slug" label="Subdomain slug" error={fe.slug}><Input value={f.slug} onChange={(e) => setF({ ...f, slug: e.target.value.toLowerCase() })} data-testid="tenant-slug" /></Field>
          <Field id="t-email" label="First admin email" error={fe.adminEmail}><Input type="email" value={f.adminEmail} onChange={(e) => setF({ ...f, adminEmail: e.target.value })} data-testid="tenant-admin-email" /></Field>
          <div className="wl-field" style={{ alignSelf: "end", marginBottom: 0 }}><Button type="submit" disabled={busy} data-testid="tenant-create-submit">{busy ? "Creating..." : "Create tenant"}</Button></div>
        </form>
      </section>
      <section aria-labelledby="all-t">
        <div className="wl-panel-title">
          <h2 id="all-t">Tenants</h2>
          <Field id="t-search" label="Search tenants" hint={undefined}><Input type="search" placeholder="Name, slug or domain" value={q} onChange={(e) => { setQ(e.target.value); setLimit(PAGE); }} data-testid="tenant-search" /></Field>
        </div>
        {rows === null ? <Skeleton /> : all.length === 0 ? <EmptyState title="No tenants yet">Create the first partner above.</EmptyState> : (
          <>
            <div className="wl-scroll" role="region" aria-label="Tenants table" tabIndex={0}><Table caption="Tenants">
              <thead><tr><th>Name</th><th>Slug</th><th>Domains</th><th>Status</th><th>Active</th><th><span className="wl-sr">Actions</span></th></tr></thead>
              <tbody>{shown.map((t) => (
                <tr key={t.id} data-testid="tenant-row" data-slug={t.slug}>
                  <td>{t.name}</td><td><code>{t.slug}</code></td><td>{(t.domains ?? []).map((d) => d.domain).join(", ")}</td><td><Badge tone={statusTone(t.status)} data-testid="tenant-status">{t.status}</Badge></td>
                  <td><Switch tone="status" checked={t.status === "active"} label={`${t.name} is ${t.status}. Toggle to ${t.status === "suspended" ? "activate" : "suspend"}`} onChange={(next) => void setStatus(t, next ? "active" : "suspended")} data-testid={t.status === "suspended" ? "tenant-activate" : "tenant-suspend"} /></td>
                  <td><Button size="sm" variant="secondary" onClick={() => onOpen(t)} data-testid="tenant-open">Manage</Button></td>
                </tr>))}</tbody>
            </Table></div>
            <div className="wl-row wl-row--between" style={{ marginTop: ".75rem" }} data-testid="tenant-count">
              <span className="wl-muted" role="status">Showing {shown.length} of {filtered.length}{needle ? ` matching tenants (${all.length} in total)` : " tenants"}.</span>
              {filtered.length > shown.length && <Button size="sm" variant="secondary" onClick={() => setLimit(limit + PAGE)} data-testid="tenant-show-more">Show {Math.min(PAGE, filtered.length - shown.length)} more</Button>}
            </div>
          </>
        )}
      </section>
    </div>
  );
}

interface LogRow { id?: string; at?: string; createdAt?: string; actor?: string; action: string; tenantId?: string | null; target?: string | null }
function Audit({ adminKey }: { adminKey: string }) {
  const [rows, setRows] = useState<LogRow[] | null>(null);
  const [names, setNames] = useState<Record<string, string>>({});
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [tenant, setTenant] = useState("");
  const [limit, setLimit] = useState(PAGE);
  const load = useCallback(() => {
    api<{ logs?: LogRow[]; auditLogs?: LogRow[]; items?: LogRow[] }>("/api/admin/audit-logs?limit=500", { adminKey })
      .then((r) => { setRows(r.logs ?? r.auditLogs ?? r.items ?? []); setErr(null); }).catch((e) => { setErr(errMsg(e)); setRows([]); });
    api<{ tenants: TenantRow[] }>("/api/admin/tenants", { adminKey }).then((r) => setNames(Object.fromEntries((r.tenants ?? []).map((t) => [t.id, t.name])))).catch(() => undefined);
  }, [adminKey]);
  useEffect(load, [load]);

  const all = rows ?? [];
  const tenantIds = [...new Set(all.map((r) => r.tenantId).filter((x): x is string => !!x))];
  const needle = q.trim().toLowerCase();
  const filtered = all.filter((r) => (!tenant || r.tenantId === tenant) && (!needle || (r.actor ?? "").toLowerCase().includes(needle) || r.action.toLowerCase().includes(needle)));
  const shown = filtered.slice(0, limit);
  return (
    <div data-testid="audit-view">
      <div className="wl-panel-title"><h2>Audit log</h2><Button variant="secondary" size="sm" onClick={load}>Refresh</Button></div>
      {err && <Alert tone="error">{err}</Alert>}
      <div className="wl-toolbar">
        <Field id="au-q" label="Search actor or action"><Input type="search" value={q} onChange={(e) => { setQ(e.target.value); setLimit(PAGE); }} data-testid="audit-search" /></Field>
        <Field id="au-t" label="Tenant"><Select value={tenant} onChange={(e) => { setTenant(e.target.value); setLimit(PAGE); }} data-testid="audit-tenant"><option value="">All tenants</option>{tenantIds.map((id) => <option key={id} value={id}>{names[id] ?? id}</option>)}</Select></Field>
      </div>
      {rows === null ? <Skeleton /> : all.length === 0 ? <EmptyState title="No audit entries">Admin actions will be recorded here.</EmptyState> : (
        <>
          <div className="wl-scroll" role="region" aria-label="Audit log table" tabIndex={0}><Table caption="Audit log"><thead><tr><th>Time</th><th>Actor</th><th>Action</th><th>Target</th></tr></thead>
            <tbody>{shown.map((r, i) => <tr key={r.id ?? i} data-testid="audit-row"><td className="wl-nowrap">{r.createdAt ?? r.at}</td><td>{r.actor}</td><td><code>{r.action}</code></td><td>{r.target ?? (r.tenantId ? (names[r.tenantId] ?? r.tenantId) : "")}</td></tr>)}</tbody></Table></div>
          <div className="wl-row wl-row--between" style={{ marginTop: ".75rem" }}>
            <span className="wl-muted" role="status">Showing {shown.length} of {filtered.length} entries{filtered.length !== all.length ? ` (${all.length} loaded)` : ""}.</span>
            {filtered.length > shown.length && <Button size="sm" variant="secondary" onClick={() => setLimit(limit + PAGE)}>Show {Math.min(PAGE, filtered.length - shown.length)} more</Button>}
          </div>
        </>
      )}
    </div>
  );
}
