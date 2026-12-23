import { plural, steps } from "@/lib/format";
import type { Badge, NextBadge, Report } from "@/lib/types";

export const badgeName = (badge: Badge) => (badge === "stretch" ? "Weekly stretch badge" : "Weekly milestone badge");

export function ScoreBreakdown({ report }: { report: Report }) {
  return (
    <table className="breakdown">
      <caption className="sr-only">Score breakdown</caption>
      <tbody>
        <tr><th scope="row">Tracked steps</th><td>{steps(report.tracked_steps)}</td></tr>
        <tr><th scope="row">Swimming, {plural(report.swim_minutes, "minute")}</th><td>+{steps(report.swim_credit)}</td></tr>
        <tr><th scope="row">Biking, {plural(report.bike_minutes, "minute")}</th><td>+{steps(report.bike_credit)}</td></tr>
      </tbody>
      <tfoot><tr><th scope="row">Credited steps</th><td>{steps(report.credited_steps)}</td></tr></tfoot>
    </table>
  );
}

export function nextBadgeText(next: NextBadge) {
  return `${badgeName(next.badge)}, at ${steps(next.threshold)} credited steps in one week. You were ${steps(next.remaining)} short in your latest report.`;
}

export function Earned({ qualifies, badge, prize, pending }: { qualifies: boolean; badge: Badge | null; prize: string | null; pending: boolean }) {
  return (
    <ul className="earned">
      <li data-yes={qualifies}>{qualifies ? (pending ? "One finale entry once published" : "One finale entry") : "No finale entry (needs 35,000)"}</li>
      {prize && (
        <li data-yes={qualifies}>
          {qualifies ? (pending ? "On track for this week’s prize drawing" : "Qualified for this week’s prize drawing") : "Did not reach this week’s prize drawing"}
        </li>
      )}
      {badge && <li data-yes>{badgeName(badge)}</li>}
    </ul>
  );
}
