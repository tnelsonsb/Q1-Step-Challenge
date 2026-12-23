import type { Metadata } from "next";
import { removePerson, renamePerson, resetPin, restorePerson } from "../actions";
import { ActionForm } from "@/components/action-form";
import { CopyButton } from "@/components/copy-button";
import { Field } from "@/components/field";
import { call, requireOrganizer } from "@/lib/api";
import { hawaiiDateTime, plural } from "@/lib/format";
import type { OrgPeople } from "@/lib/types";

export const metadata: Metadata = { title: "People" };

function Remove({ id, deletes }: { id: string; deletes: boolean }) {
  return (
    <details>
      <summary>Remove</summary>
      <ActionForm action={removePerson} submit={deletes ? "Delete account" : "Remove person"} pendingLabel="Removing…" tone="danger">
        <input type="hidden" name="person" value={id} />
        <p className="hint">{deletes
          ? "There are no reports, so this deletes the account. The email can be used to join again."
          : "This ends their access and excludes their reports. Republish any week that was already published."}</p>
        <Field id={`remove-${id}`} name="reason" label="Reason" required minLength={3} maxLength={500} />
      </ActionForm>
    </details>
  );
}

export default async function PeoplePage({ searchParams }: PageProps<"/organizer/people">) {
  await requireOrganizer();
  const { q } = await searchParams;
  const search = typeof q === "string" ? q.trim() : "";
  const { people, not_joined } = await call<OrgPeople>("org_people");
  const active = people.filter((p) => !p.removed_at);
  const removed = people.filter((p) => p.removed_at);
  const matches = active.filter((p) => `${p.display_name} ${p.email}`.toLowerCase().includes(search.toLowerCase()));
  const emails = active.map((p) => p.email).join(", ");

  return (
    <>
      <h1>People</h1>
      <p>{plural(active.length, "person", "people")} in the challenge.</p>

      {active.length > 0 && (
        <section className="panel stack">
          <h2>Email everyone</h2>
          <p className="hint">Paste these into the Bcc line, so people do not see each other’s addresses.</p>
          <textarea readOnly rows={3} value={emails} aria-label="All participant emails" />
          <div className="row"><CopyButton text={emails} label="Copy all emails" /></div>
        </section>
      )}

      <form className="stack" role="search">
        <Field id="q" name="q" type="search" label="Find by name or email" defaultValue={search} />
        <button className="button button-quiet">Search</button>
      </form>

      {matches.length === 0 && <p className="panel">{search ? `Nobody matches “${search}”.` : "Nobody has joined yet."}</p>}
      <ol className="weeks">
        {matches.map((p) => (
          <li key={p.user_id} className="panel stack">
            <div className="week-head">
              <h2>{p.display_name}<small className="address">{p.email}</small></h2>
              {p.is_organizer && <span className="tag">Organizer</span>}
            </div>
            <p className="hint">Joined {hawaiiDateTime(p.enrolled_at)}. {plural(p.reports, "report")}.</p>
            <div className="row">
              {!p.is_organizer && (
                <details>
                  <summary>Reset PIN</summary>
                  <ActionForm action={resetPin} submit="Create a new PIN" pendingLabel="Creating…" tone="quiet">
                    <input type="hidden" name="person" value={p.user_id} />
                    <p className="hint">Their old PIN stops working now. Phones already signed in are signed out within an hour. The new PIN appears here once.</p>
                  </ActionForm>
                </details>
              )}
              <details>
                <summary>Change name</summary>
                <ActionForm action={renamePerson} submit="Save name" tone="quiet">
                  <input type="hidden" name="person" value={p.user_id} />
                  <Field id={`name-${p.user_id}`} name="display_name" label="Display name" defaultValue={p.display_name} required minLength={2} maxLength={40} />
                </ActionForm>
              </details>
              {!p.is_organizer && <Remove id={p.user_id} deletes={p.reports === 0} />}
            </div>
          </li>
        ))}
      </ol>

      {not_joined.length > 0 && (
        <details>
          <summary>Accounts that have not joined ({not_joined.length})</summary>
          <p className="hint">These people created an account but have not entered the staff code. If someone is told their email is already in use, delete that account here so they can start again.</p>
          <ol className="weeks">
            {not_joined.map((a) => (
              <li key={a.user_id} className="panel stack">
                <p className="address"><b>{a.email}</b></p>
                <Remove id={a.user_id} deletes />
              </li>
            ))}
          </ol>
        </details>
      )}

      {removed.length > 0 && (
        <details>
          <summary>Removed people ({removed.length})</summary>
          <ol className="weeks">
            {removed.map((p) => (
              <li key={p.user_id} className="panel stack">
                <p><b>{p.display_name}</b> <span className="address">{p.email}</span></p>
                <ActionForm action={restorePerson} submit="Restore access" tone="quiet">
                  <input type="hidden" name="person" value={p.user_id} />
                  <p className="hint">Their reports stay excluded until you restore each one under its week.</p>
                </ActionForm>
              </li>
            ))}
          </ol>
        </details>
      )}
    </>
  );
}
