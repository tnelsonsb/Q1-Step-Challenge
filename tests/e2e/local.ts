import { Client } from "pg";

const url = process.env.TEST_DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres";
if (!["127.0.0.1", "localhost"].includes(new URL(url).hostname)) {
  throw new Error("Browser tests replace data and the clock, so they only run against a local, disposable database.");
}

export async function sql<T = Record<string, unknown>>(text: string, params: unknown[] = []): Promise<T[]> {
  const db = new Client({ connectionString: url });
  await db.connect();
  try { return (await db.query(text, params)).rows as T[]; } finally { await db.end(); }
}

/** Freeze the challenge clock at a Hawaii wall time, or pass null to restore the real clock. */
export async function clock(hawaii: string | null) {
  const body = hawaii ? `select '${new Date(`${hawaii}:00-10:00`).toISOString()}'::timestamptz` : "select clock_timestamp()";
  await sql(`create or replace function trail_private.challenge_now() returns timestamptz language sql volatile set search_path = '' as $$ ${body} $$`);
}

/** The newest email to an address, from the local Mailpit inbox. */
export async function email(to: string): Promise<{ code: string; link: string }> {
  for (let i = 0; i < 40; i++) {
    const list = await fetch(`http://127.0.0.1:54324/api/v1/search?query=${encodeURIComponent(`to:"${to}"`)}`).then((r) => r.json());
    if (list.messages?.length) {
      const { HTML } = await fetch(`http://127.0.0.1:54324/api/v1/message/${list.messages[0].ID}`).then((r) => r.json());
      return { code: HTML.match(/>(\d{6})</)[1], link: HTML.match(/href="([^"]+)"/)[1].replaceAll("&amp;", "&") };
    }
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error(`No email arrived for ${to}`);
}

/** A fictional enrolled participant with reports, created directly in the database. */
export async function participant(name: string, enrolled: string, reports: Record<string, [number, number, number]>) {
  const [{ id }] = await sql<{ id: string }>(
    `insert into auth.users (id, aud, role, email, email_confirmed_at) values (gen_random_uuid(), 'authenticated', 'authenticated', $1, now()) returning id`,
    [`${name.toLowerCase().replace(/[^a-z]/g, "")}@example.test`],
  );
  await sql("insert into trail.participants values ($1, $2, $3)", [id, name, enrolled]);
  for (const [week, totals] of Object.entries(reports)) {
    await sql("insert into trail.weekly_reports (user_id, week_start, tracked_steps, swim_minutes, bike_minutes) values ($1, $2, $3, $4, $5)", [id, week, ...totals]);
  }
}
