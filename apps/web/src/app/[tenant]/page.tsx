import { notFound } from "next/navigation";
import { Container, LinkButton, Card, Badge, ModuleIcon } from "@wl/ui";
import { getTenantCtx } from "@/lib/tenant-data";

const MODS = [
  { key: "flights", href: "/flights", title: "Flights", text: "Flight search is coming soon. Create an account to be ready when it opens." },
  { key: "trains", href: "/trains", title: "Trains", text: "Train search is coming soon. Create an account to be ready when it opens." },
  { key: "planner", href: "/planner", title: "Trip planner", text: "The AI trip planner is coming soon. Create an account to be ready when it opens." },
] as const;

export default async function Home() {
  const ctx = await getTenantCtx();
  if (!ctx) notFound();
  const { brand, seo, modules } = ctx.config;
  const enabled = MODS.filter((m) => modules[m.key]);
  return (
    <>
      <section className="wl-hero">
        <Container>
          <div className="wl-hero__grid">
            <div className="wl-stack">
              <p className="wl-eyebrow">{brand.name}</p>
              <h1 data-testid="hero-title">{seo.title || brand.name}</h1>
              <p className="wl-hero__lead" data-testid="hero-description">{seo.description || `${brand.name}: travel services are coming soon.`}</p>
              <div className="wl-row">
                {enabled[0] ? <LinkButton size="lg" href={enabled[0].href} data-testid="hero-cta">See what is coming: {enabled[0].title.toLowerCase()}</LinkButton> : <LinkButton size="lg" href="/signup" data-testid="hero-cta">Create an account</LinkButton>}
                <LinkButton size="lg" href="/login" variant="secondary">Sign in</LinkButton>
              </div>
            </div>
            <div className="wl-hero__media" aria-hidden={brand.heroImageUrl ? undefined : true}>
              {brand.heroImageUrl && <img src={brand.heroImageUrl} alt="" data-testid="hero-image" />}
            </div>
          </div>
        </Container>
      </section>
      <section className="wl-section">
        <Container>
          <h2>Ways to travel</h2>
          {enabled.length === 0 ? (
            <p className="wl-muted" data-testid="no-modules">Booking services are coming soon. Create an account to be ready.</p>
          ) : (
            <div className="wl-grid" data-testid="module-cards">
              {enabled.map((m) => (
                <Card key={m.key} data-testid={`module-card-${m.key}`}>
                  <div className="wl-module">
                    <div className="wl-row wl-row--between"><ModuleIcon name={m.key} /><Badge tone="soon">Coming soon</Badge></div>
                    <h3>{m.title}</h3><p>{m.text}</p>
                    <div><LinkButton href={m.href} variant="secondary" size="sm">Learn more</LinkButton></div>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </Container>
      </section>
    </>
  );
}
