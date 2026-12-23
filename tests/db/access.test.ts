import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { JAN4, World } from "./harness";

let w: World;
beforeEach(async () => { w = await World.open(); });
afterEach(async () => { await w.close(); });

const TABLES = ["challenge_config", "trail_weeks", "participants", "weekly_reports", "week_publications", "published_results", "awards", "audit_log"];

describe("data isolation", () => {
  it("covers every public table with RLS and gives app roles no write access", async () => {
    const { rows } = await w.db.query(`
      select c.relname, c.relrowsecurity as rls,
        has_table_privilege('anon', c.oid, 'select,insert,update,delete') as anon_any,
        has_table_privilege('authenticated', c.oid, 'insert,update,delete,truncate') as user_write
      from pg_class c where c.relnamespace = 'trail'::regnamespace and c.relkind in ('r','v','m','p') order by 1`);
    expect(rows).toEqual([...TABLES].sort().map((relname) => ({ relname, rls: true, anon_any: false, user_write: false })));
  });

  it("gives signed-out users no table and no function", async () => {
    for (const t of TABLES) await expect(w.as(null, `select * from trail.${t}`)).rejects.toThrow(/permission denied/);
    const { rows } = await w.db.query(`
      select p.oid::regprocedure::text as fn from pg_proc p
      where p.pronamespace in ('trail'::regnamespace, 'trail_private'::regnamespace) and has_function_privilege('anon', p.oid, 'execute')`);
    expect(rows).toEqual([]);
    await expect(w.rpc(null, "season_standings")).rejects.toThrow(/permission denied/);
  });

  it("shows participants only their own reports and profile", async () => {
    const [kai, lani] = [await w.join("Kai"), await w.join("Lani")];
    await w.report(kai, JAN4, 40000);
    await w.report(lani, JAN4, 50000);
    await w.publish(JAN4);
    for (const t of ["weekly_reports", "participants", "published_results"]) {
      expect((await w.as(kai, `select user_id from trail.${t}`)).map((r) => r.user_id)).toEqual([kai]);
    }
    for (const t of ["audit_log", "awards", "week_publications"]) expect(await w.as(kai, `select * from trail.${t}`)).toEqual([]);
    expect(await w.as(w.organizer, "select * from trail.weekly_reports")).toHaveLength(2);
  });

  it("rejects direct writes and private-schema reads", async () => {
    const kai = await w.join("Kai");
    await w.report(kai, JAN4, 40000);
    for (const sql of [
      "update trail.weekly_reports set tracked_steps = 999999",
      "insert into trail.published_results values ('2027-01-04', gen_random_uuid(), gen_random_uuid(), 1, 1)",
      "update trail.participants set enrolled_at = '2026-01-01'",
      "update trail.challenge_config set launch_date = '2027-01-11'",
      "insert into trail_private.organizers (user_id) values (auth.uid())",
      "select * from trail_private.signup_code",
      "select * from trail_private.active_weeks",
      "select trail_private.grant_organizer('x')",
      "select trail_private.set_signup_code('mine-now-123')",
    ]) await expect(w.as(kai, sql), sql).rejects.toThrow(/permission denied/);
  });

  it("publishes only name, rank, credited score and an own-row flag", async () => {
    const [kai, lani] = [await w.join("Kai"), await w.join("Lani")];
    await w.report(kai, JAN4, 40000, 10, 10);
    await w.publish(JAN4);
    for (const rows of [await w.rpc(lani, "weekly_standings", JAN4), await w.rpc(lani, "season_standings")]) {
      expect(rows).toEqual([{ rank: 1, display_name: "Kai", credited_steps: 42750, is_me: false }]);
    }
    expect((await w.rpc(kai, "season_standings"))[0].is_me).toBe(true);
  });

  it("keeps verified but unenrolled accounts out", async () => {
    const outsider = await w.account("Outsider");
    for (const [fn, ...args] of [["get_home"], ["get_progress"], ["season_standings"], ["weekly_standings", JAN4], ["published_weeks"], ["submit_report", JAN4, 1, 0, 0]] as const) {
      await expect(w.rpc(outsider, fn, ...args), fn).rejects.toThrow(/Join the challenge first/);
    }
    for (const t of TABLES) expect(await w.as(outsider, `select * from trail.${t}`)).toEqual([]);
  });

  it("requires the organizer role for every organizer action", async () => {
    const kai = await w.join("Kai");
    // User-editable auth metadata must not grant anything.
    await w.db.query(`update auth.users set raw_user_meta_data = '{"role":"organizer","is_organizer":true}' where id = $1`, [kai]);
    const { rows } = await w.db.query(`
      select p.proname, p.pronargs, array(select format_type(t, null) from unnest(p.proargtypes) t) as types
      from pg_proc p where p.pronamespace = 'trail'::regnamespace and (p.proname like 'org\\_%' or p.proname = 'publish_week')`);
    expect(rows.length).toBe(16);
    // A plausible reason lets argument validation pass so the role check is what refuses.
    for (const { proname, types } of rows) {
      const args = types.map((t: string) => (t === "text" ? "'long enough reason'" : "null")).map((v: string, i: number) => `${v}::${types[i]}`);
      await expect(w.as(kai, `select trail.${proname}(${args.join(", ")})`), proname).rejects.toThrow(/Organizer access is required/);
    }
  });
});
