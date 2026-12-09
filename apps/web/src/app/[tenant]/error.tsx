"use client";
import { Container, Button, Alert } from "@wl/ui";

export default function Error({ reset }: { error: Error; reset: () => void }) {
  return (
    <Container style={{ paddingBlock: "3rem" }}>
      <Alert tone="error" data-testid="error-state">Something went wrong loading this page.</Alert>
      <Button onClick={reset}>Try again</Button>
    </Container>
  );
}
