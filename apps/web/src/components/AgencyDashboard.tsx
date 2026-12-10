"use client";
import { useCallback, useEffect, useState } from "react";
import { contrastRatio, MODULE_KEYS, type TenantConfig, type ModuleKey } from "@wl/config";
import { Alert, Badge, Button, Card, Checkbox, EmptyState, Field, Input, Select, Skeleton, Table, Tabs } from "@wl/ui";
import { api, errMsg } from "@/lib/api";
import { BrandPreview } from "./BrandPreview";

type Role = "agency_admin" | "agent";
const MOD_LABEL: Record<ModuleKey, string> = { flights: "Flights", trains: "Trains", planner: "Trip planner" };

function useSave(path: string, method = "PATCH") {
  const [state, setState] = useState<{ busy: boolean; ok: boolean; err: string | null }>({ busy: false, ok: false, err: null });
  const run = async (body: unknown) => {
    setState({ busy: true, ok: false, err: null });
    try { await api(path, { method, json: body }); setState({ busy: false, ok: true, err: null }); return true; }
    catch (e) { setState({ busy: false, ok: false, err: errMsg(e) }); return false; }
  };
  return [state, run] as const;
}

export function AgencyDashboard({ initial, role }: { initial: TenantConfig; role: Role }) {
  const isAdmin = role === "agency_admin";
  const [tab, setTab] = useState(isAdmin ? "branding" : "bookings");
  const [cfg, setCfg] = useState<TenantConfig>(initial);
  const [save, doSave] = useSave("/api/tenant/config");

  const saveConfig = () => doSave({ brand: cfg.brand, modules: cfg.modules, markupRules: cfg.markupRules, seo: cfg.seo });
  const tabs = isAdmin
    ? [{ id: "branding", label: "Branding" }, { id: "markup", label: "Markup" }, { id: "modules", label: "Modules" }, { id: "team", label: "Team" }, { id: "bookings", label: "Bookings" }]
    : [{ id: "bookings", label: "Bookings" }];

  const SaveBar = (
    <div className="wl-savebar">
      <Button onClick={saveConfig} disabled={save.busy} data-testid="config-save">{save.busy ? "Saving..." : "Save changes"}</Button>
      {save.ok && <span role="status" data-testid="config-saved">Saved.</span>}
      {save.err && <Alert tone="error" data-testid="config-error" style={{ margin: 0 }}>{save.err}</Alert>}
    </div>
  );

  return (
    <div data-testid="agency-dashboard">
      <Tabs label="Agency sections" tabs={tabs} value={tab} onChange={setTab} />
      <div role="tabpanel" id={`panel-${tab}`} aria-labelledby={`tab-${tab}`}>
        {tab === "branding" && isAdmin && <Branding cfg={cfg} setCfg={setCfg} />}
        {tab === "markup" && isAdmin && <Markup cfg={cfg} setCfg={setCfg} />}
        {tab === "modules" && isAdmin && (
          <fieldset className="wl-fieldset"><legend><h2>Modules</h2></legend>
            <p className="wl-muted">Turn off a module to hide it from your site's navigation. Its pages will show not found. All modules are coming soon in this phase.</p>
            {MODULE_KEYS.map((k) => (
              <div className="wl-modrow" key={k}>
                <Checkbox label={MOD_LABEL[k]} checked={cfg.modules[k]} data-testid={`module-toggle-${k}`}
                  onChange={(e) => setCfg({ ...cfg, modules: { ...cfg.modules, [k]: e.target.checked } })} />
                <Badge tone={cfg.modules[k] ? "ok" : "neutral"}>{cfg.modules[k] ? "Shown on site" : "Hidden"}</Badge>
              </div>
            ))}
          </fieldset>
        )}
        {(tab === "branding" || tab === "markup" || tab === "modules") && SaveBar}
        {tab === "team" && isAdmin && <Team />}
        {tab === "bookings" && <Bookings />}
      </div>
    </div>
  );
}

function Branding({ cfg, setCfg }: { cfg: TenantConfig; setCfg: (c: TenantConfig) => void }) {
  const b = cfg.brand;
  const setBrand = (p: Partial<TenantConfig["brand"]>) => setCfg({ ...cfg, brand: { ...b, ...p } });
  const setColor = (k: keyof TenantConfig["brand"]["colors"], v: string) => setBrand({ colors: { ...b.colors, [k]: v } });
  const ratio = /^#[0-9a-f]{6}$/i.test(b.colors.text) && /^#[0-9a-f]{6}$/i.test(b.colors.bg) ? contrastRatio(b.colors.text, b.colors.bg) : 0;
  const [upErr, setUpErr] = useState<string | null>(null);
  const [uploading, setUploading] = useState<string | null>(null);

  async function upload(kind: "logo" | "favicon" | "hero", file: File | undefined) {
    if (!file) return;
    setUpErr(null); setUploading(kind);
    try {
      const fd = new FormData(); fd.set("file", file); fd.set("kind", kind);
      const r = await api<{ url: string }>("/api/tenant/assets", { method: "POST", body: fd });
      setBrand(kind === "logo" ? { logoUrl: r.url } : kind === "favicon" ? { faviconUrl: r.url } : { heroImageUrl: r.url });
    } catch (e) { setUpErr(errMsg(e)); }
    setUploading(null);
  }

  const colorFields = [["primary", "Primary"], ["secondary", "Secondary"], ["accent", "Accent"], ["bg", "Background"], ["text", "Text"]] as const;
  return (
    <div className="wl-split wl-split--preview">
      <div className="wl-stack">
        <Card>
        <h2>Brand</h2>
        <Field id="b-name" label="Brand name"><Input value={b.name} onChange={(e) => setBrand({ name: e.target.value })} data-testid="brand-name-input" /></Field>
        <div className="wl-colors">
          {colorFields.map(([k, label]) => (
            <Field key={k} id={`c-${k}`} label={label}><Input type="color" value={b.colors[k]} onChange={(e) => setColor(k, e.target.value)} data-testid={`color-${k}`} /></Field>
          ))}
        </div>
        {ratio > 0 && ratio < 4.5 && <Alert tone="warning" data-testid="contrast-warning">Text on background has a contrast ratio of {ratio.toFixed(2)}:1. WCAG AA needs 4.5:1, and saving will be rejected.</Alert>}
        {ratio >= 4.5 && <p className="wl-hint wl-muted" data-testid="contrast-ok">Text contrast {ratio.toFixed(1)}:1 meets WCAG AA.</p>}
        </Card>
        <Card>
        <h2>Typography and shape</h2>
        <div className="wl-formgrid">
        <Field id="f-head" label="Heading font" hint="A Google Fonts family name, such as Fraunces."><Input value={b.fonts.heading} onChange={(e) => setBrand({ fonts: { ...b.fonts, heading: e.target.value } })} data-testid="font-heading" /></Field>
        <Field id="f-body" label="Body font"><Input value={b.fonts.body} onChange={(e) => setBrand({ fonts: { ...b.fonts, body: e.target.value } })} data-testid="font-body" /></Field>
        <Field id="b-radius" label="Corner radius" hint="For example 4px or 1rem."><Input value={b.radius} onChange={(e) => setBrand({ radius: e.target.value })} data-testid="radius" /></Field>
        </div>
        </Card>
        <Card>
        <h2>Images</h2>
        {upErr && <Alert tone="error" data-testid="upload-error">{upErr}</Alert>}
        {([["logo", "Logo", b.logoUrl], ["favicon", "Favicon", b.faviconUrl], ["hero", "Hero image", b.heroImageUrl]] as const).map(([k, label, url]) => (
          <Field key={k} id={`up-${k}`} label={label} hint={uploading === k ? "Uploading..." : url ? `Current: ${url}` : "PNG, JPEG, WebP or SVG."}>
            <Input type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml,image/x-icon" onChange={(e) => void upload(k, e.target.files?.[0])} data-testid={`upload-${k}`} />
          </Field>
        ))}
        </Card>
        <Card>
        <h2>Search and sharing</h2>
        <Field id="seo-t" label="Site title"><Input value={cfg.seo.title} onChange={(e) => setCfg({ ...cfg, seo: { ...cfg.seo, title: e.target.value } })} data-testid="seo-title" /></Field>
        <Field id="seo-d" label="Site description"><Input value={cfg.seo.description} onChange={(e) => setCfg({ ...cfg, seo: { ...cfg.seo, description: e.target.value } })} data-testid="seo-description" /></Field>
        </Card>
      </div>
      <div style={{ position: "sticky", top: "5rem", alignSelf: "start" }}>
        <Card>
          <h2>Preview</h2>
          <BrandPreview brand={b} />
        </Card>
      </div>
    </div>
  );
}

function Markup({ cfg, setCfg }: { cfg: TenantConfig; setCfg: (c: TenantConfig) => void }) {
  const rules = cfg.markupRules;
  const upd = (i: number, p: Partial<TenantConfig["markupRules"][number]>) => setCfg({ ...cfg, markupRules: rules.map((r, j) => (j === i ? { ...r, ...p } : r)) });
  return (
    <div>
      <h2>Markup rules</h2>
      <p className="wl-muted">Added to the supplier price for each module. Percentage values are percent of the fare.</p>
      {rules.length === 0 && <EmptyState title="No markup rules">Add a rule to earn a margin on bookings.</EmptyState>}
      {rules.map((r, i) => (
        <div className="wl-markup-row" key={i} data-testid={`markup-row-${i}`}>
          <Field id={`m-mod-${i}`} label="Module"><Select value={r.module} onChange={(e) => upd(i, { module: e.target.value as ModuleKey })}>{MODULE_KEYS.map((k) => <option key={k} value={k}>{MOD_LABEL[k]}</option>)}</Select></Field>
          <Field id={`m-type-${i}`} label="Type"><Select value={r.type} onChange={(e) => upd(i, { type: e.target.value as "percentage" | "fixed" })}><option value="percentage">Percentage</option><option value="fixed">Fixed amount</option></Select></Field>
          <Field id={`m-val-${i}`} label={r.type === "percentage" ? "Percent" : "Amount"}><Input type="number" min={0} step="0.01" value={r.value} onChange={(e) => upd(i, { value: Math.max(0, Number(e.target.value)) })} data-testid={`markup-value-${i}`} /></Field>
          <div className="wl-field"><Button variant="danger" onClick={() => setCfg({ ...cfg, markupRules: rules.filter((_, j) => j !== i) })}>Remove</Button></div>
        </div>
      ))}
      <Button variant="secondary" data-testid="markup-add" onClick={() => setCfg({ ...cfg, markupRules: [...rules, { module: "flights", type: "percentage", value: 5 }] })}>Add rule</Button>
    </div>
  );
}

interface Agent { id: string; email: string; name?: string | null; role?: string }
function Team() {
  const [agents, setAgents] = useState<Agent[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [email, setEmail] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const load = useCallback(async () => {
    try { const r = await api<{ agents?: Agent[]; members?: Agent[] }>("/api/tenant/members"); setAgents(r.agents ?? r.members ?? []); }
    catch (e) { setAgents([]); void e; }
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function invite(e: React.FormEvent) {
    e.preventDefault(); setMsg(null); setErr(null);
    try {
      await api("/api/tenant/invites", { method: "POST", json: { email, role: "agent" } });
      setMsg(`Invite created for ${email}.`);
      setEmail(""); void load();
    } catch (x) { setErr(errMsg(x)); }
  }
  async function remove(a: Agent) {
    setErr(null);
    try { await api(`/api/tenant/members/${a.id}`, { method: "DELETE" }); void load(); } catch (x) { setErr(errMsg(x)); }
  }
  return (
    <div>
      <h2>Team</h2>
      {err && <Alert tone="error" data-testid="team-error">{err}</Alert>}
      {msg && <Alert tone="success" data-testid="invite-success">{msg}</Alert>}
      <Card className="wl-card--flat" style={{ marginBottom: "1.5rem" }}><form onSubmit={invite} className="wl-row" style={{ alignItems: "end" }} data-testid="invite-form">
        <Field id="inv-email" label="Agent email"><Input type="email" required value={email} onChange={(e) => setEmail(e.target.value)} data-testid="invite-email" /></Field>
        <div className="wl-field"><Button type="submit" data-testid="invite-submit">Invite agent</Button></div>
      </form></Card>
      {agents === null ? <Skeleton /> : agents.length === 0 ? <EmptyState title="No agents yet">Invite booking staff by email.</EmptyState> : (
        <Table caption="Agents">
          <thead><tr><th>Email</th><th>Name</th><th><span className="wl-sr">Actions</span></th></tr></thead>
          <tbody>{agents.map((a) => <tr key={a.id} data-testid="agent-row"><td>{a.email}</td><td>{a.name ?? ""}</td><td><Button size="sm" variant="danger" onClick={() => void remove(a)} data-testid="agent-remove">Remove</Button></td></tr>)}</tbody>
        </Table>
      )}
    </div>
  );
}

interface BookingRow { id: string; status?: string; reference?: string; createdAt?: string; amount?: number | string; currency?: string }
function Bookings() {
  const [rows, setRows] = useState<BookingRow[] | null>(null);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => {
    api<{ bookings?: BookingRow[] }>("/api/tenant/bookings").then((r) => setRows(r.bookings ?? [])).catch((e) => { setErr(errMsg(e)); setRows([]); });
  }, []);
  return (
    <div data-testid="bookings-view">
      <h2>Tenant bookings</h2>
      {err && <Alert tone="error">{err}</Alert>}
      {rows === null ? <Skeleton /> : rows.length === 0 ? <EmptyState title="No bookings yet">Bookings made on your site will appear here.</EmptyState> : (
        <Table caption="Bookings"><thead><tr><th>Reference</th><th>Status</th><th>Amount</th><th>Created</th></tr></thead>
          <tbody>{rows.map((b) => <tr key={b.id} data-testid="booking-row"><td>{b.reference ?? b.id}</td><td><Badge>{b.status ?? "pending"}</Badge></td><td>{b.amount ?? ""} {b.currency ?? ""}</td><td>{b.createdAt ?? ""}</td></tr>)}</tbody></Table>
      )}
    </div>
  );
}
