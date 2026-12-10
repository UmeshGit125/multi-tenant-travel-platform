"use client";
import { useState } from "react";
import { Alert, Button, Field, Input, Tabs } from "@wl/ui";
import { ApiError, api, errMsg } from "@/lib/api";
import { magicLink, passwordLogin, signOut } from "@/lib/auth-client";

type FieldErrors = Record<string, string>;
function fieldErrors(e: unknown): FieldErrors {
  if (e instanceof ApiError && e.status === 422) {
    const m = /^(\w+):\s*(.*)$/.exec(e.message);
    if (m) return { [m[1]!]: m[2]! };
  }
  return {};
}

export function LoginForm({ sent: sentInit = false }: { sent?: boolean }) {
  const [mode, setMode] = useState(sentInit ? "magic" : "password");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [sent, setSent] = useState(sentInit);
  const [fe, setFe] = useState<FieldErrors>({});

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null); setFe({}); setBusy(true);
    const local: FieldErrors = {};
    if (!email.trim()) local.email = "Enter your email address.";
    if (mode === "password" && !password) local.password = "Enter your password.";
    if (Object.keys(local).length) { setFe(local); setBusy(false); return; }
    try {
      if (mode === "password") { await passwordLogin(email, password); window.location.assign("/account"); return; }
      await magicLink(email); setSent(true);
    } catch (x) { setErr(errMsg(x)); setFe(fieldErrors(x)); }
    setBusy(false);
  }

  return (
    <div>
      <Tabs label="Sign-in method" value={mode} onChange={(m) => { setMode(m); setErr(null); setSent(false); }} tabs={[{ id: "password", label: "Password" }, { id: "magic", label: "Email link" }]} />
      <form onSubmit={submit} noValidate data-testid="login-form" role="tabpanel" id={`panel-${mode}`} aria-labelledby={`tab-${mode}`}>
        {err && <Alert tone="error" data-testid="login-error">{err}</Alert>}
        {sent && <Alert tone="success" data-testid="magic-sent">Check your email. We sent a sign-in link{email ? ` to ${email}` : ""}. It expires soon.</Alert>}
        <Field id="login-email" label="Email" error={fe.email}><Input name="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} data-testid="login-email" /></Field>
        {mode === "password" && <Field id="login-password" label="Password" error={fe.password}><Input name="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} data-testid="login-password" /></Field>}
        <Button type="submit" block disabled={busy} data-testid="login-submit">{busy ? "Signing in..." : mode === "password" ? "Sign in" : "Send sign-in link"}</Button>
      </form>
    </div>
  );
}

export function SignupForm() {
  const [v, setV] = useState({ name: "", email: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [fe, setFe] = useState<FieldErrors>({});
  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [k]: e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setErr(null); setFe({});
    const local: FieldErrors = {};
    if (!v.email.includes("@")) local.email = "Enter a valid email address.";
    if (v.password.length < 8) local.password = "Use at least 8 characters.";
    if (Object.keys(local).length) { setFe(local); return; }
    setBusy(true);
    try {
      await api("/api/auth/signup", { method: "POST", json: v });
      await passwordLogin(v.email, v.password);
      window.location.assign("/account");
    } catch (x) { setErr(errMsg(x)); setFe(fieldErrors(x)); setBusy(false); }
  }
  return (
    <form onSubmit={submit} noValidate data-testid="signup-form">
      {err && <Alert tone="error" data-testid="signup-error">{err}</Alert>}
      <Field id="su-name" label="Full name" error={fe.name}><Input name="name" autoComplete="name" value={v.name} onChange={set("name")} data-testid="signup-name" /></Field>
      <Field id="su-email" label="Email" error={fe.email}><Input name="email" type="email" autoComplete="email" required value={v.email} onChange={set("email")} data-testid="signup-email" /></Field>
      <Field id="su-password" label="Password" hint="At least 8 characters." error={fe.password}><Input name="password" type="password" autoComplete="new-password" required value={v.password} onChange={set("password")} data-testid="signup-password" /></Field>
      <Button type="submit" block disabled={busy} data-testid="signup-submit">{busy ? "Creating account..." : "Create account"}</Button>
    </form>
  );
}

export function SignOutButton() {
  const [busy, setBusy] = useState(false);
  return <Button variant="secondary" disabled={busy} data-testid="signout" onClick={async () => { setBusy(true); await signOut(); window.location.assign("/"); }}>Sign out</Button>;
}

export function AcceptInviteForm({ token }: { token: string }) {
  const [v, setV] = useState({ name: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  async function submit(e: React.FormEvent) {
    e.preventDefault(); setErr(null);
    if (v.password.length < 8) { setErr("Use a password of at least 8 characters."); return; }
    setBusy(true);
    try { await api("/api/auth/accept-invite", { method: "POST", json: { token, password: v.password, name: v.name || undefined } }); setDone(true); }
    catch (x) { setErr(errMsg(x)); }
    setBusy(false);
  }
  if (done) return <Alert tone="success" data-testid="invite-accepted">Your account is ready. <a href="/login">Sign in</a></Alert>;
  return (
    <form onSubmit={submit} noValidate data-testid="accept-invite-form">
      {err && <Alert tone="error" data-testid="invite-error">{err}</Alert>}
      <Field id="ai-name" label="Full name"><Input value={v.name} autoComplete="name" onChange={(e) => setV({ ...v, name: e.target.value })} data-testid="invite-name" /></Field>
      <Field id="ai-pw" label="Choose a password" hint="At least 8 characters."><Input type="password" autoComplete="new-password" value={v.password} onChange={(e) => setV({ ...v, password: e.target.value })} data-testid="invite-password" /></Field>
      <Button type="submit" block disabled={busy} data-testid="invite-accept-submit">{busy ? "Saving..." : "Create my account"}</Button>
    </form>
  );
}
