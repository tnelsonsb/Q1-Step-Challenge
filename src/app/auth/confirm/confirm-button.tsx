"use client";

import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

export function ConfirmButton({ token }: { token: string }) {
  const [busy, setBusy] = useState(false);
  async function confirm() {
    setBusy(true);
    const failed = await createClient().auth.verifyOtp({ token_hash: token, type: "email" }).then((r) => r.error, () => true);
    location.replace(failed ? "/login?error=link" : "/");
  }
  return <button className="button button-primary" onClick={confirm} disabled={busy}>{busy ? "Signing in…" : "Sign in"}</button>;
}
