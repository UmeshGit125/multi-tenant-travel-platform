import { redirect } from "next/navigation";
import { Container } from "@wl/ui";
import { LoginForm } from "@/components/AuthForms";
import { getSessionInfo } from "@/lib/tenant-data";

export const metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ sent?: string }> }) {
  const { sent } = await searchParams;
  if (await getSessionInfo()) redirect("/account");
  return (
    <Container style={{ paddingBlock: "3rem", maxWidth: "30rem" }}>
      <h1>Sign in</h1>
      <LoginForm sent={sent === "1"} />
      <p style={{ marginTop: "1.5rem" }}>New here? <a href="/signup" data-testid="to-signup">Create an account</a></p>
    </Container>
  );
}
