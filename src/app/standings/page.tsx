import type { Metadata } from "next";
import Link from "next/link";
import { Destination } from "@/components/destination";
import { Shell } from "@/components/shell";
import { call, requireMember } from "@/lib/api";
import { hawaiiDateTime, plural, steps, weekRange } from "@/lib/format";
import type { PublishedWeek, Standing } from "@/lib/types";
import { WeekPicker } from "./week-picker";

export const metadata: Metadata = { title: "Standings" };

export default async function StandingsPage({ searchParams }: PageProps<"/standings">) {
  const me = await requireMember();
  const params = await searchParams;
  const season = params.view === "season";
  const weeks = await call<PublishedWeek[]>("published_weeks");

  if (weeks.length === 0) {
    return (
      <Shell me={me}>
        <section className="panel stack">
          <h1>Standings</h1>
          <p>No weeks are published yet. Organizers review reports after each Tuesday deadline and publish on Wednesday.</p>
        </section>
      </Shell>
    );
  }

  const week = weeks.find((w) => w.week_start === params.week) ?? weeks[0];
  const rows = season ? await call<Standing[]>("season_standings") : await call<Standing[]>("weekly_standings", { p_week_start: week.week_start });
  const mine = rows.find((r) => r.is_me);

  return (
    <Shell me={me}>
      <Destination stop={season ? weeks[0] : week} total={weeks[0].total_stops} heading="h2" eyebrow={season ? "Latest published stop" : "Published week"} />
      <h1>Standings</h1>
      <div className="tabs" role="group" aria-label="Standings view">
        <Link href={`/standings?week=${week.week_start}`} aria-current={season ? undefined : "true"}>Weekly</Link>
        <Link href="/standings?view=season" aria-current={season ? "true" : undefined}>Season</Link>
      </div>
      {season ? (
        <p className="hint">Total of {plural(weeks.length, "published week")}.</p>
      ) : (
        <div className="week-pick">
          <WeekPicker value={week.week_start} weeks={weeks.map((w) => ({ value: w.week_start, label: `${weekRange(w.week_start)}, ${w.stop_name}` }))} />
          <p className="hint">Published {hawaiiDateTime(week.published_at)}{week.revision > 1 && " with corrections"}</p>
        </div>
      )}
      {mine && <p className="mine">You’re ranked <b>{mine.rank}</b> of {rows.length} with <b>{steps(mine.credited_steps)}</b> credited steps.</p>}
      {me.enrolled && !mine && <p className="hint">You have no published result {season ? "yet" : "for this week"}.</p>}
      {rows.length === 0 ? <p className="panel">No reports counted for this week.</p> : (
        <table className="standings">
          <caption className="sr-only">{season ? "Season standings" : `Standings for ${week.stop_name}`}</caption>
          <thead><tr><th scope="col">Rank</th><th scope="col">Name</th><th scope="col">Credited steps</th></tr></thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.display_name} className={r.is_me ? "me" : undefined}>
                <td>{r.rank}</td>
                <th scope="row">{r.display_name}{r.is_me && <span className="tag">You</span>}</th>
                <td>{steps(r.credited_steps)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </Shell>
  );
}
