"use client";

import { useState } from "react";
import { join } from "@/app/actions";
import { ActionForm, type ActionState } from "@/components/action-form";
import { Field } from "@/components/field";
import { PIN_RULE, pinOk } from "@/lib/pin";
import { createClient } from "@/lib/supabase/client";

async function createAccount(email: string, pin: string): Promise<string | undefined> {
  if (!pinOk(pin)) return PIN_RULE;
  try {
    const { data, error } = await createClient().auth.signUp({ email, password: pin });
    if (error?.code === "user_already_exists" || error?.code === "email_exists") {
      return "That email already has an account. Go back and sign in, or ask your organizer for help.";
    }
    if (error?.status === 429) return "Too many tries right now. Wait a few minutes, then try again.";
    if (error?.code === "email_address_invalid" || error?.code === "validation_failed") return "Check the email address and try again.";
    if (error) return "Your account was not created. Check your connection and try again.";
    if (!data.session) return "Signups are not set up yet. Tell your organizer that email confirmation is still on.";
  } catch {
    return "Your account was not created. Check your connection and try again.";
  }
}

/** Creates the account, then joins. If only the second part fails, a retry skips the first. */
export function JoinForm({ signedIn }: { signedIn: boolean }) {
  const [hasAccount, setHasAccount] = useState(signedIn);

  async function submit(state: ActionState, data: FormData): Promise<ActionState> {
    if (!hasAccount) {
      const error = await createAccount(String(data.get("email")).trim(), String(data.get("pin")).trim());
      if (error) return { error };
      setHasAccount(true);
    }
    return join(state, data);
  }

  return (
    <ActionForm action={submit} submit="Join the trail" pendingLabel="Joining…">
      {hasAccount ? <p className="hint">Your account is ready. Finish with your name and the staff signup code.</p> : (
        <>
          <Field id="email" name="email" label="Email" type="email" inputMode="email" autoComplete="username" required
            hint="Check it carefully. You sign in with it, and organizers use it to send updates and prize news." />
          <Field id="pin" name="pin" label="Choose a 6-digit PIN" inputMode="numeric" autoComplete="new-password" required maxLength={6} className="code"
            hint="You need it to sign in on another device. Avoid birthdays and PINs you use elsewhere." />
        </>
      )}
      <Field id="display_name" name="display_name" label="Display name" required minLength={2} maxLength={40} autoComplete="nickname"
        hint="Coworkers see this in the standings, such as Leilani K. Your email stays private." />
      <Field id="code" name="code" label="Staff signup code" required maxLength={64} autoComplete="off" autoCapitalize="characters" spellCheck={false}
        hint="Your organizer or department can give you the code." />
    </ActionForm>
  );
}
