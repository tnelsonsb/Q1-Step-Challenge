import { readdirSync, readFileSync } from "node:fs";
import { Client } from "pg";
import { afterEach, beforeEach, expect, it } from "vitest";
import { World } from "./harness";

let w: World;
beforeEach(async () => { w = await World.open(); });
afterEach(async () => { await w.close(); });

/** Every permission and definition in the database outside the trail's own two schemas. */
async function outside(db: Client) {
  const { rows } = await db.query(`
    with ns as (select oid, nspname from pg_namespace where nspname not in ('trail', 'trail_private') and nspname not like 'pg\\_%')
    select 'schema ' || nspname as item, (select nspacl::text from pg_namespace n where n.oid = ns.oid) as state from ns
    union all select 'relation ' || c.oid::regclass, concat_ws('|', c.relacl::text, c.relrowsecurity, c.reloptions::text) from pg_class c join ns on ns.oid = c.relnamespace
    union all select 'function ' || p.oid::regprocedure, p.proacl::text from pg_proc p join ns on ns.oid = p.pronamespace
    union all select 'policy ' || schemaname || '.' || tablename || '.' || policyname, concat_ws('|', cmd, roles::text, qual, with_check) from pg_policies where schemaname not in ('trail', 'trail_private')
    union all select 'defaults ' || defaclrole::regrole || ' ' || defaclnamespace || ' ' || defaclobjtype::text, defaclacl::text from pg_default_acl
    order by 1, 2`);
  return rows;
}

it("installs beside another tool without changing anything outside its own schemas", async () => {
  const { db } = w;
  await db.query("drop schema trail, trail_private cascade");
  // A neighbour like the ones in a shared project: its own role, and a function open to PUBLIC.
  await db.query(`
    create role neighbour_app nologin;
    create table public.neighbour_receipts (id int primary key, total numeric);
    revoke all on public.neighbour_receipts from anon, authenticated;
    alter table public.neighbour_receipts enable row level security;
    create policy "app only" on public.neighbour_receipts to neighbour_app using (true);
    create function public.neighbour_next_id() returns int language sql as 'select 1';
    grant execute on function public.neighbour_next_id() to public;`);
  const before = await outside(db);
  expect(before.length).toBeGreaterThan(50);

  const dir = "supabase/migrations";
  const files = readdirSync(dir).sort();
  for (const file of files) await db.query(readFileSync(`${dir}/${file}`, "utf8"));
  const seed = readFileSync("supabase/seed.sql", "utf8");
  await db.query(seed);
  await db.query(seed); // safe to repeat

  expect(await outside(db)).toEqual(before);
  expect((await db.query("select version from trail_private.schema_migrations order by 1")).rows.map((r) => r.version)).toEqual(files.map((f) => f.split("_")[0]));

  // A signed-in staff member still cannot see the neighbour, and the neighbour cannot see the trail.
  const staff = await w.account("Staff");
  await expect(w.as(staff, "select * from public.neighbour_receipts")).rejects.toThrow(/permission denied/);
  const { rows } = await db.query(`select has_schema_privilege('neighbour_app', 'trail', 'usage') as trail, has_schema_privilege('neighbour_app', 'trail_private', 'usage') as internal`);
  expect(rows).toEqual([{ trail: false, internal: false }]);
});
