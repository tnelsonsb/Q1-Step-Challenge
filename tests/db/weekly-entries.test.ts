import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ALL_WEEKS, JAN11, JAN4, World } from "./harness";

let w: World;
beforeEach(async () => { w = await World.open(); });
afterEach(async () => { await w.close(); });

type Entrant = { display_name: string; in_pool: boolean; tickets: number };
const pool = async (week: string): Promise<Entrant[]> => (await w.rpc(w.organizer, "org_week", week)).pool;
const drawn = async (week: string) => (await pool(week)).filter((e) => e.in_pool).map((e) => [e.display_name, e.tickets]);
const earned = async (user: string, week: string) =>
  (await w.rpc(user, "get_progress")).weeks.find((x: { week_start: string }) => x.week_start === week).entries;

describe("weekly and finale entries", () => {
  it.each([
    [34999, 0, 1], [35000, 1, 25000], [59999, 1, 1], [60000, 2, 30000], [89999, 2, 1], [90000, 3, null], [100000, 3, null],
  ])("gives %i credited steps %i entries, for the participant and the organizer", async (steps, entries, remaining) => {
    const kai = await w.join("Kai");
    await w.report(kai, JAN11, steps);
    expect(await earned(kai, JAN11)).toEqual({ entries, estimated: true, remaining });
    await w.publish(JAN11);
    expect(await earned(kai, JAN11)).toEqual({ entries, estimated: false, remaining });
    expect(await drawn(JAN11)).toEqual(entries ? [["Kai", entries]] : []);
    expect((await w.rpc(kai, "get_progress")).season.finale_entries).toBe(entries);
  });

  it("counts converted swim and bike credits", async () => {
    const kai = await w.join("Kai");
    await w.report(kai, JAN11, 50500, 30, 40); // 50,500 + 4,500 + 5,000
    await w.publish(JAN11);
    expect(await drawn(JAN11)).toEqual([["Kai", 2]]);
  });

  it("has no drawing without a scheduled prize, but every week earns finale entries with no cap", async () => {
    const kai = await w.join("Kai");
    await w.report(kai, JAN4, 90000);
    await w.publish(JAN4);
    expect(await earned(kai, JAN4)).toEqual({ entries: 3, estimated: false, remaining: null });
    expect(await pool(JAN4)).toEqual([]);
    expect((await w.rpc(kai, "get_progress")).season.finale_entries).toBe(3);
    for (const week of ALL_WEEKS.slice(1, 8)) {
      await w.report(kai, week, 90000);
      await w.publish(week);
    }
    expect((await w.rpc(kai, "get_progress")).season.finale_entries).toBe(24);
  });

  it("weights one row per person: three people, six tickets", async () => {
    for (const [name, steps] of [["Ana", 35000], ["Ben", 60000], ["Cal", 90000]] as const) await w.report(await w.join(name, "2027-01-05T09:00"), JAN11, steps);
    await w.publish(JAN11);
    expect(await drawn(JAN11)).toEqual([["Ana", 1], ["Ben", 2], ["Cal", 3]]);
  });

  it("keeps an earlier winner of the prize type out until everyone eligible has won it", async () => {
    const [ana, ben] = [await w.join("Ana"), await w.join("Ben")];
    const play = async (week: string) => {
      await w.report(ana, week, 90000);
      await w.report(ben, week, 35000);
      await w.publish(week);
    };
    await play("2027-01-25"); // merchandise
    await w.award(ana, "2027-01-25");
    await play("2027-02-15");
    expect(await drawn("2027-02-15")).toEqual([["Ben", 1]]);
    await expect(w.award(ana, "2027-02-15")).rejects.toThrow(/not in the eligible pool/);
    await w.award(ben, "2027-02-15");
    await play("2027-03-01");
    expect(await drawn("2027-03-01")).toEqual([["Ana", 3], ["Ben", 1]]);
  });

  it("follows corrections and exclusions only after republishing, and repeats safely", async () => {
    const [ana, ben] = [await w.join("Ana"), await w.join("Ben")];
    await w.report(ana, JAN11, 89999);
    await w.report(ben, JAN11, 35000);
    await w.publish(JAN11);
    await w.rpc(w.organizer, "org_correct_report", await w.reportId(ana, JAN11), 90000, 0, 0, "Tracker shows 90,000");
    expect(await drawn(JAN11)).toEqual([["Ana", 2], ["Ben", 1]]);
    expect(await earned(ana, JAN11)).toMatchObject({ entries: 2, estimated: false });
    await w.publish(JAN11, 1, "Corrected Ana");
    await w.publish(JAN11, 1, "Corrected Ana"); // a repeated request changes nothing
    expect(await drawn(JAN11)).toEqual([["Ana", 3], ["Ben", 1]]);
    await w.publish(JAN11, 2, "Published again");
    expect(await drawn(JAN11)).toEqual([["Ana", 3], ["Ben", 1]]);
    expect(await earned(ana, JAN11)).toMatchObject({ entries: 3, estimated: false });
    expect((await w.rpc(ana, "get_progress")).season.finale_entries).toBe(3);

    await w.rpc(w.organizer, "org_set_report_status", await w.reportId(ana, JAN11), "excluded", "Not verified");
    expect(await drawn(JAN11)).toEqual([["Ana", 3], ["Ben", 1]]);
    await w.publish(JAN11, 3, "Excluded Ana");
    expect(await drawn(JAN11)).toEqual([["Ben", 1]]);
    expect(await earned(ana, JAN11)).toBeNull();
  });

  it("keeps the recorded pool, and draws again from the current one after a void", async () => {
    const ana = await w.join("Ana");
    await w.report(ana, JAN11, 60000);
    await w.publish(JAN11);
    const award = await w.award(ana, JAN11);
    await w.rpc(w.organizer, "org_correct_report", await w.reportId(ana, JAN11), 90000, 0, 0, "Tracker shows 90,000");
    await w.publish(JAN11, 1, "Corrected Ana");
    expect(await drawn(JAN11)).toEqual([["Ana", 2]]);
    await w.rpc(w.organizer, "org_void_award", award, "Recorded before the correction");
    expect(await drawn(JAN11)).toEqual([["Ana", 3]]);
  });
});
