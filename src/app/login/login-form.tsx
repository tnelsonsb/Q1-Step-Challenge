"use client";

import { useState, type FormEvent } from "react";
import { Field } from "@/components/field";
import { createClient } from "@/lib/supabase/client";

function explain(error: { status?: number; code?: string }, organizer: boolean) {
  if (error.status === 429) return "Too many tries right now. Wait a few minutes, then try again.";
  if (error.code === "invalid_credentials" || error.code === "validation_failed") {
    return organizer ? "That email and password do not match." : "That email and PIN do not match. Forgot your PIN? Ask your organizer for a new one.";
  }
  return "Sign-in is not responding. Check your connection and try again.";
}

export function LoginForm() {
  const [organizer, setOrganizer] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  // Signing in from the browser keeps Supabase's per-address limits per visitor, not per server.
  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    setBusy(true);
    setError("");
    try {
      const result = await createClient().auth.signInWithPassword({
        email: String(data.get("email")).trim(), password: String(data.get("secret")).trim(),
      });
      if (!result.error) return location.replace("/");
      setError(explain(result.error, organizer));
    } catch {
      setError(explain({}, organizer));
    }
    setBusy(false);
  }

  return (
    <form onSubmit={signIn} className="stack">
      <h2>Sign in</h2>
      <Field id="email" label="Email" type="email" name="email" autoComplete="username" inputMode="email" required />
      <Field key={String(organizer)} id="secret" label={organizer ? "Password" : "PIN"} type="password" name="secret" autoComplete="current-password" required
        {...(!organizer && { inputMode: "numeric", maxLength: 6, className: "code" })} />
      {error && <p role="alert" className="notice notice-error">{error}</p>}
      <button className="button button-primary" disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>
      <button type="button" className="link" onClick={() => { setOrganizer(!organizer); setError(""); }}>
        {organizer ? "Use a PIN instead" : "Organizer? Use a password"}
      </button>
    </form>
  );
}
