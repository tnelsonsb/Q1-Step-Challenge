import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { Shell } from "@/components/shell";
import { getMe, isSignedIn } from "@/lib/api";
import { deadline } from "@/lib/format";
import { JoinForm } from "./join-form";

export const metadata: Metadata = { title: "Join" };

export default async function JoinPage() {
  const me = (await isSignedIn()) ? await getMe() : undefined;
  if (me?.enrolled) redirect("/");
  if (me?.removed) {
    return (
      <Shell me={me}>
        <section className="panel stack">
          <h1>You are not in the challenge</h1>
          <p>An organizer removed this account. Contact them if you think that is a mistake.</p>
        </section>
      </Shell>
    );
  }
  if (me && !me.registration_open) {
    return (
      <Shell me={me}>
        <section className="panel stack">
          <h1>Registration has closed</h1>
          <p>New signups ended {deadline(me.registration_closes_at)}. If you already joined, sign out and sign in with the email you used then.</p>
        </section>
      </Shell>
    );
  }
  return (
    <Shell me={me}>
      <section className="panel stack">
        <h1>Join the challenge</h1>
        <JoinForm signedIn={Boolean(me)} />
        <p className="hint">You can join through Sunday, March 28 and report the whole week you join in, including activity from before you signed up.</p>
      </section>
      {!me && <p>Already joined? <Link href="/login">Sign in</Link></p>}
    </Shell>
  );
}
