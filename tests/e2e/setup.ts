import { clock, sql } from "./local";

async function wipe() {
  await sql(`truncate trail.published_results, trail.week_publications, trail.awards, trail.weekly_reports, trail_private.signup_failures, trail_private.signup_code`);
  await sql("delete from trail.participants");
  await sql("delete from auth.users where email like '%@example.test'");
  await sql("update trail.challenge_config set launch_date = '2027-01-04'");
  await sql("alter table trail.audit_log disable trigger audit_log_append_only");
  await sql("truncate trail.audit_log");
  await sql("alter table trail.audit_log enable trigger audit_log_append_only");
  await fetch("http://127.0.0.1:54324/api/v1/messages", { method: "DELETE" });
}

export default async function setup() {
  await wipe();
  return async () => { await clock(null); await wipe(); };
}
