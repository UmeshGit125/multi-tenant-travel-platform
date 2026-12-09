import { redirect } from "next/navigation";
import { Container } from "@wl/ui";
import { SignupForm } from "@/components/AuthForms";
import { getSessionInfo } from "@/lib/tenant-data";

export const metadata = { title: "Create account" };

export default async function SignupPage() {
  if (await getSessionInfo()) redirect("/account");
  return (
    <Container style={{ paddingBlock: "3rem", maxWidth: "30rem" }}>
      <h1>Create your account</h1>
      <SignupForm />
      <p style={{ marginTop: "1.5rem" }}>Already registered? <a href="/login">Sign in</a></p>
    </Container>
  );
}
