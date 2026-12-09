import { Container, Alert } from "@wl/ui";
import { AcceptInviteForm } from "@/components/AuthForms";

export const metadata = { title: "Accept invite", robots: { index: false } };

export default async function Page({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  return (
    <Container style={{ paddingBlock: "3rem", maxWidth: "30rem" }}>
      <h1>Join the team</h1>
      {token ? <AcceptInviteForm token={token} /> : <Alert tone="error" data-testid="invite-missing">This invite link is missing its token. Ask your admin to send a new one.</Alert>}
    </Container>
  );
}
