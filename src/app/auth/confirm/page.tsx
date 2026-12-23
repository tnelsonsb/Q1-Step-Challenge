import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Shell } from "@/components/shell";
import { ConfirmButton } from "./confirm-button";

export const metadata: Metadata = { title: "Finish signing in" };

/** Email scanners open links. Waiting for a tap keeps them from spending the one-time token. */
export default async function ConfirmPage({ searchParams }: PageProps<"/auth/confirm">) {
  const { token_hash: token } = await searchParams;
  if (typeof token !== "string") redirect("/login?error=link");
  return (
    <Shell>
      <section className="panel stack">
        <h1>Finish signing in</h1>
        <p>Continue to the Maui Movement Trail on this device.</p>
        <ConfirmButton token={token} />
      </section>
    </Shell>
  );
}
