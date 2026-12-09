import { redirect } from "next/navigation";
import { Container, Card, EmptyState, Badge } from "@wl/ui";
import { SignOutButton } from "@/components/AuthForms";
import { getSessionInfo } from "@/lib/tenant-data";

export const metadata = { title: "Your account" };

export default async function Account() {
  const s = await getSessionInfo();
  if (!s) redirect("/login");
  return (
    <Container className="wl-stack" style={{ paddingBlock: "3rem" }} data-testid="account-page">
      <h1>Your account</h1>
      <Card>
        <h2>Profile</h2>
        <dl style={{ margin: 0 }}>
          <dt className="wl-muted">Name</dt><dd data-testid="profile-name" style={{ margin: "0 0 .75rem" }}>{s.name || "Not set"}</dd>
          <dt className="wl-muted">Email</dt><dd data-testid="profile-email" style={{ margin: "0 0 .75rem" }}>{s.email}</dd>
          <dt className="wl-muted">Role</dt><dd style={{ margin: 0 }}><Badge data-testid="profile-role">{s.role ?? "traveler"}</Badge></dd>
        </dl>
      </Card>
      <section aria-labelledby="bk"><h2 id="bk">Your bookings</h2>
        <EmptyState title="No bookings yet">When booking opens, your trips will show up here.</EmptyState>
      </section>
      <div><SignOutButton /></div>
    </Container>
  );
}
