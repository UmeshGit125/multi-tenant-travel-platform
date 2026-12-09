import { Container, LinkButton } from "@wl/ui";

export default function NotFound() {
  return (
    <Container className="wl-stack" style={{ paddingBlock: "4rem" }} data-testid="not-found">
      <h1>We can't find that page</h1>
      <p className="wl-muted">The page may have moved, or this service isn't available on this site.</p>
      <LinkButton href="/">Back to home</LinkButton>
    </Container>
  );
}
