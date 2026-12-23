import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { JAN4, World } from "./harness";

let w: World;
beforeEach(async () => { w = await World.open(); });
afterEach(async () => { await w.close(); });

const org = (fn: string, ...args: unknown[]) => w.rpc(w.organizer, fn, ...args);
const matches = async (id: string, secret: string) =>
  (await w.db.query("select encrypted_password = extensions.crypt($2, encrypted_password) as ok from auth.users where id = $1", [id, secret])).rows[0].ok;
const session = async (id: string) =>
  (await w.db.query("insert into auth.sessions (id, user_id, created_at, updated_at) values (gen_random_uuid(), $1, now(), now()) returning id", [id])).rows[0].id;
const sessions = async (id: string) => (await w.db.query("select 1 from auth.sessions where user_id = $1", [id])).rowCount;

describe("PINs", () => {
  it("rejects easy PINs", async () => {
    const { rows } = await w.db.query(`select pin, trail_private.pin_ok(pin) as ok from unnest(array['482913','000001','111111','123456','567890','654321','12345','1234567','abcdef']) pin`);
    expect(rows.filter((r) => r.ok).map((r) => r.pin)).toEqual(["482913", "000001"]);
    expect((await w.db.query("select trail_private.pin_ok(null) as ok")).rows[0].ok).toBe(false);
  });

  it("resets a PIN, signs the person out and keeps the PIN out of the log", async () => {
    const kai = await w.join("Kai");
    await session(kai);
    const pin = await org("org_reset_pin", kai);
    expect(pin).toMatch(/^\d{6}$/);
    expect(await matches(kai, pin)).toBe(true);
    expect(await sessions(kai)).toBe(0);
    const { rows } = await w.db.query("select action, before, after from trail.audit_log order by id desc limit 1");
    expect(rows[0].action).toBe("pin_reset");
    expect(JSON.stringify(rows[0])).not.toContain(`"${pin}"`);
  });

  it("lets people change their own PIN with the current one", async () => {
    const kai = await w.join("Kai");
    const pin = await org("org_reset_pin", kai);
    expect(await w.rpc(kai, "change_pin", "wrong", "739164")).toMatchObject({ ok: false });
    expect(await w.rpc(kai, "change_pin", pin, "123456")).toMatchObject({ ok: false });
    expect(await w.rpc(kai, "change_pin", pin, "739164")).toEqual({ ok: true });
    expect(await matches(kai, "739164")).toBe(true);
  });
});

describe("organizer accounts", () => {
  it("get a long generated password and lose earlier sessions", async () => {
    const malia = await w.join("Malia");
    const pin = await org("org_reset_pin", malia);
    const old = await session(malia);
    const { rows } = await w.db.query("select trail_private.grant_organizer(email) as reply from auth.users where id = $1", [malia]);
    const password = rows[0].reply.split("Password: ")[1];
    expect(password).toMatch(/^([0-9a-f]{4}-){4}[0-9a-f]{4}$/);
    expect([await matches(malia, password), await matches(malia, pin), await sessions(malia)]).toEqual([true, false, 0]);

    // A token from before the grant is still signed, but its session is gone.
    const check = async (id: string) => {
      await w.db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ sub: malia, session_id: id })]);
      return (await w.db.query("select trail_private.is_organizer() as ok")).rows[0].ok;
    };
    expect(await check(old)).toBe(false);
    expect(await check(await session(malia))).toBe(true);

    await expect(org("org_reset_pin", malia)).rejects.toThrow(/long password/);
    await expect(org("org_remove_person", malia, "no longer needed")).rejects.toThrow(/organizer account/);
    await expect(w.rpc(malia, "change_pin", password, "739164")).rejects.toThrow(/long password/);
  });
});

describe("people", () => {
  it("lists participants and accounts that never joined", async () => {
    const kai = await w.join("Kai");
    const stray = await w.account("Stray");
    const list = await org("org_people");
    expect(list.people).toMatchObject([{ user_id: kai, display_name: "Kai", reports: 0, removed_at: null, is_organizer: false }]);
    expect(list.people[0].email).toContain("@example.test");
    expect(list.not_joined.map((a: { user_id: string }) => a.user_id)).toContain(stray);
    expect(list.not_joined.map((a: { user_id: string }) => a.user_id)).not.toContain(w.organizer);
  });

  it("renames someone, but not to a name in use", async () => {
    const kai = await w.join("Kai");
    await w.join("Lani");
    await expect(org("org_rename_person", kai, "LANI")).rejects.toThrow(/already uses/);
    await org("org_rename_person", kai, "Kai N.");
    expect((await w.rpc(kai, "get_me")).display_name).toBe("Kai N.");
  });

  it("deletes an account with no reports, which frees the address", async () => {
    const kai = await w.join("Kai");
    await expect(org("org_remove_person", kai, "")).rejects.toThrow(/reason/);
    expect(await org("org_remove_person", kai, "Mistyped email")).toEqual({ deleted: true });
    expect((await w.db.query("select 1 from auth.users where id = $1", [kai])).rowCount).toBe(0);
    const stray = await w.account("Stray");
    expect(await org("org_remove_person", stray, "Never joined")).toEqual({ deleted: true });
  });

  it("keeps the record of someone with reports, and can restore them", async () => {
    const [kai, lani] = [await w.join("Kai"), await w.join("Lani")];
    await w.report(kai, JAN4, 90000);
    await w.report(lani, JAN4, 50000);
    await w.publish(JAN4);
    await session(kai);
    expect(await org("org_remove_person", kai, "Not on staff")).toEqual({ deleted: false });
    expect(await sessions(kai)).toBe(0);
    expect(await w.rpc(kai, "get_me")).toMatchObject({ enrolled: false, removed: true });
    await expect(w.rpc(kai, "submit_report", "2027-01-11", 1, 0, 0)).rejects.toThrow(/removed/);
    await expect(w.rpc(kai, "season_standings")).rejects.toThrow(/Join the challenge/);
    expect(await w.rpc(kai, "enroll", "Kai", "ALOHA-TEST-27")).toMatchObject({ ok: false });
    expect(await org("org_week", JAN4)).toMatchObject({ unpublished_changes: 1, eligible_participants: 1 });
    expect((await org("org_overview")).participants).toBe(1);

    await w.publish(JAN4, 1, "Removed a non-staff entry");
    expect(await w.rpc(lani, "weekly_standings", JAN4)).toMatchObject([{ display_name: "Lani", rank: 1 }]);

    await org("org_restore_person", kai);
    expect(await w.rpc(kai, "get_me")).toMatchObject({ enrolled: true, removed: false });
    await org("org_set_report_status", await w.reportId(kai, JAN4), "active", "Restored to the challenge");
    expect(await org("org_week", JAN4)).toMatchObject({ unpublished_changes: 1, eligible_participants: 2 });
  });

  it("will not remove a standing winner", async () => {
    const kai = await w.join("Kai");
    await w.report(kai, "2027-01-11", 50000);
    await w.publish("2027-01-11");
    await w.award(kai, "2027-01-11");
    await expect(org("org_remove_person", kai, "Not on staff")).rejects.toThrow(/Void it first/);
  });
});
