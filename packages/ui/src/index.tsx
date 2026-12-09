"use client";
import * as React from "react";

const cx = (...a: Array<string | false | undefined | null>) => a.filter(Boolean).join(" ");

export function Button({ variant = "primary", size, className, ...p }: React.ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "primary" | "secondary" | "danger"; size?: "sm" }) {
  return <button type="button" {...p} className={cx("wl-btn", variant !== "primary" && `wl-btn--${variant}`, size === "sm" && "wl-btn--sm", className)} />;
}

export function LinkButton({ variant = "primary", className, ...p }: React.AnchorHTMLAttributes<HTMLAnchorElement> & { variant?: "primary" | "secondary" }) {
  return <a {...p} className={cx("wl-btn", variant !== "primary" && `wl-btn--${variant}`, className)} />;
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

export function Card({ className, ...p }: React.HTMLAttributes<HTMLDivElement>) { return <div {...p} className={cx("wl-card", className)} />; }

export function Badge({ tone = "neutral", ...p }: React.HTMLAttributes<HTMLSpanElement> & { tone?: "ok" | "warn" | "bad" | "neutral" }) {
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
  return (
    <header className="wl-header">
      <Container className="wl-header__inner">
        <a href={homeHref} className="wl-brand" data-testid="brand-link">
          {logoUrl ? <img src={logoUrl} alt={name} data-testid="brand-logo" /> : <span data-testid="brand-name">{name}</span>}
        </a>
        <nav className="wl-nav" aria-label="Main">
          {items.map((i) => <a key={i.href} href={i.href} data-testid={i.testId} aria-current={i.current ? "page" : undefined}>{i.label}</a>)}
          {right}
        </nav>
      </Container>
    </header>
  );
}

export function SiteFooter({ children }: { children: React.ReactNode }) {
  return <footer className="wl-footer"><Container>{children}</Container></footer>;
}
