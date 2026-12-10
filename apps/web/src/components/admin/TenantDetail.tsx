"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { contrastRatio, MODULE_KEYS, type ModuleKey, type TenantConfig } from "@wl/config";
import { Alert, Badge, Button, EmptyState, Field, Input, Select, Skeleton, Switch, Table, Textarea } from "@wl/ui";
import { api, errMsg } from "@/lib/api";
import { statusTone, type TenantRow } from "./AdminConsole";

interface Dns { type: string; name: string; value: string }
interface Dom { domain: string; status: string; dnsRecords?: Dns[]; error?: string | null }
const tone = statusTone;

export function TenantDetail({ adminKey, tenant, onBack, onChanged }: { adminKey: string; tenant: TenantRow; onBack: () => void; onChanged: (t: TenantRow) => void }) {
  return (
    <div className="wl-stack">
      <div className="wl-row" style={{ gap: "1rem" }}><Button variant="secondary" size="sm" onClick={onBack} data-testid="back-to-tenants">Back to tenants</Button><h2 style={{ margin: 0 }}>{tenant.name}</h2><Badge tone={tone(tenant.status)}>{tenant.status}</Badge></div>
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
    <section aria-labelledby="dom-h" data-testid="domains-section" className="wl-card">
      <div className="wl-panel-title"><h3 id="dom-h" style={{ margin: 0 }}>Domains</h3><Button size="sm" variant="secondary" onClick={() => void runPoll()} data-testid="domain-poll">Check now</Button></div>
      {err && <Alert tone="error" data-testid="domain-error">{err}</Alert>}
      <form onSubmit={add} noValidate className="wl-row" style={{ alignItems: "start" }} data-testid="domain-form">
        <Field id="dom-in" label="Custom domain" error={fe}><Input value={domain} onChange={(e) => setDomain(e.target.value)} data-testid="domain-input" placeholder="book.partner.com" /></Field>
        <div className="wl-field" style={{ alignSelf: "end" }}><Button type="submit" data-testid="domain-add">Add domain</Button></div>
      </form>
      {doms === null ? <Skeleton /> : doms.length === 0 ? <EmptyState title="No custom domains">Add one to start DNS verification.</EmptyState> : doms.map((d) => (
        <div key={d.domain} className="wl-card wl-card--flat" style={{ marginBottom: "1rem" }} data-testid="domain-row" data-domain={d.domain}>
          <div className="wl-row" style={{ justifyContent: "space-between" }}>
            <strong>{d.domain}</strong>
            <span className="wl-row"><Badge tone={tone(d.status)} data-testid="domain-status" aria-live="polite">{d.status}</Badge>
              {process.env.NODE_ENV !== "production" && d.status !== "active" && <Button size="sm" variant="secondary" onClick={() => void mockVerify(d.domain)} data-testid="domain-mock-verify">Mark verified (mock)</Button>}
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

type Cfg = Omit<TenantConfig, "version"> & { version?: number };
const FONTS = ["Inter", "Poppins", "Roboto", "Open Sans", "Lato", "Montserrat", "Nunito", "Fraunces", "Playfair Display", "Merriweather", "Georgia", "Arial", "system-ui"];
const MOD_LABEL: Record<ModuleKey, string> = { flights: "Flights", trains: "Trains", planner: "Trip planner" };
const COLORS = [["primary", "Primary"], ["secondary", "Secondary"], ["accent", "Accent"], ["bg", "Background"], ["text", "Text"]] as const;

function FontSelect({ id, label, value, onChange, testId }: { id: string; label: string; value: string; onChange: (v: string) => void; testId: string }) {
  const opts = FONTS.includes(value) ? FONTS : [value, ...FONTS];
  return <Field id={id} label={label}><Select value={value} onChange={(e) => onChange(e.target.value)} data-testid={testId}>{opts.map((f) => <option key={f} value={f}>{f}</option>)}</Select></Field>;
}

function ConfigEditor({ adminKey, tenant, onChanged }: { adminKey: string; tenant: TenantRow; onChanged: (t: TenantRow) => void }) {
  const [cfg, setCfg] = useState<Cfg | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    api<{ tenant?: { config?: { config?: unknown } | null } }>(`/api/admin/tenants/${tenant.id}`, { adminKey })
      .then((r) => { const loaded = r.tenant?.config?.config as Cfg | undefined; if (loaded) setCfg(loaded); else setErr("This tenant has no saved config to edit."); })
      .catch((e) => setErr(errMsg(e)));
  }, [tenant.id, adminKey]);

  const edit = (fn: (c: Cfg) => Cfg) => { setOk(false); setCfg((c) => (c ? fn(c) : c)); };
  // Config sent to the API: everything loaded, with the edited fields replaced. `version` is dropped, as before.
  const payload = (): Record<string, unknown> => { const { version: _v, ...rest } = (cfg ?? {}) as Cfg; void _v; return rest; };

  async function save() {
    setErr(null); setOk(false); setBusy(true);
    try { await api(`/api/admin/tenants/${tenant.id}`, { method: "PATCH", adminKey, json: { config: payload() } }); setOk(true); } catch (x) { setErr(errMsg(x)); }
    setBusy(false);
  }
  async function setStatus(status: "active" | "suspended") {
    setErr(null);
    try { await api(`/api/admin/tenants/${tenant.id}`, { method: "PATCH", adminKey, json: { status } }); onChanged({ ...tenant, status }); } catch (x) { setErr(errMsg(x)); }
  }

  const c = cfg?.brand.colors;
  const ratio = c && /^#[0-9a-f]{6}$/i.test(c.text) && /^#[0-9a-f]{6}$/i.test(c.bg) ? contrastRatio(c.text, c.bg) : 0;
  const rule = (m: ModuleKey) => cfg?.markupRules.find((r) => r.module === m);
  const setRule = (m: ModuleKey, p: { type?: "none" | "percentage" | "fixed"; value?: number }) => edit((x) => {
    const idx = x.markupRules.findIndex((r) => r.module === m);
    const cur = idx >= 0 ? x.markupRules[idx]! : null;
    const type = p.type ?? cur?.type ?? "none";
    if (type === "none") return { ...x, markupRules: x.markupRules.filter((_, i) => i !== idx) };
    const next = { ...(cur ?? { module: m, value: 0 }), module: m, type, value: Math.max(0, p.value ?? cur?.value ?? 0) };
    return { ...x, markupRules: idx >= 0 ? x.markupRules.map((r, i) => (i === idx ? next : r)) : [...x.markupRules, next] };
  });

  return (
    <section aria-labelledby="cfg-h" data-testid="config-section" className="wl-card">
      <div className="wl-panel-title">
        <h3 id="cfg-h" style={{ margin: 0 }}>Theme and config</h3>
        <Switch tone="status" checked={tenant.status === "active"} label={`${tenant.name} is ${tenant.status}. Toggle to ${tenant.status === "suspended" ? "activate" : "suspend"}`} onChange={(n) => void setStatus(n ? "active" : "suspended")} data-testid="detail-status-switch" />
      </div>
      {err && <Alert tone="error" data-testid="admin-config-error">{err}</Alert>}
      {ok && <Alert tone="success" data-testid="admin-config-saved">Config saved.</Alert>}
      {cfg === null ? (err ? null : <Skeleton height="10rem" />) : (
        <div className="wl-stack">
          <fieldset className="wl-fieldset"><legend>Colors</legend>
            <div className="wl-colors">
              {COLORS.map(([k, label]) => <Field key={k} id={`ac-${k}`} label={label}><Input type="color" value={cfg.brand.colors[k]} onChange={(e) => edit((x) => ({ ...x, brand: { ...x.brand, colors: { ...x.brand.colors, [k]: e.target.value } } }))} data-testid={`admin-color-${k}`} /></Field>)}
            </div>
            {ratio > 0 && ratio < 4.5 && <Alert tone="warning" data-testid="admin-contrast-warning">Text on background has a contrast ratio of {ratio.toFixed(2)}:1. WCAG AA needs 4.5:1, and saving will be rejected.</Alert>}
            {ratio >= 4.5 && <p className="wl-hint wl-muted" data-testid="admin-contrast-ok">Text contrast {ratio.toFixed(1)}:1 meets WCAG AA.</p>}
          </fieldset>
          <fieldset className="wl-fieldset"><legend>Fonts</legend>
            <div className="wl-formgrid">
              <FontSelect id="af-head" label="Heading font" value={cfg.brand.fonts.heading} testId="admin-font-heading" onChange={(v) => edit((x) => ({ ...x, brand: { ...x.brand, fonts: { ...x.brand.fonts, heading: v } } }))} />
              <FontSelect id="af-body" label="Body font" value={cfg.brand.fonts.body} testId="admin-font-body" onChange={(v) => edit((x) => ({ ...x, brand: { ...x.brand, fonts: { ...x.brand.fonts, body: v } } }))} />
            </div>
          </fieldset>
          <fieldset className="wl-fieldset"><legend>Modules</legend>
            {MODULE_KEYS.map((m) => (
              <div className="wl-modrow" key={m}><span id={`am-${m}`}>{MOD_LABEL[m]}</span>
                <Switch checked={cfg.modules[m]} label={`${MOD_LABEL[m]} module`} onChange={(v) => edit((x) => ({ ...x, modules: { ...x.modules, [m]: v } }))} data-testid={`admin-module-${m}`} /></div>
            ))}
          </fieldset>
          <fieldset className="wl-fieldset"><legend>Markup</legend>
            <p className="wl-muted">Added to the supplier price. Percentage is percent of the fare.</p>
            {MODULE_KEYS.map((m) => { const r = rule(m); return (
              <div className="wl-markup-row wl-markup-row--3" key={m} data-testid={`admin-markup-${m}`}>
                <div className="wl-field"><span className="wl-label">Module</span><span style={{ minHeight: "2.75rem", display: "flex", alignItems: "center" }}>{MOD_LABEL[m]}</span></div>
                <Field id={`amt-${m}`} label="Type"><Select value={r?.type ?? "none"} onChange={(e) => setRule(m, { type: e.target.value as "none" | "percentage" | "fixed" })}><option value="none">No markup</option><option value="percentage">Percentage</option><option value="fixed">Fixed amount</option></Select></Field>
                <Field id={`amv-${m}`} label={r?.type === "fixed" ? "Amount" : "Percent"}><Input type="number" min={0} step="0.01" disabled={!r} value={r?.value ?? 0} onChange={(e) => setRule(m, { value: Number(e.target.value) })} /></Field>
              </div>); })}
          </fieldset>
          <fieldset className="wl-fieldset"><legend>SEO</legend>
            <Field id="as-t" label="Site title"><Input value={cfg.seo.title} onChange={(e) => edit((x) => ({ ...x, seo: { ...x.seo, title: e.target.value } }))} data-testid="admin-seo-title" /></Field>
            <Field id="as-d" label="Site description"><Input value={cfg.seo.description} onChange={(e) => edit((x) => ({ ...x, seo: { ...x.seo, description: e.target.value } }))} data-testid="admin-seo-description" /></Field>
          </fieldset>
          <details>
            <summary style={{ cursor: "pointer", fontWeight: 600 }}>Show JSON</summary>
            <Field id="cfg-json" label="Config sent on save (read-only)"><Textarea rows={12} spellCheck={false} readOnly value={JSON.stringify(payload(), null, 2)} data-testid="admin-config-json" style={{ fontFamily: "ui-monospace,monospace" }} /></Field>
          </details>
        </div>
      )}
      <div className="wl-row" style={{ marginTop: "1rem" }}>
        <Button onClick={() => void save()} disabled={busy || !cfg} data-testid="admin-config-save">{busy ? "Saving..." : "Save config"}</Button>
      </div>
    </section>
  );
}
