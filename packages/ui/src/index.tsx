"use client";
import * as React from "react";

const cx = (...a: Array<string | false | undefined | null>) => a.filter(Boolean).join(" ");

export function Button({ variant = "primary", size, block, className, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "danger"; size?: "sm" | "lg"; block?: boolean }) {
  return <button type="button" {...p} className={cx("wl-btn", variant !== "primary" && `wl-btn--${variant}`, size && `wl-btn--${size}`, block && "wl-btn--block", className)} />;
}

export function LinkButton({ variant = "primary", size, className, ...p }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { variant?: "primary" | "secondary"; size?: "sm" | "lg" }) {
  return <a {...p} className={cx("wl-btn", variant !== "primary" && `wl-btn--${variant}`, size && `wl-btn--${size}`, className)} />;
}

export function Field({ id, label, error, hint, children }: { id: string; label: string; error?: string | null; hint?: string; children: React.ReactElement<Record<string, unknown>> }) {
  const describedBy = [hint && `${id}-hint`, error && `${id}-err`].filter(Boolean).join(" ") || undefined;
  return (
    <div className="wl-field">
      <label htmlFor={id}>{label}</label>
      {React.cloneElement(children, { id, "aria-invalid": error ? true : undefined, "aria-describedby": describedBy })}
      {hint && <span id={`${id}-hint`} className="wl-hint wl-muted">{hint}</span>}
      {error && <span id={`${id}-err`} className="wl-error-text" role="alert">{error}</span>}
    </div>
  );
}

export const Input = React.forwardRef<HTMLInputElement, React.InputHTMLAttributes<HTMLInputElement>>(function Input({ className, ...p }, ref) {
  return <input ref={ref} {...p} className={cx("wl-input", className)} />;
});
export function Select({ className, ...p }: React.SelectHTMLAttributes<HTMLSelectElement>) { return <select {...p} className={cx("wl-select", className)} />; }
export function Textarea({ className, ...p }: React.TextareaHTMLAttributes<HTMLTextAreaElement>) { return <textarea {...p} className={cx("wl-textarea", className)} />; }

export function Checkbox({ label, ...p }: React.InputHTMLAttributes<HTMLInputElement> & { label: string }) {
  return <label className="wl-check"><input type="checkbox" {...p} />{label}</label>;
}

export function Alert({ tone = "info", children, ...p }: React.HTMLAttributes<HTMLDivElement> & { tone?: "error" | "success" | "warning" | "info" }) {
  return <div role={tone === "error" ? "alert" : "status"} {...p} className={cx("wl-alert", `wl-alert--${tone}`, p.className)}>{children}</div>;
}

export function Card({ variant, className, ...p }: React.HTMLAttributes<HTMLDivElement> & { variant?: "flat" | "surface" }) { return <div {...p} className={cx("wl-card", variant && `wl-card--${variant}`, className)} />; }

export function Badge({ tone = "neutral", ...p }: React.HTMLAttributes<HTMLSpanElement> & { tone?: "ok" | "warn" | "bad" | "neutral" | "soon" }) {
  return <span {...p} className={cx("wl-badge", `wl-badge--${tone}`, p.className)} />;
}

export function Skeleton({ width = "100%", height }: { width?: string; height?: string }) {
  return <span className="wl-skeleton" aria-hidden="true" style={{ width, height }} />;
}

export function EmptyState({ title, children }: { title: string; children?: React.ReactNode }) {
  return <div className="wl-empty"><h3>{title}</h3>{children && <div className="wl-muted">{children}</div>}</div>;
}

export function Container({ className, ...p }: React.HTMLAttributes<HTMLDivElement>) { return <div {...p} className={cx("wl-container", className)} />; }

export function SkipLink({ href = "#main" }: { href?: string }) { return <a className="wl-skip" href={href}>Skip to content</a>; }

export function Table({ children, caption }: { children: React.ReactNode; caption?: string }) {
  return <div className="wl-table-wrap"><table className="wl-table">{caption && <caption className="wl-sr">{caption}</caption>}{children}</table></div>;
}

export function Tabs({ tabs, value, onChange, label }: { tabs: { id: string; label: string }[]; value: string; onChange: (id: string) => void; label: string }) {
  const onKey = (e: React.KeyboardEvent, i: number) => {
    const n = e.key === "ArrowRight" ? i + 1 : e.key === "ArrowLeft" ? i - 1 : null;
    if (n === null) return;
    const t = tabs[(n + tabs.length) % tabs.length]!;
    onChange(t.id);
    (e.currentTarget.parentElement?.children[(n + tabs.length) % tabs.length] as HTMLElement | undefined)?.focus();
  };
  return (
    <div role="tablist" aria-label={label} className="wl-tabs">
      {tabs.map((t, i) => (
        <button key={t.id} role="tab" id={`tab-${t.id}`} aria-selected={value === t.id} aria-controls={`panel-${t.id}`} tabIndex={value === t.id ? 0 : -1}
          data-testid={`tab-${t.id}`} onClick={() => onChange(t.id)} onKeyDown={(e) => onKey(e, i)}>{t.label}</button>
      ))}
    </div>
  );
}

export interface NavItem { href: string; label: string; testId?: string; current?: boolean }
export function SiteHeader({ name, logoUrl, homeHref = "/", items, right }: { name: string; logoUrl?: string | null; homeHref?: string; items: NavItem[]; right?: React.ReactNode }) {
  const [open, setOpen] = React.useState(false);
  const [path, setPath] = React.useState<string | null>(null);
  React.useEffect(() => setPath(window.location.pathname), []);
  const isCurrent = (i: NavItem) => i.current ?? (path === null ? false : i.href === "/" ? path === "/" : path === i.href || path.startsWith(i.href + "/"));
  return (
    <header className="wl-header">
      <Container className="wl-header__inner">
        <a href={homeHref} className="wl-brand" data-testid="brand-link">
          {logoUrl ? <img src={logoUrl} alt={name} data-testid="brand-logo" /> : <span data-testid="brand-name">{name}</span>}
        </a>
        <button type="button" className="wl-menu-btn" aria-expanded={open} aria-controls="wl-main-nav" onClick={() => setOpen(!open)} data-testid="nav-toggle">Menu</button>
        <nav className="wl-nav" id="wl-main-nav" aria-label="Main" data-open={open}>
          {items.map((i) => <a key={i.href} href={i.href} data-testid={i.testId} aria-current={isCurrent(i) ? "page" : undefined}>{i.label}</a>)}
          {right}
        </nav>
      </Container>
    </header>
  );
}

export function SiteFooter({ children }: { children: React.ReactNode }) {
  return <footer className="wl-footer"><Container>{children}</Container></footer>;
}

/** Title band shown at the top of every inner page (module pages, dashboards). */
export function PageHeader({ title, description, eyebrow, actions }: { title: string; description?: React.ReactNode; eyebrow?: React.ReactNode; actions?: React.ReactNode }) {
  return (
    <div className="wl-page-header">
      <Container className="wl-page-header__inner">
        <div className="wl-row wl-row--between">
          <div>{eyebrow && <p className="wl-eyebrow">{eyebrow}</p>}<h1>{title}</h1>{description && <p>{description}</p>}</div>
          {actions}
        </div>
      </Container>
    </div>
  );
}

/** Search panel that sits under the PageHeader. Pass `disabled` for a non-functional preview (fields are natively disabled). */
export function SearchPanel({ label, disabled, reason, reasonId, children }: { label: string; disabled?: boolean; reason?: React.ReactNode; reasonId?: string; children: React.ReactNode }) {
  return (
    <form className="wl-card wl-search" aria-label={label} onSubmit={(e) => e.preventDefault()} aria-describedby={reason ? reasonId : undefined} noValidate>
      <fieldset className="wl-fieldset" disabled={disabled}>
        <legend className="wl-sr">{label}</legend>
        <div className="wl-search__grid">{children}</div>
      </fieldset>
      {reason && <p className="wl-search__note wl-muted" id={reasonId}>{reason}</p>}
    </form>
  );
}

/** Left filter column on desktop, collapsible disclosure on mobile (open by default on desktop via CSS-independent markup). */
export function ResultsLayout({ filters, children }: { filters: React.ReactNode; children: React.ReactNode }) {
  return <div className="wl-results"><aside aria-label="Filters">{filters}</aside><section aria-label="Results" className="wl-results__list">{children}</section></div>;
}

export function FilterPanel({ title = "Filters", children }: { title?: string; children: React.ReactNode }) {
  const [open, setOpen] = React.useState(true);
  React.useEffect(() => { if (window.matchMedia("(max-width: 900px)").matches) setOpen(false); }, []);
  return (
    <details className="wl-card wl-filters" open={open} onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}>
      <summary>{title}</summary>
      <div className="wl-filters__body">{children}</div>
    </details>
  );
}

/** Empty outline of a result card: layout only, never data. */
export function GhostCard() {
  return (
    <div className="wl-ghost" aria-hidden="true">
      <div className="wl-ghost__lines"><Skeleton width="55%" height="1.1rem" /><Skeleton width="80%" /><Skeleton width="40%" /></div>
      <div className="wl-ghost__price"><Skeleton width="100%" height="1.6rem" /><Skeleton width="70%" height="2.25rem" /></div>
    </div>
  );
}

export function ModuleIcon({ name }: { name: "flights" | "trains" | "planner" }) {
  const common = { viewBox: "0 0 24 24", fill: "none", stroke: "currentColor", strokeWidth: 1.8, strokeLinecap: "round" as const, strokeLinejoin: "round" as const, "aria-hidden": true };
  return (
    <span className="wl-module__icon">
      {name === "flights" && <svg {...common}><path d="M2 16l20-6-3-2-6 2-5-5-2 1 3 5-5 2-2-2-1 1 3 4z" /></svg>}
      {name === "trains" && <svg {...common}><rect x="5" y="3" width="14" height="14" rx="3" /><path d="M5 11h14M9 21l2-4M15 21l-2-4M9 14h.01M15 14h.01" /></svg>}
      {name === "planner" && <svg {...common}><circle cx="12" cy="12" r="9" /><path d="M15.5 8.5l-2 5-5 2 2-5z" /></svg>}
    </span>
  );
}

/** On/off switch (role=switch). `status` tone = green ON / red OFF; `neutral` tone = green ON / grey OFF. */
export function Switch({ checked, onChange, label, tone = "neutral", showState = true, className, ...p }: Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, "onChange"> & { checked: boolean; onChange: (next: boolean) => void; label: string; tone?: "status" | "neutral"; showState?: boolean }) {
  return (
    <button type="button" role="switch" aria-checked={checked} aria-label={label} {...p} onClick={() => onChange(!checked)} className={cx("wl-switch", `wl-switch--${tone}`, className)}>
      <span className="wl-switch__track" aria-hidden="true"><span className="wl-switch__knob" /></span>
      {showState && <span className="wl-switch__state" aria-hidden="true">{checked ? "On" : "Off"}</span>}
    </button>
  );
}

/** KPI card for dashboards. */
export function Stat({ label, value, hint, ...p }: React.HTMLAttributes<HTMLDivElement> & { label: string; value: React.ReactNode; hint?: string }) {
  return (
    <div {...p} className={cx("wl-card wl-stat", p.className)}>
      <span className="wl-stat__label">{label}</span>
      <strong className="wl-stat__value">{value}</strong>
      {hint && <span className="wl-stat__hint wl-muted">{hint}</span>}
    </div>
  );
}

/** Left-sidebar navigation for admin consoles. */
export function SideNav({ label, items, value, onChange }: { label: string; items: { id: string; label: string }[]; value: string; onChange: (id: string) => void }) {
  return (
    <nav className="wl-sidenav" aria-label={label}>
      {items.map((i) => (
        <button key={i.id} type="button" data-testid={`tab-${i.id}`} aria-current={value === i.id ? "page" : undefined} onClick={() => onChange(i.id)}>{i.label}</button>
      ))}
    </nav>
  );
}
