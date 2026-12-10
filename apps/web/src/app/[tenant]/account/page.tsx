import { redirect } from "next/navigation";
import { Container, PageHeader, Card, EmptyState, Badge, Alert, Table } from "@wl/ui";
import { SignOutButton } from "@/components/AuthForms";
import { getSessionInfo, serverApi } from "@/lib/tenant-data";

interface BookingRow { id: string; reference?: string; module?: string; status?: string; amount?: number; currency?: string; userId?: string; createdAt?: string }

export const metadata = { title: "Your account" };

export default async function Account() {
  const s = await getSessionInfo();
  if (!s) redirect("/login");
  const res = await serverApi<{ bookings?: BookingRow[] }>("/api/tenant/bookings");
  // The API already limits travelers to their own rows; agents/admins get the whole tenant, so filter again here.
  const bookings = (res.data?.bookings ?? []).filter((b) => b.userId === s.userId);
  return (
    <>
      <PageHeader title="Your account" description="Your profile and trips." />
      <Container className="wl-page" data-testid="account-page">
        <div className="wl-split">
          <Card>
            <div className="wl-row" style={{ marginBottom: "1rem" }}>
              <span className="wl-avatar" aria-hidden="true">{(s.name || s.email || "?").trim().charAt(0).toUpperCase()}</span>
              <h2 style={{ margin: 0 }}>Profile</h2>
            </div>
            <dl className="wl-dl">
              <div><dt>Name</dt><dd data-testid="profile-name">{s.name || "Not set"}</dd></div>
              <div><dt>Email</dt><dd data-testid="profile-email">{s.email}</dd></div>
              <div><dt>Role</dt><dd><Badge data-testid="profile-role">{s.role ?? "traveler"}</Badge></dd></div>
            </dl>
            <div style={{ marginTop: "1.5rem" }}><SignOutButton /></div>
          </Card>
          <section aria-labelledby="bk"><h2 id="bk">Your bookings</h2>
            {!res.ok ? <Alert tone="error">We could not load your bookings. Please try again later.</Alert>
              : bookings.length === 0 ? <EmptyState title="No bookings yet">When booking opens, your trips will show up here.</EmptyState>
              : <Table caption="Your bookings"><thead><tr><th>Reference</th><th>Type</th><th>Status</th><th>Amount</th><th>Created</th></tr></thead>
                  <tbody>{bookings.map((b) => (
                    <tr key={b.id} data-testid="booking-row"><td>{b.reference ?? b.id}</td><td>{b.module ?? ""}</td><td><Badge>{b.status ?? "pending"}</Badge></td>
                      <td>{b.amount ?? ""} {b.currency ?? ""}</td><td>{b.createdAt ? new Date(b.createdAt).toLocaleDateString() : ""}</td></tr>))}</tbody></Table>}
          </section>
        </div>
      </Container>
    </>
  );
}
