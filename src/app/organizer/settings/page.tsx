import type { Metadata } from "next";
import { setLaunchDate, setSignupCode, updateTrailWeek } from "../actions";
import { ActionForm } from "@/components/action-form";
import { Field } from "@/components/field";
import { call, requireOrganizer } from "@/lib/api";
import { longDate, weekRange } from "@/lib/format";
import { createClient } from "@/lib/supabase/server";
import type { OrgOverview } from "@/lib/types";

export const metadata: Metadata = { title: "Settings" };

export default async function SettingsPage() {
  await requireOrganizer();
  const supabase = await createClient();
  const [overview, trail] = await Promise.all([
    call<OrgOverview>("org_overview"),
    supabase.from("trail_weeks").select("week_start, stop_name, prompt, prize_name, prize_type").order("week_start"),
  ]);
  if (trail.error) throw new Error(trail.error.message);

  return (
    <>
      <h1>Settings</h1>
      <section className="panel stack">
        <h2>Launch date</h2>
        {overview.launch_locked ? <p>{longDate(overview.launch_date)}. Locked because reports have been submitted.</p> : (
          <ActionForm action={setLaunchDate} submit="Save launch date">
            <fieldset>
              <legend className="sr-only">Launch date</legend>
              {[["2027-01-04", "Monday, January 4 (12 weeks)"], ["2027-01-11", "Monday, January 11 (11 weeks, starts at Kāʻanapali)"]].map(([value, label]) => (
                <label key={value} className="check"><input type="radio" name="launch" value={value} defaultChecked={overview.launch_date === value} /> {label}</label>
              ))}
            </fieldset>
            <p className="hint">Scoring ends March 28 either way, with the same eight prizes. This locks after the first report.</p>
          </ActionForm>
        )}
      </section>

      <section className="panel stack">
        <h2>Staff signup code</h2>
        <p>{overview.signup_code_set ? "A code is set. It is stored scrambled, so it cannot be shown here." : "No code is set, so nobody can join yet."}</p>
        <ActionForm action={setSignupCode} submit="Change code" tone="quiet">
          <Field id="new-code" name="code" label="New code" required minLength={8} maxLength={64} autoComplete="off" hint="At least 8 characters. Capitals do not matter." />
        </ActionForm>
      </section>

      <h2>Trail stops and prizes</h2>
      <ol className="weeks">
        {trail.data.map((w) => (
          <li key={w.week_start} className="panel">
            <details>
              <summary>{weekRange(w.week_start)}, {w.stop_name}</summary>
              <ActionForm action={updateTrailWeek} submit="Save stop">
                <input type="hidden" name="week" value={w.week_start} />
                <Field id={`stop-${w.week_start}`} name="stop" label="Virtual stop" defaultValue={w.stop_name} required maxLength={80} />
                <Field id={`prompt-${w.week_start}`} name="prompt" label="Prompt" defaultValue={w.prompt} required maxLength={240} />
                <Field id={`prize-${w.week_start}`} name="prize" label="Weekly prize" defaultValue={w.prize_name ?? ""} maxLength={120} hint="Leave empty for no prize." />
                <div className="field">
                  <label htmlFor={`type-${w.week_start}`}>Prize type</label>
                  <select id={`type-${w.week_start}`} name="prize_type" defaultValue={w.prize_type ?? ""}>
                    <option value="">No prize</option><option value="coffee">Coffee</option><option value="merchandise">Merchandise</option>
                  </select>
                </div>
              </ActionForm>
            </details>
          </li>
        ))}
      </ol>
    </>
  );
}
