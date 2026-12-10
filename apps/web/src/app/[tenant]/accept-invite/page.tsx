import { AuthShell } from "@/components/AuthShell";
import { Card, Alert } from "@wl/ui";
import { AcceptInviteForm } from "@/components/AuthForms";

export const metadata = { title: "Accept invite", robots: { index: false } };

export default async function Page({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  return (
    <AuthShell heading="Join your team" text="Choose a password to finish setting up your invited account.">
      <div>
        <Card>
          <h1>Join the team</h1>
          <p className="wl-muted">Choose a password to finish setting up your account.</p>
          {token ? <AcceptInviteForm token={token} /> : <Alert tone="error" data-testid="invite-missing">This invite link is missing its token. Ask your admin to send a new one.</Alert>}
        </Card>
      </div>
    </AuthShell>
  );
}
