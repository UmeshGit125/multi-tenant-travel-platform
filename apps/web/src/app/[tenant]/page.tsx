import { notFound } from "next/navigation";
import { Container, LinkButton, Card } from "@wl/ui";
import { getTenantCtx } from "@/lib/tenant-data";

const MODS = [
  { key: "flights", href: "/flights", title: "Flights", text: "Compare fares across airlines and book in one place." },
  { key: "trains", href: "/trains", title: "Trains", text: "Rail journeys with live availability and seat choice." },
  { key: "planner", href: "/planner", title: "Trip planner", text: "Describe the trip you want and get a day-by-day itinerary." },
] as const;

export default async function Home() {
  const ctx = await getTenantCtx();
  if (!ctx) notFound();
  const { brand, seo, modules } = ctx.config;
  const enabled = MODS.filter((m) => modules[m.key]);
  return (
    <>
      <section style={{ paddingBlock: "clamp(2rem,6vw,5rem)" }}>
        <Container>
          <div style={{ display: "grid", gap: "2.5rem", gridTemplateColumns: "repeat(auto-fit,minmax(min(100%,22rem),1fr))", alignItems: "center" }}>
            <div className="wl-stack">
              <h1 data-testid="hero-title">{seo.title || brand.name}</h1>
              <p style={{ fontSize: "1.2rem" }} className="wl-muted" data-testid="hero-description">{seo.description || `Plan and book your next trip with ${brand.name}.`}</p>
              <div className="wl-row">
                {enabled[0] ? <LinkButton href={enabled[0].href} data-testid="hero-cta">Start with {enabled[0].title.toLowerCase()}</LinkButton> : <LinkButton href="/signup" data-testid="hero-cta">Create an account</LinkButton>}
                <LinkButton href="/login" variant="secondary">Sign in</LinkButton>
              </div>
            </div>
            <div aria-hidden={brand.heroImageUrl ? undefined : true} style={{ borderRadius: "calc(var(--radius) * 3)", overflow: "hidden", aspectRatio: "4 / 3", background: "linear-gradient(135deg,var(--color-primary),var(--color-accent))" }}>
              {brand.heroImageUrl && <img src={brand.heroImageUrl} alt="" data-testid="hero-image" style={{ width: "100%", height: "100%", objectFit: "cover", display: "block" }} />}
            </div>
          </div>
        </Container>
      </section>
      <section>
        <Container>
          <h2>Ways to travel</h2>
          {enabled.length === 0 ? (
            <p className="wl-muted" data-testid="no-modules">Booking services are coming soon. Create an account to be ready.</p>
          ) : (
            <div className="wl-grid" data-testid="module-cards">
              {enabled.map((m) => (
                <Card key={m.key} data-testid={`module-card-${m.key}`} style={{ borderTop: "6px solid var(--color-accent)" }}>
                  <h3>{m.title}</h3><p className="wl-muted">{m.text}</p>
                  <LinkButton href={m.href} variant="secondary">Open {m.title.toLowerCase()}</LinkButton>
                </Card>
              ))}
            </div>
          )}
        </Container>
      </section>
    </>
  );
}
