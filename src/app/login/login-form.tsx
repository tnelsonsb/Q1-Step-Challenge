"use client";

import { useState, type FormEvent } from "react";
import { Field } from "@/components/field";
import { createClient } from "@/lib/supabase/client";

function explain(error: { status?: number; code?: string }) {
  if (error.status === 429) return "Too many tries right now. Wait a few minutes, then try again.";
  if (error.code === "otp_expired") return "That code is wrong or has expired. Check the newest email or send another code.";
  if (error.code === "email_address_invalid" || error.code === "validation_failed") return "Check the email address and try again.";
  return "Sign-in is not responding. Check your connection and try again.";
}

export function LoginForm({ linkFailed }: { linkFailed: boolean }) {
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(linkFailed ? "That sign-in link has expired or was already used. Send yourself a new code." : "");

  async function run(work: () => Promise<{ error: { status?: number; code?: string } | null }>, done: () => void) {
    setBusy(true);
    setError("");
    try {
      const result = await work();
      if (result.error) { setError(explain(result.error)); setBusy(false); return; }
      done();
    } catch {
      setError(explain({}));
      setBusy(false);
    }
  }

  const send = (event?: FormEvent) => {
    event?.preventDefault();
    return run(
      () => createClient().auth.signInWithOtp({ email: email.trim(), options: { emailRedirectTo: `${location.origin}/auth/callback` } }),
      () => { setSent(true); setBusy(false); },
    );
  };

  const verify = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const token = String(new FormData(event.currentTarget).get("code")).replace(/\s/g, "");
    return run(
      () => createClient().auth.verifyOtp({ email: email.trim(), token, type: "email" }),
      () => location.replace("/"),
    );
  };

  const message = error && <p role="alert" className="notice notice-error">{error}</p>;

  if (!sent) {
    return (
      <form onSubmit={send} className="stack">
        <h2>Sign in or sign up</h2>
        <Field id="email" label="Email" type="email" name="email" autoComplete="email" inputMode="email" required
          value={email} onChange={(e) => setEmail(e.target.value)}
          hint="A personal address is fine. We’ll email you a sign-in code, so there’s no password." />
        {message}
        <button className="button button-primary" disabled={busy}>{busy ? "Sending…" : "Email me a code"}</button>
      </form>
    );
  }
  return (
    <form onSubmit={verify} className="stack">
      <h2>Check your email</h2>
      <p role="status">We sent a code to <b>{email.trim()}</b>. Enter it here or tap the link in the email.</p>
      <Field id="code" label="Sign-in code" name="code" inputMode="numeric" autoComplete="one-time-code" required autoFocus className="code" maxLength={10} />
      {message}
      <button className="button button-primary" disabled={busy}>{busy ? "Checking…" : "Sign in"}</button>
      <div className="row">
        <button type="button" className="link" disabled={busy} onClick={() => send()}>Send a new code</button>
        <button type="button" className="link" disabled={busy} onClick={() => { setSent(false); setError(""); }}>Use a different email</button>
      </div>
    </form>
  );
}
