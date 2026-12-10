import { redirect } from "next/navigation";
import { AuthShell } from "@/components/AuthShell";
import { Card } from "@wl/ui";
import { LoginForm } from "@/components/AuthForms";
import { getSessionInfo } from "@/lib/tenant-data";

export const metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ sent?: string }> }) {
  const { sent } = await searchParams;
  if (await getSessionInfo()) redirect("/account");
  return (
    <AuthShell heading="Welcome back" text="Sign in to see your account and your bookings.">
      <div>
        <Card>
          <h1>Sign in</h1>
          <p className="wl-muted">Welcome back. Use your password or get a sign-in link by email.</p>
          <LoginForm sent={sent === "1"} />
        </Card>
        <p style={{ marginTop: "1.25rem", textAlign: "center", marginInline: "auto" }}>New here? <a href="/signup" data-testid="to-signup">Create an account</a></p>
      </div>
    </AuthShell>
  );
}
