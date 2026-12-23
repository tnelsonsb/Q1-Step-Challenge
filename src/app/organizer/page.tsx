import type { Metadata } from "next";
import Link from "next/link";
import { call, requireOrganizer } from "@/lib/api";
import { hawaiiDay, plural, weekRange } from "@/lib/format";
import type { OrgOverview } from "@/lib/types";

export const metadata: Metadata = { title: "Organizer" };

type Week = OrgOverview["weeks"][number];

function status(w: Week): [tag: string, label: string] {
  if (w.unpublished_changes > 0) return ["ready", "Republish needed"];
  if (w.state === "published") return ["published", "Published"];
  if (w.state === "ready") return ["ready", "Ready to review"];
  if (w.state === "reporting") return ["open", "Reporting open"];
  if (w.state === "current") return ["in_progress", "This week"];
  return ["upcoming", "Upcoming"];
}

export default async function OrganizerPage() {
  const me = await requireOrganizer();
  const overview = await call<OrgOverview>("org_overview");
  return (
    <>
      <h1>Weeks</h1>
      <p>
        {plural(overview.participants, "participant")} enrolled.{" "}
        <a href="/organizer/export?type=season" download>Download season standings (CSV)</a>
      </p>
      {!me.enrolled && me.registration_open && overview.signup_code_set && <p><Link href="/join">Join as a participant too</Link></p>}
      {!overview.signup_code_set && (
        <p className="notice notice-error">Nobody can join yet. <Link href="/organizer/settings">Set the staff signup code.</Link></p>
      )}
      <ol className="weeks">
        {overview.weeks.map((w) => {
          const [tag, label] = status(w);
          return (
            <li key={w.week_start} className="panel org-week">
              <div className="week-head">
                <h2><Link href={`/organizer/weeks/${w.week_start}`}>{weekRange(w.week_start)}</Link><small>{w.stop_name}</small></h2>
                <span className={`tag tag-${tag}`}>{label}</span>
              </div>
              <p className="hint">
                {w.state === "upcoming" || w.state === "current" ? `Review from ${hawaiiDay(w.closes_at)}` : plural(w.reports, "report")}
                {w.prize_name && `. ${w.prize_name}`}
                {w.prize_name && w.state === "published" && (w.award ? `, won by ${w.award}` : ", no winner recorded")}
              </p>
            </li>
          );
        })}
      </ol>
    </>
  );
}
