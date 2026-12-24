import type { Metadata } from "next";
import Link from "next/link";
import { changePin, rename } from "@/app/actions";
import { ActionForm } from "@/components/action-form";
import { Field } from "@/components/field";
import { Earned, ScoreBreakdown, nextBadgeText } from "@/components/score";
import { Shell } from "@/components/shell";
import { call, requireParticipant } from "@/lib/api";
import { deadline, hawaiiDay, steps, weekRange } from "@/lib/format";
import type { Progress, ProgressWeek } from "@/lib/types";

export const metadata: Metadata = { title: "My progress" };

const STATE: Record<ProgressWeek["state"], string> = {
  published: "Published", pending: "Pending", excluded: "Not counted", missed: "No report", open: "Report due", in_progress: "In progress",
};

function Week({ week }: { week: ProgressWeek }) {
  const { report, published } = week;
  return (
    <li className="panel stack">
      <div className="week-head">
        <h3>{week.stop_name}<small>{weekRange(week.week_start)}</small></h3>
        <span className={`tag tag-${week.state}`}>{STATE[week.state]}</span>
      </div>
      {published && <p><b>{steps(published.credited_steps)}</b> credited steps, rank <b>{published.rank}</b></p>}
      {week.state === "pending" && <p><b>{steps(report!.credited_steps)}</b> credited steps, waiting for organizers to publish.</p>}
      {week.state === "open" && <p>Due {deadline(week.closes_at)}. <Link href="/report">Report this week</Link></p>}
      {week.state === "in_progress" && <p>Reporting opens {hawaiiDay(week.opens_at)}.</p>}
      {week.state === "missed" && <p>No report was submitted before the deadline.</p>}
      {week.state === "excluded" && <p>An organizer left this report out of the standings. Ask them if you have questions.</p>}
      {(published || week.state === "pending") && (
        <Earned pending={!published} drawing={week.drawing} qualifies={(published ?? report)!.qualifies} badge={(published ?? report)!.badge} />
      )}
      {report && (
        <details>
          <summary>Submitted totals</summary>
          <ScoreBreakdown report={report} />
          {report.adjusted && <p className="hint">An organizer corrected these totals.</p>}
          {published && (report.credited_steps !== published.credited_steps || report.status === "excluded") && (
            <p className="hint">A correction is waiting to be published. The standings still show {steps(published.credited_steps)}.</p>
          )}
        </details>
      )}
    </li>
  );
}

export default async function ProgressPage() {
  const me = await requireParticipant();
  const progress = await call<Progress>("get_progress");
  const entries = progress.season?.finale_entries ?? 0;

  return (
    <Shell me={me}>
      <h1>My progress</h1>
      <section className="panel stack" aria-label="Season summary">
        <dl className="facts">
          <div><dt>Season</dt><dd>{progress.season ? <>{steps(progress.season.total)} credited steps, rank {progress.season.rank}</> : "Nothing published yet"}</dd></div>
          <div>
            <dt>Finale entries</dt>
            <dd>
              {entries} of 6
              <span className="ticks" aria-hidden>{Array.from({ length: 6 }, (_, i) => <i key={i} data-on={i < entries} />)}</span>
            </dd>
          </div>
          <div>
            <dt>Next badge</dt>
            <dd>
              {progress.next_badge
                ? nextBadgeText(progress.next_badge)
                : progress.has_report ? "You earned both badges in your latest report. Next week starts fresh." : "Weekly milestone badge, at 60,000 credited steps in one week."}
            </dd>
          </div>
        </dl>
        <p className="hint">Season totals and finale entries count published weeks only. Each week with 35,000 or more earns one finale entry, up to six.</p>
      </section>

      <h2>Week by week</h2>
      <p className="hint">On prize weeks, 35,000 credited steps earns one drawing entry, 60,000 earns two and 90,000 earns three.</p>
      {progress.weeks.length === 0
        ? <p className="panel">Your first week is {weekRange(progress.first_week)}.</p>
        : <ol className="weeks">{progress.weeks.map((w) => <Week key={w.week_start} week={w} />)}</ol>}

      <details>
        <summary>Change display name</summary>
        <ActionForm action={rename} submit="Save name" tone="quiet">
          <Field id="display_name" name="display_name" label="Display name" defaultValue={progress.display_name} required minLength={2} maxLength={40} />
        </ActionForm>
      </details>
      {!me.is_organizer && (
        <details>
          <summary>Change PIN</summary>
          <ActionForm action={changePin} submit="Save PIN" tone="quiet">
            <Field id="current" name="current" label="Current PIN" type="password" inputMode="numeric" autoComplete="current-password" required maxLength={6} className="code" />
            <Field id="new" name="new" label="New 6-digit PIN" inputMode="numeric" autoComplete="new-password" required maxLength={6} className="code" />
          </ActionForm>
        </details>
      )}
    </Shell>
  );
}
