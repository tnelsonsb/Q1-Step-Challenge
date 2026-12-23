import Link from "next/link";
import type { ReactNode } from "react";
import { Shell } from "@/components/shell";
import { requireOrganizer } from "@/lib/api";

export default async function OrganizerLayout({ children }: { children: ReactNode }) {
  const me = await requireOrganizer();
  return (
    <Shell me={me} wide>
      <nav className="subnav" aria-label="Organizer">
        <Link href="/organizer">Weeks</Link>
        <Link href="/organizer/people">People</Link>
        <Link href="/organizer/finale">Finale</Link>
        <Link href="/organizer/settings">Settings</Link>
      </nav>
      {children}
    </Shell>
  );
}
