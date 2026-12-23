import Link from "next/link";
import { Destination } from "@/components/destination";
import { Shell } from "@/components/shell";
import { call, requireParticipant } from "@/lib/api";
import { deadline, hawaiiDay, longDate, steps, weekRange } from "@/lib/format";
import type { Home } from "@/lib/types";

export default async function HomePage() {
  const me = await requireParticipant();
  const home = await call<Home>("get_home");
  const week = home.report_week;
  const latest = home.latest_published;

  return (
    <Shell me={me}>
      <Destination
        stop={home.stop}
        total={home.stops.length}
        eyebrow={{ before: "First stop", active: "This week’s stop", finished: "Final stop" }[home.phase]}
      />

      {home.phase === "before" && <p className="lede">You’re in, {me.display_name}. The trail starts {longDate(home.launch_date)}.</p>}

      {week ? (
        <section className="panel stack" aria-labelledby="report-heading">
          <h2 id="report-heading">
            {week.is_open ? (week.report ? "Your report is in" : "Report your week") : "Next report"}
          </h2>
          <dl className="facts">
            <div><dt>Week</dt><dd>{week.stop_name}, {weekRange(week.week_start)}</dd></div>
            {week.is_open && week.report && <div><dt>Score</dt><dd>{steps(week.report.credited_steps)} credited steps, pending review</dd></div>}
            {!week.is_open && <div><dt>Opens</dt><dd>{hawaiiDay(week.opens_at)}</dd></div>}
            <div><dt>Deadline</dt><dd>{deadline(week.closes_at)}</dd></div>
          </dl>
          {week.is_open
            ? <Link href="/report" className="button button-primary">{week.report ? "Update this report" : `Report ${weekRange(week.week_start)}`}</Link>
            : <p className="hint">Keep your tracker on. You’ll enter the whole week’s totals at once.</p>}
        </section>
      ) : (
        <section className="panel stack">
          <h2>Reporting is finished</h2>
          <p>Mahalo for walking the trail. The finale is planned for {longDate(home.finale_date)}.</p>
        </section>
      )}

      {latest ? (
        <section className="panel stack" aria-labelledby="latest-heading">
          <h2 id="latest-heading">Latest published week</h2>
          <p>
            {latest.stop_name}, {weekRange(latest.week_start)}.{" "}
            {latest.rank
              ? <>You ranked <b>{latest.rank}</b> with <b>{steps(latest.credited_steps ?? 0)}</b> credited steps.</>
              : "You have no published result for this week."}
          </p>
          <p><Link href={`/standings?week=${latest.week_start}`}>See the standings</Link></p>
        </section>
      ) : home.phase !== "before" && (
        <p className="hint">Standings appear here once organizers publish the first week.</p>
      )}
    </Shell>
  );
}
