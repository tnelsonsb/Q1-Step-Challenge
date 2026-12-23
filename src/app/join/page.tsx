import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { join } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { Field } from "@/components/field";
import { Shell } from "@/components/shell";
import { getMe } from "@/lib/api";
import { deadline } from "@/lib/format";

export const metadata: Metadata = { title: "Join" };

export default async function JoinPage() {
  const me = await getMe();
  if (me.enrolled) redirect("/");
  return (
    <Shell me={me}>
      {me.registration_open ? (
        <section className="panel stack">
          <h1>Join the challenge</h1>
          <ActionForm action={join} submit="Join the trail" pendingLabel="Joining…">
            <Field id="display_name" name="display_name" label="Display name" required minLength={2} maxLength={40} autoComplete="nickname"
              hint="Coworkers see this in the standings. Your email stays private." />
            <Field id="code" name="code" label="Staff signup code" required maxLength={64} autoComplete="off" autoCapitalize="characters" spellCheck={false}
              hint="Your organizer or department can give you the code." />
          </ActionForm>
          <p className="hint">Registration closes {deadline(me.registration_closes_at)}. You can report the whole week you join in, including activity from before you signed up.</p>
        </section>
      ) : (
        <section className="panel stack">
          <h1>Registration has closed</h1>
          <p>New signups ended {deadline(me.registration_closes_at)}. If you already joined, sign out and sign in with the email you used then.</p>
        </section>
      )}
    </Shell>
  );
}
