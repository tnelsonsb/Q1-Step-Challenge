import { recordAward, voidAward } from "@/app/organizer/actions";
import { hawaiiDateTime, steps } from "@/lib/format";
import type { Award, Entrant } from "@/lib/types";
import { ActionForm } from "./action-form";
import { Field } from "./field";

export function EntrantTable({ entrants, showPool, caption }: { entrants: Entrant[]; showPool?: boolean; caption: string }) {
  return (
    <div className="scroll">
      <table className="data">
        <caption>{caption}</caption>
        <thead><tr><th scope="col">Name</th><th scope="col" className="num">Credited steps</th><th scope="col" className="num">Tickets</th>{showPool && <th scope="col">Pool</th>}</tr></thead>
        <tbody>
          {entrants.map((e) => (
            <tr key={e.user_id}>
              <th scope="row">{e.display_name}</th>
              <td className="num">{steps(e.credited_steps)}</td>
              <td className="num">{e.tickets}</td>
              {showPool && <td>{e.in_pool ? (e.prior_win ? "In, has won this type before" : "In") : "Out, already won this type"}</td>}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function StandingAward({ award }: { award: Award }) {
  return (
    <div className="stack">
      <p className="notice notice-ok">
        <b>{award.winner_name}</b> won: {award.prize_awarded}
        {award.reference_value_usd !== null && ` (reference value $${award.reference_value_usd})`}. Verified and recorded {hawaiiDateTime(award.recorded_at)}.
      </p>
      <p className="hint">Contact: {award.winner_email}{award.note && `. Note: ${award.note}`}</p>
      <details>
        <summary>Void this award</summary>
        <ActionForm action={voidAward} submit="Void award" tone="danger">
          <input type="hidden" name="award" value={award.id} />
          <Field id={`void-${award.id}`} name="reason" label="Reason" required minLength={3} maxLength={500} />
        </ActionForm>
      </details>
    </div>
  );
}

export function AwardForm({ slot, week, prize, entrants }: { slot: "weekly" | "trilogy_top" | "trilogy_drawing"; week?: string; prize: string; entrants: Entrant[] }) {
  return (
    <ActionForm action={recordAward} submit="Record verified winner">
      <input type="hidden" name="slot" value={slot} />
      {week && <input type="hidden" name="week" value={week} />}
      <div className="field">
        <label htmlFor={`${slot}-winner`}>Winner</label>
        <select id={`${slot}-winner`} name="winner" defaultValue="" required>
          <option value="" disabled>Choose from the pool</option>
          {entrants.filter((e) => e.in_pool).map((e) => <option key={e.user_id} value={e.user_id}>{e.display_name}</option>)}
        </select>
      </div>
      <Field id={`${slot}-prize`} name="prize" label="Prize awarded" defaultValue={prize} required maxLength={160} hint="Edit this to name the exact item or size." />
      <Field id={`${slot}-note`} name="note" label="Note (optional)" maxLength={300} />
      <label className="check"><input type="checkbox" name="verified" required /> I checked this person’s tracker summary or activity log</label>
    </ActionForm>
  );
}

export function VoidedAwards({ awards }: { awards: Award[] }) {
  if (awards.length === 0) return null;
  return (
    <details>
      <summary>Voided awards ({awards.length})</summary>
      <ul>{awards.map((a) => <li key={a.id}>{a.winner_name}, {a.prize_awarded}, recorded {hawaiiDateTime(a.recorded_at)}. Voided: {a.void_reason}</li>)}</ul>
    </details>
  );
}
