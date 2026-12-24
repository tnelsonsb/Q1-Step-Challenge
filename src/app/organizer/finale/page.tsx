import type { Metadata } from "next";
import Link from "next/link";
import { AwardForm, EntrantTable, StandingAward, VoidedAwards } from "@/components/award-panel";
import { call, requireOrganizer } from "@/lib/api";
import { longDate, plural, steps, weekRange } from "@/lib/format";
import type { OrgFinale } from "@/lib/types";

export const metadata: Metadata = { title: "Finale" };
const CERTIFICATE = "Trilogy Sailing gift certificate";

export default async function FinalePage() {
  await requireOrganizer();
  const f = await call<OrgFinale>("org_finale");
  const ready = f.blockers.length === 0;
  const tickets = f.drawing_pool.reduce((sum, e) => sum + e.tickets, 0);
  const fallback = f.drawing_pool.some((e) => e.fallback);

  return (
    <>
      <h1>Finale</h1>
      <p>Planned for {longDate(f.finale_date)}. One certificate goes to the highest season total and one to a weighted drawing.</p>
      {!ready && (
        <div className="notice">
          <p>Winners can be recorded once every week is published and up to date. Still open:</p>
          <ul>{f.blockers.map((b) => <li key={b.week_start}><Link href={`/organizer/weeks/${b.week_start}`}>{weekRange(b.week_start)}</Link>{b.published ? ", corrections to republish" : ", not published"}</li>)}</ul>
        </div>
      )}

      <section className="panel stack" aria-labelledby="top">
        <h2 id="top">1. Highest season total</h2>
        {f.leaders.length === 0 ? <p>No published results yet.</p> : (
          <>
            <p>{f.leaders.length > 1 ? `${f.leaders.length} people share first place. Draw one winner from this pool.` : ready ? "One person holds first place." : "Current leader. This can change until every week is published."}</p>
            <EntrantTable entrants={f.leaders} caption="Rank 1" />
            {f.top_award ? <StandingAward award={f.top_award} /> : ready && <AwardForm slot="trilogy_top" prize={CERTIFICATE} entrants={f.leaders} />}
          </>
        )}
      </section>

      <section className="panel stack" aria-labelledby="drawing">
        <h2 id="drawing">2. Consistency drawing</h2>
        {!f.top_award ? <p>Record the first certificate to see this pool. Its winner is left out.</p>
          : f.drawing_pool.length === 0 ? <p>Nobody else has a verified weekly report.</p> : (
            <>
              <p>{fallback ? "Nobody else earned a finale entry, so this fallback list has everyone else with a verified weekly report, one ticket each." : `${plural(tickets, "ticket")} across ${plural(f.drawing_pool.length, "person", "people")}. Weight the drawing by ticket count.`}</p>
              <EntrantTable entrants={f.drawing_pool} caption={f.drawing_award ? "Pool when the winner was recorded" : "Eligible entries"} />
              <p><a href="/organizer/export?type=finale" download>Download eligible entries (CSV)</a></p>
              {f.drawing_award ? <StandingAward award={f.drawing_award} /> : ready && <AwardForm slot="trilogy_drawing" prize={CERTIFICATE} entrants={f.drawing_pool} />}
            </>
          )}
      </section>
      <VoidedAwards awards={f.voided_awards} />

      <h2>Finale entries so far</h2>
      {f.ticket_counts.length === 0 ? <p className="hint">Counts appear after the first week is published.</p> : (
        <div className="scroll">
          <table className="data">
            <caption>Each published week earns one entry at 35,000, two at 60,000 or three at 90,000</caption>
            <thead><tr><th scope="col">Name</th><th scope="col" className="num">Season total</th><th scope="col" className="num">Qualified weeks</th><th scope="col" className="num">Entries</th></tr></thead>
            <tbody>{f.ticket_counts.map((t) => (
              <tr key={t.user_id}><th scope="row">{t.display_name}</th><td className="num">{steps(t.credited_steps)}</td><td className="num">{t.qualified_weeks}</td><td className="num">{t.tickets}</td></tr>
            ))}</tbody>
          </table>
        </div>
      )}
      <p><a href="/organizer/export?type=season" download>Download season standings (CSV)</a></p>
    </>
  );
}
