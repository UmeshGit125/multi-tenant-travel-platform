import { redirect } from "next/navigation";
import { AuthShell } from "@/components/AuthShell";
import { Card } from "@wl/ui";
import { SignupForm } from "@/components/AuthForms";
import { getSessionInfo } from "@/lib/tenant-data";

export const metadata = { title: "Create account" };

export default async function SignupPage() {
  if (await getSessionInfo()) redirect("/account");
  return (
    <AuthShell heading="Create your account" text="An account keeps your details ready for when booking opens.">
      <div>
        <Card>
          <h1>Create your account</h1>
          <p className="wl-muted">Be ready when booking opens.</p>
          <SignupForm />
        </Card>
        <p style={{ marginTop: "1.25rem", textAlign: "center", marginInline: "auto" }}>Already registered? <a href="/login">Sign in</a></p>
      </div>
    </AuthShell>
  );
}
