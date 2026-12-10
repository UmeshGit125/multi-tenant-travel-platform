import type { Metadata } from "next";
import type { ReactNode } from "react";
import { notFound } from "next/navigation";
import { SkipLink, SiteHeader, SiteFooter, type NavItem } from "@wl/ui";
import { getTenantCtx, getHost, getOrigin, getSessionInfo } from "@/lib/tenant-data";
import { themeCss, planFonts } from "@/lib/theme";

export async function generateMetadata(): Promise<Metadata> {
  const ctx = await getTenantCtx();
  if (!ctx) return { title: "Not found" };
  const { brand, seo } = ctx.config;
  const origin = await getOrigin();
  const title = seo.title || brand.name;
  return {
    metadataBase: new URL(origin),
    title: { default: title, template: `%s | ${brand.name}` },
    description: seo.description || undefined,
    alternates: { canonical: origin + "/" },
    icons: brand.faviconUrl ? { icon: brand.faviconUrl } : undefined,
    openGraph: { title, description: seo.description || undefined, siteName: brand.name, url: origin, type: "website", images: brand.heroImageUrl ? [brand.heroImageUrl] : brand.logoUrl ? [brand.logoUrl] : undefined },
  };
}

export default async function TenantLayout({ children }: { children: ReactNode }) {
  const ctx = await getTenantCtx();
  if (!ctx) notFound();
  const { config } = ctx;
  const session = await getSessionInfo();
  const fonts = planFonts(config.brand.fonts);
  const host = await getHost();

  const items: NavItem[] = [{ href: "/", label: "Home", testId: "nav-home" }];
  if (config.modules.flights) items.push({ href: "/flights", label: "Flights", testId: "nav-flights" });
  if (config.modules.trains) items.push({ href: "/trains", label: "Trains", testId: "nav-trains" });
  if (config.modules.planner) items.push({ href: "/planner", label: "Trip planner", testId: "nav-planner" });
  if (session?.role === "agency_admin" || session?.role === "agent") items.push({ href: "/agency", label: session.role === "agent" ? "Bookings" : "Agency", testId: "nav-agency" });
  if (session) items.push({ href: "/account", label: "Account", testId: "nav-account" });
  else items.push({ href: "/login", label: "Sign in", testId: "nav-login" });

  return (
    <div data-testid="tenant-root" data-tenant={ctx.tenant.slug} data-host={host}>
      {fonts.googleHref && (
        <>
          <link rel="preconnect" href="https://fonts.googleapis.com" />
          <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
          <link rel="stylesheet" href={fonts.googleHref} />
        </>
      )}
      <style id="tenant-theme" dangerouslySetInnerHTML={{ __html: themeCss(config.brand) }} />
      <SkipLink />
      <SiteHeader name={config.brand.name} logoUrl={config.brand.logoUrl} items={items} />
      <main id="main" tabIndex={-1}>{children}</main>
      <SiteFooter>
        <div className="wl-footer__grid">
          <div>
            <p className="wl-footer__title">{config.brand.name}</p>
            <p className="wl-muted" style={{ margin: 0 }}>{config.seo.description || "Travel services are coming soon."}</p>
          </div>
          <nav aria-label="Explore">
            <p className="wl-footer__title">Explore</p>
            <ul>{items.filter((n) => n.testId !== "nav-agency").map((n) => <li key={n.href}><a href={n.href}>{n.label}</a></li>)}</ul>
          </nav>
          <nav aria-label="Legal">
            <p className="wl-footer__title">Legal</p>
            <ul><li><a href="/terms" data-testid="footer-terms">Terms</a></li><li><a href="/privacy" data-testid="footer-privacy">Privacy</a></li></ul>
          </nav>
        </div>
        <div className="wl-footer__base"><span data-testid="footer-brand">&copy; {new Date().getFullYear()} {config.brand.name}</span></div>
      </SiteFooter>
    </div>
  );
}
