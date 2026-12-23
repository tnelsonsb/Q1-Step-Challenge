"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

export function Nav({ enrolled, organizer }: { enrolled: boolean; organizer: boolean }) {
  const path = usePathname();
  const links = [
    ...(enrolled ? [["/", "Home"], ["/report", "Report"], ["/progress", "My progress"]] : []),
    ["/standings", "Standings"],
    ...(organizer ? [["/organizer", "Organizer"]] : []),
  ];
  return (
    <nav aria-label="Main" className="nav">
      {links.map(([href, label]) => (
        <Link key={href} href={href} aria-current={(href === "/" ? path === "/" : path.startsWith(href)) ? "page" : undefined}>
          {label}
        </Link>
      ))}
    </nav>
  );
}
