import Link from "next/link";
import type { ReactNode } from "react";
import { signOut } from "@/app/actions";
import type { Me } from "@/lib/types";
import { Nav } from "./nav";

export function Shell({ me, wide, children }: { me?: Me; wide?: boolean; children: ReactNode }) {
  const inside = me && (me.enrolled || me.is_organizer);
  return (
    <>
      <a href="#main" className="skip">Skip to content</a>
      <header className="masthead">
        <Link href="/" className="brand">
          <span>Maui Movement Trail</span>
          <small>Hyatt Regency Maui</small>
        </Link>
        {inside && <Nav enrolled={me.enrolled} organizer={me.is_organizer} />}
      </header>
      <main id="main" className={wide ? "page page-wide" : "page"}>{children}</main>
      <footer className="footer">
        {inside && <Link href="/rules">How scoring works</Link>}
        {me && <form action={signOut}><button className="link">Sign out</button></form>}
      </footer>
    </>
  );
}
