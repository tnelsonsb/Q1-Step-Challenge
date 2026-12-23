import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Shell } from "@/components/shell";
import { isSignedIn } from "@/lib/api";
import { LoginForm } from "./login-form";

export const metadata: Metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: PageProps<"/login">) {
  if (await isSignedIn()) redirect("/");
  const { error } = await searchParams;
  return (
    <Shell>
      <div className="welcome">
        <h1>Walk Maui, one week at a time</h1>
        <p>Twelve virtual stops from Wailea to Haleakalā. Track your steps, report each week and earn your way into prize drawings. For Hyatt Regency Maui staff.</p>
      </div>
      <section className="panel">
        <LoginForm linkFailed={error === "link"} />
      </section>
    </Shell>
  );
}
