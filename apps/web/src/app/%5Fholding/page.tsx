import { Container } from "@wl/ui";

export const metadata = { title: "Site not available", robots: { index: false, follow: false } };

export default function Holding() {
  return (
    <Container className="wl-stack" style={{ paddingBlock: "6rem", maxWidth: "36rem" }} data-testid="holding-page">
      <h1>This site isn't available yet</h1>
      <p className="wl-muted">The address you visited isn't live right now. It may still be getting set up, or it may be paused. If you own this site, check your domain settings or contact your platform administrator.</p>
    </Container>
  );
}
