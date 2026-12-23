import { notFound } from "next/navigation";
import type { NextRequest } from "next/server";
import { RuleError, call, requireOrganizer } from "@/lib/api";
import { toCsv } from "@/lib/csv";
import { isWeek } from "@/lib/format";
import type { Entrant, OrgFinale, OrgWeek, Standing } from "@/lib/types";

const standings = (rows: Standing[]) =>
  toCsv(["Rank", "Display name", "Credited steps"], rows.map((r) => [r.rank, r.display_name, r.credited_steps]));

const entries = (rows: Entrant[]) =>
  toCsv(["Display name", "Credited steps", "Tickets"], rows.filter((e) => e.in_pool).map((e) => [e.display_name, e.credited_steps, e.tickets]));

export async function GET(request: NextRequest) {
  await requireOrganizer();
  const type = request.nextUrl.searchParams.get("type");
  const week = request.nextUrl.searchParams.get("week");

  let csv: string, name: string;
  try {
    if (type === "season") {
      [csv, name] = [standings(await call<Standing[]>("season_standings")), "season-standings"];
    } else if (type === "finale") {
      [csv, name] = [entries((await call<OrgFinale>("org_finale")).drawing_pool), "finale-entries"];
    } else if (type === "weekly" && isWeek(week)) {
      [csv, name] = [standings(await call<Standing[]>("weekly_standings", { p_week_start: week })), `standings-${week}`];
    } else if (type === "pool" && isWeek(week)) {
      [csv, name] = [entries((await call<OrgWeek>("org_week", { p_week_start: week })).pool), `prize-entries-${week}`];
    } else {
      notFound();
    }
  } catch (error) {
    if (error instanceof RuleError) notFound();
    throw error;
  }
  return new Response(csv, {
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="maui-trail-${name}.csv"`,
      "Cache-Control": "private, no-store",
    },
  });
}
