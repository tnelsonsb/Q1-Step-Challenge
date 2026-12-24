import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { ALL_WEEKS, JAN11, JAN4, World } from "./harness";

let w: World;
beforeEach(async () => { w = await World.open(); });
afterEach(async () => { await w.close(); });

describe("scoring", () => {
  it("scores the brief's example at 51,500 with a breakdown", async () => {
    const kai = await w.join("Kai");
    expect(await w.report(kai, JAN4, 42000, 30, 40)).toMatchObject({
      tracked_steps: 42000, swim_credit: 4500, bike_credit: 5000, credited_steps: 51500, qualifies: true, badge: null,
    });
  });

  it.each([
    [34999, false, null], [35000, true, null], [59999, true, null], [60000, true, "milestone"],
    [89999, true, "milestone"], [90000, true, "stretch"],
  ])("treats thresholds as inclusive at %i", async (steps, qualifies, badge) => {
    const kai = await w.join("Kai");
    expect(await w.report(kai, JAN4, steps)).toMatchObject({ credited_steps: steps, qualifies, badge });
  });

  it("accepts zero, defaults blank minutes to zero and rejects bad totals", async () => {
    const kai = await w.join("Kai");
    await w.at("2027-01-11T09:00");
    expect(await w.rpc(kai, "submit_report", JAN4, 0, null, null)).toMatchObject({ credited_steps: 0, swim_minutes: 0 });
    await expect(w.rpc(kai, "submit_report", JAN4, null, 0, 0)).rejects.toThrow(/device-tracked/);
    await expect(w.rpc(kai, "submit_report", JAN4, -1, 0, 0)).rejects.toThrow(/whole number/);
    await expect(w.rpc(kai, "submit_report", JAN4, 10, -5, 0)).rejects.toThrow(/whole number/);
    await expect(w.rpc(kai, "submit_report", JAN4, 10, 0, 10081)).rejects.toThrow(/whole number/);
    await expect(w.rpc(kai, "submit_report", JAN4, "1.5", 0, 0)).rejects.toThrow(/integer/);
  });
});

describe("calendar", () => {
  it.each([[JAN4, 12, "Wailea Coastal Start"], [JAN11, 11, "Kāʻanapali Shoreline"]])(
    "launching %s gives %i weeks, eight prizes and the same ending",
    async (launch, count, first) => {
      await w.launch(launch);
      const { weeks } = await w.rpc(w.organizer, "org_overview");
      expect(weeks).toHaveLength(count);
      expect(weeks[0]).toMatchObject({ week_start: launch, stop_name: first, stop_number: 1 });
      expect(weeks.filter((x: { prize_name: string | null }) => x.prize_name)).toHaveLength(8);
      const last = weeks.at(-1);
      expect(last).toMatchObject({ week_start: "2027-03-22", stop_name: "Haleakalā Sunrise" });
      expect(new Date(last.closes_at).toISOString()).toBe("2027-03-31T10:00:00.000Z");
      const kai = await w.join("Kai");
      const me = await w.rpc(kai, "get_me");
      expect(new Date(me.registration_closes_at).toISOString()).toBe("2027-03-29T10:00:00.000Z");
    },
  );

  it("keeps stops on their dates when the later launch is chosen", async () => {
    await w.launch(JAN11);
    const kai = await w.join("Kai", "2027-01-05T09:00");
    expect(await w.rpc(kai, "get_home")).toMatchObject({ phase: "before", stop: { week_start: JAN11 }, report_week: { week_start: JAN11 } });
    await w.at("2027-01-11T09:00");
    await expect(w.rpc(kai, "submit_report", JAN4, 100, 0, 0)).rejects.toThrow(/not part of the challenge/);
  });

  it("locks the launch date once anyone has reported", async () => {
    await w.rpc(w.organizer, "org_set_launch_date", JAN11);
    await w.rpc(w.organizer, "org_set_launch_date", JAN4);
    await expect(w.rpc(w.organizer, "org_set_launch_date", "2027-01-18")).rejects.toThrow(/January 4 or January 11/);
    await w.report(await w.join("Kai"), JAN4, 10);
    await expect(w.rpc(w.organizer, "org_set_launch_date", JAN11)).rejects.toThrow(/locked/);
  });
});

describe("reporting window and signup", () => {
  it("opens Monday 12:00 a.m. and closes before Wednesday 12:00 a.m. in Hawaii", async () => {
    const kai = await w.join("Kai");
    const submit = () => w.rpc(kai, "submit_report", JAN4, 1000, 0, 0);
    await w.at("2027-01-10T23:59:59");
    await expect(submit()).rejects.toThrow(/not opened/);
    await w.at("2027-01-11T00:00");
    await expect(submit()).resolves.toMatchObject({ credited_steps: 1000 });
    await w.at("2027-01-12T23:59:59");
    await expect(submit()).resolves.toMatchObject({ credited_steps: 1000 });
    await w.at("2027-01-13T00:00");
    await expect(submit()).rejects.toThrow(/has closed/);
  });

  it("shows the eligible week and next deadline on the home screen", async () => {
    const kai = await w.join("Kai", "2027-01-06T09:00");
    expect(await w.rpc(kai, "get_home")).toMatchObject({ phase: "active", report_week: { week_start: JAN4, is_open: false } });
    await w.at("2027-01-12T09:00");
    expect(await w.rpc(kai, "get_home")).toMatchObject({ stop: { week_start: JAN11 }, report_week: { week_start: JAN4, is_open: true } });
    await w.at("2027-01-13T00:00");
    expect(await w.rpc(kai, "get_home")).toMatchObject({ report_week: { week_start: JAN11, is_open: false } });
    await w.at("2027-03-31T00:00");
    expect(await w.rpc(kai, "get_home")).toMatchObject({ phase: "finished", report_week: null });
  });

  it("lets a midweek signup report the whole signup week", async () => {
    const lani = await w.join("Lani", "2027-01-21T15:00");
    expect(await w.report(lani, "2027-01-18", 40000)).toMatchObject({ credited_steps: 40000 });
  });

  it("does not let a Monday signup report last week while its window is open", async () => {
    const lani = await w.join("Lani", "2027-01-18T08:00");
    await expect(w.rpc(lani, "submit_report", JAN11, 40000, 0, 0)).rejects.toThrow(/first eligible week/);
    expect(await w.rpc(lani, "get_home")).toMatchObject({ report_week: { week_start: "2027-01-18", is_open: false } });
  });

  it("assigns the signup week by Hawaii date, not UTC", async () => {
    // Sunday 11 p.m. in Hawaii is already Monday in UTC.
    const lani = await w.join("Lani", "2027-01-17T23:00");
    expect(await w.rpc(lani, "get_progress")).toMatchObject({ first_week: JAN11 });
  });

  it("carries a March 26 signup through the final prize and finale entry", async () => {
    const lani = await w.join("Lani", "2027-03-26T12:00");
    await w.at("2027-03-30T23:59:59");
    await w.rpc(lani, "submit_report", "2027-03-22", 35000, 0, 0);
    await w.publish("2027-03-22");
    expect((await w.rpc(w.organizer, "org_week", "2027-03-22")).pool).toMatchObject([{ user_id: lani, in_pool: true }]);
    expect(await w.rpc(lani, "get_progress")).toMatchObject({ season: { finale_entries: 1 } });
  });

  it("closes registration at March 29 12:00 a.m. but keeps reporting open", async () => {
    const lani = await w.join("Lani", "2027-03-28T23:59:59");
    await w.at("2027-03-29T00:00");
    const late = await w.account("Late");
    await expect(w.rpc(late, "enroll", "Late", "ALOHA-TEST-27")).rejects.toThrow(/Registration closed/);
    expect(await w.rpc(late, "get_me")).toMatchObject({ registration_open: false, enrolled: false });
    await expect(w.rpc(lani, "submit_report", "2027-03-22", 1, 0, 0)).resolves.toBeTruthy();
  });

  it("requires an active account and the right code, and limits guesses", async () => {
    const unverified = await w.account("Nope", false);
    await expect(w.rpc(unverified, "enroll", "Nope", "ALOHA-TEST-27")).rejects.toThrow(/not active/);
    const guesser = await w.account("Guess");
    for (let i = 0; i < 8; i++) {
      expect(await w.rpc(guesser, "enroll", "Guess", `wrong-${i}`)).toMatchObject({ ok: false });
    }
    expect(await w.rpc(guesser, "enroll", "Guess", "ALOHA-TEST-27")).toMatchObject({ ok: false, message: expect.stringMatching(/Too many/) });
    const kai = await w.join("Kai");
    expect(await w.rpc(kai, "enroll", "Changed", "whatever")).toEqual({ ok: true }); // retry is harmless
    expect(await w.rpc(await w.account("Twin"), "enroll", " kAI ", "ALOHA-TEST-27")).toMatchObject({ ok: false, message: expect.stringMatching(/already uses/) });
    await expect(w.rpc(guesser, "enroll", "a@b.co", "x")).rejects.toThrow(/not an email/);
  });
});

describe("publishing", () => {
  it("updates one report and shows it as pending until published", async () => {
    const kai = await w.join("Kai");
    await w.report(kai, JAN4, 20000);
    await w.report(kai, JAN4, 61000);
    expect(await w.as(kai, "select tracked_steps from trail.weekly_reports")).toEqual([{ tracked_steps: 61000 }]);

    let progress = await w.rpc(kai, "get_progress");
    expect(progress.weeks.at(-1)).toMatchObject({ state: "pending", published: null, report: { credited_steps: 61000 } });
    expect(progress).toMatchObject({ season: null, next_badge: { badge: "stretch", remaining: 29000 } });
    expect(await w.rpc(kai, "weekly_standings", JAN4)).toEqual([]);
    expect(await w.rpc(kai, "season_standings")).toEqual([]);

    await w.publish(JAN4);
    progress = await w.rpc(kai, "get_progress");
    expect(progress.weeks.at(-1)).toMatchObject({ state: "published", published: { rank: 1, badge: "milestone" } });
    expect(progress.season).toEqual({ total: 61000, rank: 1, finale_entries: 2 });
  });

  it("refuses to publish before the cutoff and is safe to retry", async () => {
    const kai = await w.join("Kai");
    await w.report(kai, JAN4, 40000);
    await w.at("2027-01-12T23:59:59");
    await expect(w.rpc(w.organizer, "publish_week", JAN4, 0, null)).rejects.toThrow(/once reporting closes/);
    expect(await w.publish(JAN4)).toEqual({ changed: true, revision: 1, results: 1 });
    expect(await w.publish(JAN4)).toEqual({ changed: false, revision: 1 });
    const { rows } = await w.db.query("select count(*)::int as n from trail.published_results");
    expect(rows[0].n).toBe(1);
    expect(await w.rpc(kai, "get_progress")).toMatchObject({ season: { finale_entries: 1 } });
  });

  it("holds corrections back until an explicit republish, with an audit trail", async () => {
    const [kai, lani] = [await w.join("Kai"), await w.join("Lani")];
    await w.report(kai, JAN11, 50000);
    await w.report(lani, JAN11, 45000);
    const report = await w.reportId(kai, JAN11);
    await expect(w.rpc(w.organizer, "org_correct_report", report, 1, 0, 0, "too early")).rejects.toThrow(/after the reporting deadline/);
    await w.publish(JAN11);
    await w.award(kai, JAN11);

    await expect(w.rpc(w.organizer, "org_correct_report", report, 30000, 0, 0, " ")).rejects.toThrow(/reason/);
    await w.rpc(w.organizer, "org_correct_report", report, 30000, 0, 0, "Tracker shows 30,000");
    expect((await w.rpc(lani, "weekly_standings", JAN11))[0]).toMatchObject({ display_name: "Kai", credited_steps: 50000 });
    expect(await w.rpc(w.organizer, "org_week", JAN11)).toMatchObject({ unpublished_changes: 1, revision: 1 });

    await expect(w.publish(JAN11, 1)).rejects.toThrow(/reason/);
    expect(await w.publish(JAN11, 1, "Corrected Kai")).toMatchObject({ changed: true, revision: 2 });
    expect(await w.publish(JAN11, 1, "Corrected Kai")).toEqual({ changed: false, revision: 2 });
    expect((await w.rpc(lani, "weekly_standings", JAN11))[0]).toMatchObject({ display_name: "Lani", rank: 1 });

    const week = await w.rpc(w.organizer, "org_week", JAN11);
    expect(week.award).toMatchObject({ winner_id: kai, status: "verified" }); // past award kept
    expect(week.pool).toHaveLength(2); // pool as it was when drawn
    expect(week.audit.map((a: { action: string }) => a.action)).toEqual(["week_republished", "report_corrected", "award_recorded", "week_published"]);
    expect(week.audit[1]).toMatchObject({ participant: "Kai", reason: "Tracker shows 30,000", before: { credited_steps: 50000 }, after: { credited_steps: 30000 } });
    await expect(w.db.query("delete from trail.audit_log")).rejects.toThrow(/append-only/);
  });

  it("drops excluded reports at the next publish and can restore them", async () => {
    const kai = await w.join("Kai");
    await w.report(kai, JAN4, 50000);
    await w.publish(JAN4);
    const id = await w.reportId(kai, JAN4);
    await w.rpc(w.organizer, "org_set_report_status", id, "excluded", "Duplicate device");
    await w.publish(JAN4, 1, "Removed invalid report");
    expect(await w.rpc(kai, "weekly_standings", JAN4)).toEqual([]);
    expect((await w.rpc(kai, "get_progress")).weeks.at(-1)).toMatchObject({ state: "excluded", published: null });
    await w.rpc(w.organizer, "org_set_report_status", id, "active", "Verified after all");
    await w.publish(JAN4, 2, "Restored report");
    expect(await w.rpc(kai, "weekly_standings", JAN4)).toHaveLength(1);
  });
});

describe("standings and prizes", () => {
  it("shares ranks on ties and totals the season from published weeks", async () => {
    const [a, b, c] = [await w.join("Ana"), await w.join("Ben"), await w.join("Cal")];
    for (const [u, s] of [[a, 50000], [b, 50000], [c, 10000]] as const) await w.report(u, JAN4, s);
    await w.publish(JAN4);
    await w.report(c, JAN11, 40001);
    const ranks = (rows: { display_name: string; rank: number; credited_steps: number }[]) => rows.map((r) => [r.display_name, r.rank, r.credited_steps]);
    expect(ranks(await w.rpc(a, "weekly_standings", JAN4))).toEqual([["Ana", 1, 50000], ["Ben", 1, 50000], ["Cal", 3, 10000]]);
    expect(ranks(await w.rpc(a, "season_standings"))).toEqual([["Ana", 1, 50000], ["Ben", 1, 50000], ["Cal", 3, 10000]]);
    await w.publish(JAN11);
    expect(ranks(await w.rpc(a, "season_standings"))).toEqual([["Cal", 1, 50001], ["Ana", 2, 50000], ["Ben", 2, 50000]]);
  });

  it("prefers people who have not won that prize type, then falls back to everyone", async () => {
    const [a, b] = [await w.join("Ana"), await w.join("Ben")];
    const pool = async (week: string) =>
      (await w.rpc(w.organizer, "org_week", week)).pool.filter((e: { in_pool: boolean }) => e.in_pool).map((e: { display_name: string }) => e.display_name);
    const play = async (week: string) => {
      for (const u of [a, b]) await w.report(u, week, 35000);
      await w.publish(week);
    };
    await play(JAN11); // coffee
    expect(await pool(JAN11)).toEqual(["Ana", "Ben"]);
    await expect(w.award(w.organizer, JAN11)).rejects.toThrow(/not in the eligible pool/);
    const first = await w.award(a, JAN11);
    expect(await w.award(a, JAN11)).toBe(first); // retry
    await expect(w.award(b, JAN11)).rejects.toThrow(/already recorded/);

    await play("2027-01-25"); // merchandise: the coffee win does not matter
    expect(await pool("2027-01-25")).toEqual(["Ana", "Ben"]);

    await play("2027-02-08"); // coffee again: Ana steps aside
    expect(await pool("2027-02-08")).toEqual(["Ben"]);
    await expect(w.award(a, "2027-02-08")).rejects.toThrow(/not in the eligible pool/);

    await w.award(b, "2027-01-25");
    await play("2027-02-15"); // merchandise, only Ana left
    expect(await pool("2027-02-15")).toEqual(["Ana"]);
    await w.award(a, "2027-02-15");
    await play("2027-03-01"); // everyone has won merchandise
    expect(await pool("2027-03-01")).toEqual(["Ana", "Ben"]);
  });

  it("keeps under-threshold reports and no-prize weeks out of weekly pools", async () => {
    const [a, b] = [await w.join("Ana"), await w.join("Ben")];
    await w.report(a, JAN4, 90000);
    await w.publish(JAN4);
    expect((await w.rpc(w.organizer, "org_week", JAN4)).pool).toEqual([]);
    await expect(w.award(a, JAN4)).rejects.toThrow(/no scheduled prize/);
    await w.report(a, JAN11, 35000);
    await w.report(b, JAN11, 34999);
    await expect(w.award(a, JAN11)).rejects.toThrow(/Publish this week/);
    await w.publish(JAN11);
    expect((await w.rpc(w.organizer, "org_week", JAN11)).pool).toHaveLength(1);
  });

  it("adds up finale entries all season without a cap, excludes the first winner and weights the drawing", async () => {
    const [a, b, c] = [await w.join("Ana"), await w.join("Ben"), await w.join("Cal")];
    for (const [i, week] of ALL_WEEKS.entries()) {
      await w.report(a, week, 90000);
      if (i < 7) await w.report(b, week, 35000);
      if (i === 0) await w.report(c, week, 35000);
      if (i < 11) await w.publish(week);
    }
    await w.at("2027-03-31T10:00");
    await expect(w.award(a, null, "trilogy_top")).rejects.toThrow(/Publish every week/);
    await w.publish("2027-03-22");

    let finale = await w.rpc(w.organizer, "org_finale");
    expect(finale.blockers).toEqual([]);
    expect(finale.ticket_counts).toMatchObject([
      { display_name: "Ana", qualified_weeks: 12, tickets: 36 }, { display_name: "Ben", qualified_weeks: 7, tickets: 7 }, { display_name: "Cal", tickets: 1 },
    ]);
    expect(finale.drawing_pool).toEqual([]);
    await expect(w.award(b, null, "trilogy_drawing")).rejects.toThrow(/highest-total certificate first/);
    await expect(w.award(b, null, "trilogy_top")).rejects.toThrow(/not in the eligible pool/);
    const top = await w.award(a, null, "trilogy_top");
    finale = await w.rpc(w.organizer, "org_finale");
    expect(finale.top_award).toMatchObject({ winner_id: a, reference_value_usd: 277 });
    expect(finale.drawing_pool).toMatchObject([{ user_id: b, tickets: 7, fallback: false }, { user_id: c, tickets: 1 }]);
    await expect(w.award(a, null, "trilogy_drawing")).rejects.toThrow(/not in the eligible pool/);
    await w.award(b, null, "trilogy_drawing");
    await expect(w.rpc(w.organizer, "org_void_award", top, "changed my mind")).rejects.toThrow(/Void the consistency drawing first/);
  });

  it("offers tied leaders as the first pool and a fallback list for the second", async () => {
    const [a, b, c] = [await w.join("Ana"), await w.join("Ben"), await w.join("Cal")];
    for (const week of ALL_WEEKS) {
      if (week === JAN4) { await w.report(a, week, 30000); await w.report(b, week, 30000); await w.report(c, week, 100); }
      await w.publish(week);
    }
    const finale = await w.rpc(w.organizer, "org_finale");
    expect(finale.leaders.map((l: { display_name: string }) => l.display_name)).toEqual(["Ana", "Ben"]);
    await w.award(b, null, "trilogy_top");
    expect((await w.rpc(w.organizer, "org_finale")).drawing_pool).toMatchObject([
      { user_id: a, tickets: 1, fallback: true }, { user_id: c, tickets: 1, fallback: true },
    ]);
    await w.award(c, null, "trilogy_drawing");
  });
});
