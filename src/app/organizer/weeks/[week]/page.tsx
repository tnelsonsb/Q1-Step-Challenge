import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { correctReport, publishWeek, setReportStatus } from "../../actions";
import { ActionForm } from "@/components/action-form";
import { AwardForm, EntrantTable, StandingAward, VoidedAwards } from "@/components/award-panel";
import { Field } from "@/components/field";
import { RuleError, call, requireOrganizer } from "@/lib/api";
import { deadline, hawaiiDateTime, isWeek, plural, steps, weekRange } from "@/lib/format";
import type { AuditEntry, OrgReport, OrgWeek } from "@/lib/types";

export const metadata: Metadata = { title: "Review week" };

const ACTIONS: Record<string, string> = {
  report_corrected: "Corrected", report_excluded: "Excluded", report_restored: "Restored",
  week_published: "Published", week_republished: "Republished", award_recorded: "Winner recorded",
  award_voided: "Award voided", trail_content_changed: "Trail content changed",
};

const totals = (t: { tracked_steps: number; swim_minutes: number; bike_minutes: number; credited_steps: number }) =>
  `${steps(t.tracked_steps)} steps, ${t.swim_minutes} swim min, ${t.bike_minutes} bike min = ${steps(t.credited_steps)}`;

function ReportRow({ report: r, closed, published }: { report: OrgReport; closed: boolean; published: boolean }) {
  const excluded = r.status === "excluded";
  const live = excluded ? null : r.credited_steps;
  return (
    <li className="panel stack">
      <div className="week-head">
        <h3>{r.display_name}<small>{r.email}</small></h3>
        <span>
          {excluded && <span className="tag tag-excluded">Excluded</span>}{" "}
          {r.adjusted && <span className="tag tag-ready">Corrected</span>}
        </span>
      </div>
      <dl className="numbers">
        <div><dt>Steps</dt><dd>{steps(r.tracked_steps)}</dd></div>
        <div><dt>Swim {r.swim_minutes} min</dt><dd>+{steps(r.swim_credit)}</dd></div>
        <div><dt>Bike {r.bike_minutes} min</dt><dd>+{steps(r.bike_credit)}</dd></div>
        <div><dt>Credited</dt><dd><b>{steps(r.credited_steps)}</b></dd></div>
      </dl>
      {r.original && <p className="hint">Submitted as {totals(r.original)}.</p>}
      {published && live !== r.published_credited_steps && (
        <p className="hint">Standings still show {r.published_credited_steps === null ? "no result" : steps(r.published_credited_steps)}. Republish to update them.</p>
      )}
      {closed && (
        <div className="row">
          <details>
            <summary>Correct totals</summary>
            <ActionForm action={correctReport} submit="Save correction">
              <input type="hidden" name="report" value={r.id} />
              <Field id={`steps-${r.id}`} name="steps" label="Device-tracked steps" inputMode="numeric" defaultValue={r.tracked_steps} required />
              <Field id={`swim-${r.id}`} name="swim" label="Swim minutes" inputMode="numeric" defaultValue={r.swim_minutes} />
              <Field id={`bike-${r.id}`} name="bike" label="Bike minutes" inputMode="numeric" defaultValue={r.bike_minutes} />
              <Field id={`why-${r.id}`} name="reason" label="Reason" required minLength={3} maxLength={500} />
            </ActionForm>
          </details>
          <details>
            <summary>{excluded ? "Restore report" : "Exclude report"}</summary>
            <ActionForm key={r.status} action={setReportStatus} submit={excluded ? "Restore" : "Exclude"} tone={excluded ? "quiet" : "danger"}>
              <input type="hidden" name="report" value={r.id} />
              <input type="hidden" name="status" value={excluded ? "active" : "excluded"} />
              <Field id={`status-${r.id}`} name="reason" label="Reason" required minLength={3} maxLength={500} />
            </ActionForm>
          </details>
        </div>
      )}
    </li>
  );
}

function AuditLine({ entry: e }: { entry: AuditEntry }) {
  const isReport = e.action.startsWith("report_");
  type T = Parameters<typeof totals>[0];
  return (
    <li>
      <b>{ACTIONS[e.action] ?? e.action}</b>{e.participant && ` ${e.participant}`} by {e.actor}, {hawaiiDateTime(e.at)}.
      {e.reason && ` Reason: ${e.reason}.`}
      {isReport && e.before && e.after && <span className="hint"><br />{totals(e.before as T)} ({String(e.before.status)}) → {totals(e.after as T)} ({String(e.after.status)})</span>}
    </li>
  );
}

export default async function ReviewWeek({ params }: PageProps<"/organizer/weeks/[week]">) {
  await requireOrganizer();
  const { week: param } = await params;
  if (!isWeek(param)) notFound();
  const week = await call<OrgWeek>("org_week", { p_week_start: param }).catch((error) => {
    if (error instanceof RuleError) notFound();
    throw error;
  });
  const published = week.revision > 0;
  const counted = week.reports.filter((r) => r.status === "active").length;
  const pool = week.pool.filter((e) => e.in_pool);
  const poolSize = `${plural(pool.length, "person", "people")} and ${plural(pool.reduce((sum, e) => sum + e.tickets, 0), "ticket")}`;

  return (
    <>
      <h1>{weekRange(week.week_start)}, {week.stop_name}</h1>
      <p>{plural(week.reports.length, "report")} from {plural(week.eligible_participants, "eligible participant")}.</p>

      <section className="panel stack" aria-labelledby="publish">
        <h2 id="publish">Publish</h2>
        {!week.closed ? (
          <p>Reporting closes {deadline(week.closes_at)}. You can review and publish after that.</p>
        ) : (
          <>
            {published && <p>Published {hawaiiDateTime(week.published_at!)}, revision {week.revision}.</p>}
            {published && week.unpublished_changes === 0 && <p className="hint">The standings match the reviewed reports.</p>}
            {(!published || week.unpublished_changes > 0) && (
              <ActionForm key={week.revision} action={publishWeek} submit={published ? "Republish week" : `Publish ${plural(counted, "result")}`} pendingLabel="Publishing…">
                <input type="hidden" name="week" value={week.week_start} />
                <input type="hidden" name="revision" value={week.revision} />
                {published ? (
                  <>
                    <p>{plural(week.unpublished_changes, "result")} changed since you published. Awards already recorded stay as they are.</p>
                    <Field id="republish-reason" name="reason" label="Reason for republishing" required minLength={3} maxLength={500} />
                  </>
                ) : <p>Check the reports below first. Publishing puts them in the shared standings.</p>}
              </ActionForm>
            )}
            {published && <p><a href={`/organizer/export?type=weekly&week=${week.week_start}`} download>Download standings (CSV)</a></p>}
          </>
        )}
      </section>

      {week.prize_name && (
        <section className="panel stack" aria-labelledby="prize">
          <h2 id="prize">Prize drawing</h2>
          <p>{week.prize_name} <span className="tag">{week.prize_type === "coffee" ? "Coffee" : "Merchandise"}</span></p>
          {!published ? <p className="hint">The pool appears once this week is published.</p>
            : week.pool.length === 0 ? <p>Nobody reached 35,000 credited steps this week.</p> : (
              <>
                {!week.award && <p className="hint">Draw outside the app with one ticket per entry: 35,000 credited steps earns one, 60,000 two and 90,000 three.</p>}
                <EntrantTable entrants={week.pool} showPool caption={week.award ? `Pool when the winner was recorded: ${poolSize}` : `${poolSize} in the drawing`} />
                <p><a href={`/organizer/export?type=pool&week=${week.week_start}`} download>Download eligible entries (CSV)</a></p>
                {week.award ? <StandingAward award={week.award} />
                  : week.unpublished_changes > 0 ? <p className="notice notice-error">Republish the corrected week before drawing a winner.</p>
                  : <AwardForm slot="weekly" week={week.week_start} prize={week.prize_name} entrants={week.pool} />}
              </>
            )}
          <VoidedAwards awards={week.voided_awards} />
        </section>
      )}

      <h2>Reports</h2>
      {!week.closed && week.reports.length > 0 && <p className="hint">Participants can still change these until the deadline.</p>}
      {week.reports.length === 0 ? <p className="panel">No reports yet.</p>
        : <ol className="weeks">{week.reports.map((r) => <ReportRow key={r.id} report={r} closed={week.closed} published={published} />)}</ol>}

      <h2>Change history</h2>
      {week.audit.length === 0 ? <p className="hint">Corrections, exclusions, publishing and awards are logged here.</p>
        : <ul className="audit">{week.audit.map((e) => <AuditLine key={e.id} entry={e} />)}</ul>}
    </>
  );
}
