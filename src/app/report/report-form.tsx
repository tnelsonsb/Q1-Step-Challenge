"use client";

import Link from "next/link";
import { startTransition, useActionState, useEffect, useRef, useState } from "react";
import { submitReport, type ReportState } from "@/app/actions";
import { ScoreBreakdown, badgeName } from "@/components/score";
import { plural, steps } from "@/lib/format";
import type { Report } from "@/lib/types";

const FIELDS = [
  { name: "steps", label: "Device-tracked steps", hint: "Your tracker’s Monday to Sunday total, work steps included." },
  { name: "swim", label: "Swim minutes", hint: "Intentional swimming only. Blank counts as zero." },
  { name: "bike", label: "Bike minutes", hint: "Outdoor, indoor or Peloton. Blank counts as zero." },
] as const;

export function ReportForm({ week, stop, range, deadline, report }: { week: string; stop: string; range: string; deadline: string; report: Report | null }) {
  const [state, dispatch, pending] = useActionState<ReportState, FormData>(submitReport, {});
  const [dismissed, setDismissed] = useState<Report | null>(null);
  const saved = state.saved && state.saved !== dismissed ? state.saved : null;
  const heading = useRef<HTMLHeadingElement>(null);
  const form = useRef<HTMLFormElement>(null);

  useEffect(() => {
    if (state.saved) heading.current?.focus();
    else if (state.fields) form.current?.querySelector<HTMLInputElement>("[aria-invalid=true]")?.focus();
  }, [state]);

  if (saved) {
    return (
      <section className="panel stack">
        <h1 ref={heading} tabIndex={-1}>Saved: {steps(saved.credited_steps)} credited steps</h1>
        <p>{stop}, {range}. <span className="tag tag-pending">Pending</span></p>
        <ScoreBreakdown report={saved} />
        <p>
          {saved.entries > 0 ? `Estimated: ${plural(saved.entries, "finale entry", "finale entries")} once this week is published.` : "Finale entries start at 35,000 credited steps."}
          {saved.badge && ` You also reached the ${badgeName(saved.badge).toLowerCase()}.`}
        </p>
        <p className="hint">You can change your totals until {deadline}. Standings update after organizers publish the week.</p>
        <Link href="/progress" className="button button-primary">See my progress</Link>
        <button className="link" onClick={() => setDismissed(saved)}>Edit these totals</button>
      </section>
    );
  }

  const current = state.saved ?? report;
  const defaults = current && { steps: current.tracked_steps, swim: current.swim_minutes, bike: current.bike_minutes };
  return (
    <section className="stack">
      <div>
        <h1>{current ? "Update your report" : "Report your week"}</h1>
        <p className="week-line"><b>{range}</b>, {stop}</p>
        <p>Due {deadline}</p>
      </div>
      <form
        ref={form} noValidate className="panel stack" action={dispatch}
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          startTransition(() => dispatch(data));
        }}
      >
        <input type="hidden" name="week" value={week} />
        {FIELDS.map(({ name, label, hint }) => {
          const error = state.fields?.[name];
          return (
            <div className="field" key={name}>
              <label htmlFor={name}>{label}</label>
              <p id={`${name}-hint`} className="hint">{hint}</p>
              <input id={name} name={name} inputMode="numeric" autoComplete="off" className="big" maxLength={12} required={name === "steps"}
                defaultValue={defaults ? String(defaults[name]) : ""}
                aria-invalid={Boolean(error)} aria-describedby={`${name}-hint${error ? ` ${name}-error` : ""}`} />
              {error && <p id={`${name}-error`} className="field-error">{error}</p>}
            </div>
          );
        })}
        {state.error && <p role="alert" className="notice notice-error">{state.error}</p>}
        <button className="button button-primary" disabled={pending}>{pending ? "Saving…" : current ? "Save changes" : "Submit report"}</button>
      </form>
      <details>
        <summary>Which numbers should I use?</summary>
        <ul>
          <li>Use one primary device, or a health app that already combines your devices.</li>
          <li>Steps tracked during other workouts are already in your device total.</li>
          <li>If your app converted a swim or ride into steps, take those converted steps out before you enter the minutes here.</li>
          <li>Keep your tracker summary. An organizer may ask to see it.</li>
        </ul>
      </details>
    </section>
  );
}
