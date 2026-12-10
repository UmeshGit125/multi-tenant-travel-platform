import type { CSSProperties } from "react";
import type { TenantConfig } from "@wl/config";
import { planFonts, derivedTokens } from "@/lib/theme";

/** Live preview: re-declares the token variables on a scoped wrapper. */
export function BrandPreview({ brand }: { brand: TenantConfig["brand"] }) {
  const f = planFonts(brand.fonts);
  const c = brand.colors;
  const vars = {
    "--color-primary": c.primary, "--color-secondary": c.secondary, "--color-accent": c.accent, "--color-bg": c.bg, "--color-text": c.text,
    "--font-body": f.bodyStack, "--font-heading": f.headingStack, "--radius": brand.radius, ...derivedTokens(c),
    background: "var(--color-bg)", color: "var(--color-text)", fontFamily: "var(--font-body)", border: "1px solid var(--color-text)", borderRadius: "var(--radius)", overflow: "hidden",
  } as CSSProperties;
  return (
    <div style={vars} data-testid="brand-preview" aria-label="Live preview of your site">
      {f.googleHref && <link rel="stylesheet" href={f.googleHref} />}
      {f.faceCss && <style>{f.faceCss}</style>}
      <div style={{ display: "flex", alignItems: "center", gap: ".6rem", padding: ".75rem 1rem", borderBottom: "1px solid var(--color-secondary)" }}>
        {brand.logoUrl ? <img src={brand.logoUrl} alt="" style={{ height: "1.75rem" }} /> : null}
        <strong style={{ fontFamily: "var(--font-heading)" }}>{brand.name}</strong>
      </div>
      <div style={{ padding: "1.25rem 1rem" }}>
        <h3 style={{ fontFamily: "var(--font-heading)", fontSize: "1.5rem", margin: "0 0 .5rem" }}>Your next trip starts here</h3>
        <p style={{ margin: "0 0 1rem" }}>Body text in the chosen body font, <a href="#preview" style={{ color: "var(--color-primary)" }} onClick={(e) => e.preventDefault()}>with a link</a>.</p>
        <span style={{ display: "inline-block", background: "var(--color-primary)", color: "var(--color-on-primary)", padding: ".5rem 1rem", borderRadius: "var(--radius)", fontWeight: 600 }}>Book now</span>{" "}
        <span style={{ display: "inline-block", borderBottom: "4px solid var(--color-accent)", padding: ".5rem .25rem" }}>Accent</span>
      </div>
      <div style={{ borderTop: "4px solid var(--color-secondary)", color: "var(--color-text)", padding: ".5rem 1rem", fontSize: ".85rem" }}>Footer</div>
    </div>
  );
}
