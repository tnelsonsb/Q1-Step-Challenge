import type { Metadata } from "next";
import Link from "next/link";
import { Shell } from "@/components/shell";
import { call, requireParticipant } from "@/lib/api";
import { deadline, hawaiiDay, weekRange } from "@/lib/format";
import type { Home } from "@/lib/types";
import { ReportForm } from "./report-form";

export const metadata: Metadata = { title: "Weekly report" };

export default async function ReportPage() {
  const me = await requireParticipant();
  const { report_week: week } = await call<Home>("get_home");

  if (!week?.is_open) {
    return (
      <Shell me={me}>
        <section className="panel stack">
          <h1>{week ? "Reporting is not open yet" : "Reporting is finished"}</h1>
          <p>
            {week
              ? <>You can report {week.stop_name}, {weekRange(week.week_start)}, from {hawaiiDay(week.opens_at)}. The deadline is {deadline(week.closes_at)}.</>
              : "The final reporting window has closed."}
          </p>
          <p><Link href="/progress">See my progress</Link></p>
        </section>
      </Shell>
    );
  }
  return (
    <Shell me={me}>
      <ReportForm key={week.week_start} week={week.week_start} stop={week.stop_name} range={weekRange(week.week_start)} deadline={deadline(week.closes_at)} report={week.report} />
    </Shell>
  );
}
