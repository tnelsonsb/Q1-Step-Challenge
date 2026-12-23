import { randomUUID } from "node:crypto";
import { Client } from "pg";

const url = process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
if (!["127.0.0.1", "localhost", "::1"].includes(new URL(url).hostname)) {
  throw new Error("Database tests only run against a local, disposable database.");
}

export const JAN4 = "2027-01-04";
export const JAN11 = "2027-01-11";

type Json = any; // eslint-disable-line @typescript-eslint/no-explicit-any

/** One test, one transaction, always rolled back. */
export class World {
  organizer = "";
  private constructor(readonly db: Client) {}

  static async open() {
    const db = new Client({ connectionString: url });
    await db.connect();
    await db.query("begin");
    const w = new World(db);
    await db.query("truncate trail.published_results, trail.week_publications, trail.awards, trail.weekly_reports, trail_private.signup_failures");
    await db.query("delete from trail.participants");
    await db.query("delete from trail_private.organizers");
    await db.query("update trail.challenge_config set launch_date = '2027-01-04'");
    await db.query("select trail_private.set_signup_code('ALOHA-TEST-27')");
    w.organizer = await w.account("organizer");
    await db.query("insert into trail_private.organizers (user_id) values ($1)", [w.organizer]);
    await w.at("2027-01-05T09:00");
    return w;
  }

  async close() {
    await this.db.query("rollback");
    await this.db.end();
  }

  /** Set the challenge clock, given as Hawaii wall time. */
  async at(hawaii: string) {
    const stamp = new Date(`${hawaii}${hawaii.length === 16 ? ":00" : ""}-10:00`).toISOString();
    await this.db.query(
      `create or replace function trail_private.challenge_now() returns timestamptz language sql volatile
       set search_path = '' as $$ select '${stamp}'::timestamptz $$`,
    );
  }

  async launch(date: string) {
    await this.db.query("update trail.challenge_config set launch_date = $1", [date]);
  }

  async account(name: string, verified = true) {
    const id = randomUUID();
    await this.db.query(
      `insert into auth.users (id, aud, role, email, email_confirmed_at)
       values ($1, 'authenticated', 'authenticated', $2, case when $3 then now() end)`,
      [id, `${name.toLowerCase().replace(/\W/g, "")}-${id.slice(0, 8)}@example.test`, verified],
    );
    return id;
  }

  /** Run SQL exactly as the Data API would for this user (null = signed out). */
  async as(user: string | null, sql: string, params: unknown[] = []) {
    await this.db.query("savepoint s");
    try {
      await this.db.query(`set local role ${user ? "authenticated" : "anon"}`);
      await this.db.query("select set_config('request.jwt.claims', $1, true)", [
        user ? JSON.stringify({ sub: user, role: "authenticated" }) : "",
      ]);
      const result = await this.db.query(sql, params);
      await this.db.query("reset role");
      await this.db.query("release savepoint s");
      return result.rows;
    } catch (error) {
      await this.db.query("rollback to savepoint s");
      throw error;
    }
  }

  async rpc(user: string | null, fn: string, ...args: unknown[]): Promise<Json> {
    const marks = args.map((_, i) => `$${i + 1}`).join(", ");
    return (await this.as(user, `select trail.${fn}(${marks}) as result`, args))[0].result;
  }

  /** A fictional participant who joined through the real enrollment function. */
  async join(name: string, hawaii?: string) {
    if (hawaii) await this.at(hawaii);
    const id = await this.account(name);
    const result = await this.rpc(id, "enroll", name, "aloha-test-27");
    if (!result.ok) throw new Error(result.message);
    return id;
  }

  /** Report tracked steps for a week, on that week's Monday reporting day. */
  async report(user: string, week: string, steps: number, swim = 0, bike = 0) {
    await this.at(`${addDays(week, 7)}T09:00`);
    return this.rpc(user, "submit_report", week, steps, swim, bike);
  }

  async publish(week: string, expected = 0, reason: string | null = null) {
    await this.at(`${addDays(week, 9)}T10:00`);
    return this.rpc(this.organizer, "publish_week", week, expected, reason);
  }

  async reportId(user: string, week: string): Promise<string> {
    const { rows } = await this.db.query("select id from trail.weekly_reports where user_id = $1 and week_start = $2", [user, week]);
    return rows[0].id;
  }

  async award(winner: string, week: string | null, slot = "weekly") {
    return this.rpc(this.organizer, "org_record_award", slot, winner, "Test prize", true, week, null);
  }
}

export function addDays(date: string, days: number) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export const ALL_WEEKS = Array.from({ length: 12 }, (_, i) => addDays(JAN4, i * 7));
