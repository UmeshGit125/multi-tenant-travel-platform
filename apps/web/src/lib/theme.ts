import { contrastRatio, type TenantConfig } from "@wl/config";

const FAMILY = /^[A-Za-z0-9 -]{1,60}$/;
const SYSTEM = new Set(["georgia","arial","helvetica","times new roman","verdana","tahoma","trebuchet ms","courier new","system-ui","sans-serif","serif","monospace"]);
const hexOk = (v: string) => /^#[0-9a-fA-F]{6}$/.test(v);
const safe = (v: string, fb: string) => (hexOk(v) ? v : fb);
const safeRadius = (v: string) => (/^\d+(\.\d+)?(px|rem|em)$/.test(v) ? v : "8px");

export interface FontPlan { googleHref: string | null; faceCss: string; bodyStack: string; headingStack: string }

function fontStack(name: string, alias: string) {
  if (/^https?:\/\//.test(name)) return `"${alias}", system-ui, sans-serif`;
  return FAMILY.test(name) ? `"${name}", system-ui, sans-serif` : "system-ui, sans-serif";
}

/** Google fonts by family name; a URL value is treated as a self-hosted font file. */
export function planFonts(f: { body: string; heading: string }): FontPlan {
  const families = new Set<string>();
  let faceCss = "";
  for (const [name, alias] of [[f.body, "TenantBody"], [f.heading, "TenantHeading"]] as const) {
    if (/^https?:\/\//.test(name)) {
      if (!/[\s"'()<>\\]/.test(name)) faceCss += `@font-face{font-family:"${alias}";src:url("${name}");font-display:swap}`;
    } else if (FAMILY.test(name) && !SYSTEM.has(name.toLowerCase())) families.add(name);
  }
  const googleHref = families.size
    ? `https://fonts.googleapis.com/css2?${[...families].map((n) => `family=${encodeURIComponent(n).replace(/%20/g, "+")}:wght@400;500;600;700`).join("&")}&display=swap`
    : null;
  return { googleHref, faceCss, bodyStack: fontStack(f.body, "TenantBody"), headingStack: fontStack(f.heading, "TenantHeading") };
}

function rgb(h: string): [number, number, number] { return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number]; }
function toHex(c: number[]): string { return "#" + c.map((v) => Math.round(v).toString(16).padStart(2, "0")).join(""); }
function mix(a: string, b: string, t: number): string { const x = rgb(a), y = rgb(b); return toHex(x.map((v, i) => v * (1 - t) + y[i]! * t)); }
/** Moves `fg` toward `text` until it reaches 4.5:1 against `bg` (text itself passes by the save-time check). */
export function ensureContrast(fg: string, text: string, bg: string): string {
  for (let t = 0; t <= 1.0001; t += 0.1) { const c = mix(fg, text, Math.min(t, 1)); if (contrastRatio(c, bg) >= 4.5) return c; }
  return text;
}

/** Primary used as text: must hold 4.5:1 on bg, on the primary tint (active nav, badges) and on the surface tint. */
function primaryText(primary: string, text: string, bg: string): string {
  const grounds = [bg, mix(bg, primary, 0.13), mix(bg, text, 0.1)];
  for (let t = 0; t <= 1.0001; t += 0.05) { const c = mix(primary, text, Math.min(t, 1)); if (grounds.every((g) => contrastRatio(c, g) >= 4.5)) return c; }
  return text;
}

/** Derived tokens: text colour that is readable on the primary fill, and a primary usable as text/link colour on bg. */
export function derivedTokens(c: { primary: string; bg: string; text: string }): Record<string, string> {
  const primary = safe(c.primary, "#0b5fff"), bg = safe(c.bg, "#ffffff"), text = safe(c.text, "#111827");
  const candidates = [bg, text, "#ffffff", "#000000"];
  let onPrimary = candidates[0]!;
  for (const k of candidates) if (contrastRatio(k, primary) > contrastRatio(onPrimary, primary)) onPrimary = k;
  return { "--color-on-primary": onPrimary, "--color-primary-text": primaryText(primary, text, bg) };
}

export function themeCss(brand: TenantConfig["brand"]): string {
  const p = planFonts(brand.fonts);
  const c = brand.colors;
  const bg = safe(c.bg, "#ffffff"), text = safe(c.text, "#111827");
  // muted = text pulled toward bg as far as 4.5:1 allows; status colours are nudged until they pass on bg.
  const surface = mix(bg, text, 0.1); // muted text must also pass on the tinted surface used by bands and filter panels
  let muted = text;
  for (let t = 0.3; t >= 0; t -= 0.05) { const m = mix(text, bg, t); if (contrastRatio(m, bg) >= 4.5 && contrastRatio(m, surface) >= 4.5) { muted = m; break; } }
  const status = `--color-muted:${muted};--color-danger:${ensureContrast("#c0152f", text, bg)};--color-success:${ensureContrast("#15803d", text, bg)};--color-warning:${ensureContrast("#a16207", text, bg)};`;
  const d = derivedTokens(c);
  const derived = Object.entries(d).map(([k, v]) => `${k}:${v};`).join("");
  return `${p.faceCss}:root{${status}${derived}--color-primary:${safe(c.primary, "#0b5fff")};--color-secondary:${safe(c.secondary, "#1f2937")};--color-accent:${safe(c.accent, "#f59e0b")};--color-bg:${safe(c.bg, "#ffffff")};--color-text:${safe(c.text, "#111827")};--font-body:${p.bodyStack};--font-heading:${p.headingStack};--radius:${safeRadius(brand.radius)}}`;
}
