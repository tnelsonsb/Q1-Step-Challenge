import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";
import { clock, participant, sql } from "./local";

test.describe.configure({ mode: "serial" });

const API = "http://127.0.0.1:54321";
const KEY = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ?? "sb_publishable_ACJWlzQHlZjBrEguHvfOxg_3BJgxAaH";
const SHOTS = process.env.SCREENSHOT_DIR;

let kai: Page;
let organizer: Page;

test.beforeAll(async ({ browser }) => {
  const options = { viewport: { width: 375, height: 740 }, hasTouch: true, baseURL: "http://127.0.0.1:3000", deviceScaleFactor: SHOTS ? 2 : 1 };
  kai = await (await browser.newContext(options)).newPage();
  organizer = await (await browser.newContext(options)).newPage();
});

/** Every main screen: accessible, and no sideways scrolling on a narrow phone. */
async function inspect(page: Page, name: string) {
  await expect(page.getByText("Loading…")).toHaveCount(0);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: true });
  const size = page.viewportSize()!;
  await page.setViewportSize({ width: 320, height: size.height });
  expect(await page.evaluate(() => document.documentElement.scrollWidth), `${name} fits 320px`).toBeLessThanOrEqual(320);
  await page.setViewportSize(size);
  const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"]).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(" ")}`), `${name} accessibility`).toEqual([]);
}

async function signIn(page: Page, address: string, secret: string, organizer = false) {
  await page.goto("/login");
  if (organizer) await page.getByRole("button", { name: "Organizer? Use a password" }).click();
  await page.getByLabel("Email").fill(address);
  await page.getByLabel(organizer ? "Password" : "PIN", { exact: true }).fill(secret);
  await page.getByRole("button", { name: "Sign in", exact: true }).click();
}

async function accessToken(page: Page) {
  const cookies = (await page.context().cookies()).filter((c) => /^sb-.*-auth-token(\.\d+)?$/.test(c.name)).sort((a, b) => a.name.localeCompare(b.name));
  const raw = decodeURIComponent(cookies.map((c) => c.value).join("")).replace(/^base64-/, "");
  return JSON.parse(Buffer.from(raw, "base64url").toString()).access_token as string;
}

const api = (path: string, token?: string, body?: object) =>
  fetch(`${API}/rest/v1/${path}`, {
    method: body ? "POST" : "GET",
    headers: { apikey: KEY, "Accept-Profile": "trail", "Content-Profile": "trail", "Content-Type": "application/json", ...(token && { Authorization: `Bearer ${token}` }) },
    body: body && JSON.stringify(body),
  });

test("signed-out visitors reach only the sign-in page", async ({ page }) => {
  for (const path of ["/", "/report", "/progress", "/standings", "/rules", "/organizer", "/organizer/settings", "/organizer/export?type=season"]) {
    await page.goto(path);
    await expect(page, path).toHaveURL(/\/login$/);
  }
  await inspect(page, "login");
  for (const path of ["weekly_reports", "participants", "published_results", "trail_weeks"]) expect((await api(path)).status, path).toBe(401);
  expect((await api("rpc/season_standings", undefined, {})).status).toBe(401);
});

test("a participant joins with an email, a PIN and the staff code", async () => {
  await clock("2027-01-08T12:00"); // Friday of the first week
  await sql("select trail_private.set_signup_code('ALOHA-2027')");
  await kai.goto("/login");
  await kai.getByRole("link", { name: "Join the challenge" }).click();
  await expect(kai.getByRole("heading", { name: "Join the challenge" })).toBeVisible();
  await inspect(kai, "join");
  await kai.getByLabel("Email").fill("kai@example.test");
  await kai.getByLabel("Choose a 6-digit PIN").fill("123456");
  await kai.getByLabel("Display name").fill("Kai Nāone");
  await kai.getByLabel("Staff signup code").fill("not-the-code");
  await kai.getByRole("button", { name: "Join the trail" }).click();
  await expect(kai.getByText("Choose 6 digits that are not all the same")).toBeVisible();
  await kai.getByLabel("Choose a 6-digit PIN").fill("482913");
  await kai.getByRole("button", { name: "Join the trail" }).click();
  // The account exists now, so only the code needs another try.
  await expect(kai.getByText("That signup code does not match")).toBeVisible();
  await expect(kai.getByLabel("Choose a 6-digit PIN")).toHaveCount(0);
  await expect(kai.getByLabel("Display name")).toHaveValue("Kai Nāone");
  await inspect(kai, "join-retry");
  await kai.getByLabel("Staff signup code").fill("aloha-2027");
  await kai.getByRole("button", { name: "Join the trail" }).click();

  await expect(kai.getByRole("heading", { name: "Wailea Coastal Start" })).toBeVisible();
  await expect(kai.getByText("Tuesday, January 12, 11:59 p.m. Hawaiʻi time")).toBeVisible();
  await kai.goto("/report");
  await expect(kai.getByRole("heading", { name: "Reporting is not open yet" })).toBeVisible();
});

test("signs in again with the PIN, changes it, and an email joins only once", async ({ page }) => {
  await signIn(page, "kai@example.test", "111222");
  await expect(page.getByText("That email and PIN do not match")).toBeVisible();
  await signIn(page, "kai@example.test", "482913");
  await expect(page.getByRole("heading", { name: "Wailea Coastal Start" })).toBeVisible();
  await page.goto("/progress");
  await page.getByText("Change PIN").click();
  await page.getByLabel("Current PIN").fill("000001");
  await page.getByLabel("New 6-digit PIN").fill("739164");
  await page.getByRole("button", { name: "Save PIN" }).click();
  await expect(page.getByText("Your current PIN does not match.")).toBeVisible();
  await page.getByLabel("Current PIN").fill("482913");
  await page.getByRole("button", { name: "Save PIN" }).click();
  await expect(page.getByText("PIN changed.")).toBeVisible();
  await page.getByRole("button", { name: "Sign out" }).click();
  await expect(page).toHaveURL(/\/login$/);

  await page.goto("/join");
  await page.getByLabel("Email").fill("Kai@example.test");
  await page.getByLabel("Choose a 6-digit PIN").fill("590217");
  await page.getByLabel("Display name").fill("Not Kai");
  await page.getByLabel("Staff signup code").fill("aloha-2027");
  await page.getByRole("button", { name: "Join the trail" }).click();
  await expect(page.getByText("That email already has an account")).toBeVisible();
  await signIn(page, "kai@example.test", "739164");
  await expect(page).toHaveURL("http://127.0.0.1:3000/");
});

test("reports a week, sees the score at once and can edit until the cutoff", async () => {
  await clock("2027-01-11T08:00"); // Monday
  await kai.goto("/");
  await expect(kai.getByRole("heading", { name: "Kāʻanapali Shoreline" })).toBeVisible();
  await inspect(kai, "home");
  await kai.getByRole("link", { name: "Report Jan 4 to 10" }).click();

  await kai.getByLabel("Device-tracked steps").fill("42000.5");
  await kai.getByLabel("Bike minutes").fill("40");
  await kai.getByRole("button", { name: "Submit report" }).click();
  await expect(kai.getByLabel("Device-tracked steps")).toBeFocused();
  await expect(kai.getByText("Enter a whole number from 0")).toBeVisible();
  await expect(kai.getByLabel("Bike minutes")).toHaveValue("40");
  await inspect(kai, "report");

  // Keyboard only from here.
  await kai.getByLabel("Device-tracked steps").fill("42,000");
  await kai.keyboard.press("Tab");
  await kai.keyboard.type("30");
  await kai.keyboard.press("Enter");
  await expect(kai.getByRole("heading", { name: "Saved: 51,500 credited steps" })).toBeFocused();
  await expect(kai.getByRole("row", { name: "Swimming, 30 minutes" })).toContainText("+4,500");
  await expect(kai.getByRole("row", { name: "Biking, 40 minutes" })).toContainText("+5,000");
  await inspect(kai, "report-saved");

  await kai.getByRole("button", { name: "Edit these totals" }).click();
  await expect(kai.getByLabel("Device-tracked steps")).toHaveValue("42000");
  await kai.getByLabel("Swim minutes").fill("");
  await kai.getByRole("button", { name: "Save changes" }).click();
  await expect(kai.getByRole("heading", { name: "Saved: 47,000 credited steps" })).toBeVisible();
  expect(await sql("select count(*)::int as n from trail.weekly_reports")).toEqual([{ n: 1 }]);

  await kai.goto("/progress");
  await expect(kai.getByText("Pending", { exact: true })).toBeVisible();
  await expect(kai.locator(".facts div", { hasText: "Finale entries" }).locator("dd")).toHaveText("0");
  await inspect(kai, "progress-pending");
  await kai.goto("/standings");
  await expect(kai.getByText("No weeks are published yet")).toBeVisible();
});

test("participants cannot reach organizer tools or other people's reports", async () => {
  await participant("Lani K.", "2027-01-05T20:00:00Z", { "2027-01-04": [90000, 0, 0], "2027-01-11": [90000, 0, 0] });
  await participant("Noa", "2027-01-05T20:00:00Z", { "2027-01-04": [47000, 0, 0], "2027-01-11": [20000, 0, 0] });
  for (const path of ["/organizer", "/organizer/weeks/2027-01-04", "/organizer/finale", "/organizer/people", "/organizer/settings"]) {
    await kai.goto(path);
    await expect(kai, path).toHaveURL("http://127.0.0.1:3000/");
  }
  const token = await accessToken(kai);
  const reports = await (await api("weekly_reports?select=credited_steps", token)).json();
  expect(reports).toEqual([{ credited_steps: 47000 }]);
  const publish = await api("rpc/publish_week", token, { p_week_start: "2027-01-04", p_expected_revision: 0 });
  expect([publish.status, (await publish.json()).message]).toEqual([403, "Organizer access is required."]);
  expect((await fetch(`${API}/rest/v1/weekly_reports?week_start=eq.2027-01-04`, {
    method: "PATCH", headers: { apikey: KEY, "Content-Profile": "trail", Authorization: `Bearer ${token}`, "Content-Type": "application/json" }, body: '{"tracked_steps":999999}',
  })).status).toBe(403);
});

test("an organizer signs in with a generated password, corrects a report and publishes", async () => {
  await clock("2027-01-13T09:00"); // Wednesday
  // Someone holds the address with a PIN first. Granting access locks them out at once.
  await organizer.goto("/join");
  await organizer.getByLabel("Email").fill("malia@example.test");
  await organizer.getByLabel("Choose a 6-digit PIN").fill("204060");
  await organizer.getByLabel("Display name").fill("Malia");
  await organizer.getByLabel("Staff signup code").fill("wrong-code");
  await organizer.getByRole("button", { name: "Join the trail" }).click();
  await expect(organizer.getByText("That signup code does not match")).toBeVisible();
  const stale = await accessToken(organizer);
  const [{ reply }] = await sql<{ reply: string }>("select trail_private.grant_organizer('malia@example.test') as reply");
  expect((await api("rpc/org_people", stale, {})).status).toBe(403);
  await organizer.context().clearCookies();
  await signIn(organizer, "malia@example.test", "204060");
  await expect(organizer.getByText("do not match")).toBeVisible();
  await signIn(organizer, "malia@example.test", reply.split("Password: ")[1], true);
  await expect(organizer).toHaveURL(/\/organizer$/);
  await expect(organizer.getByText("Ready to review")).toHaveCount(1);
  await inspect(organizer, "organizer");

  await organizer.getByRole("link", { name: "Jan 4 to 10" }).click();
  const lani = organizer.getByRole("listitem").filter({ has: organizer.getByRole("heading", { name: /Lani K\./ }) });
  await lani.getByText("Correct totals").click();
  await lani.getByLabel("Device-tracked steps").fill("61000");
  await lani.getByRole("textbox", { name: "Reason" }).fill("Tracker summary shows 61,000");
  await lani.getByRole("button", { name: "Save correction" }).click();
  await expect(lani.getByText("Submitted as 90,000 steps")).toBeVisible();
  await inspect(organizer, "organizer-week");
  await organizer.getByRole("button", { name: "Publish 3 results" }).click();
  await expect(organizer.getByText("The standings match the reviewed reports.")).toBeVisible();
});

test("an organizer looks after people", async ({ page }) => {
  await sql(`insert into auth.users (id, aud, role, email, email_confirmed_at) values (gen_random_uuid(), 'authenticated', 'authenticated', 'typo@example.test', now())`);
  await organizer.getByRole("link", { name: "People" }).click();
  await expect(organizer.getByText("3 people in the challenge.")).toBeVisible();
  await expect(organizer.getByLabel("All participant emails")).toHaveValue("kai@example.test, lanik@example.test, noa@example.test");
  await inspect(organizer, "organizer-people");

  await organizer.getByLabel("Find by name or email").fill("kai");
  await organizer.getByRole("button", { name: "Search" }).click();
  await expect(organizer.getByRole("heading", { level: 2, name: /Lani K/ })).toHaveCount(0);
  await organizer.getByText("Reset PIN").click();
  await organizer.getByRole("button", { name: "Create a new PIN" }).click();
  const pin = (await organizer.getByText(/New PIN: \d{6}/).textContent())!.match(/\d{6}/)![0];
  await signIn(page, "kai@example.test", "739164");
  await expect(page.getByText("do not match")).toBeVisible();
  await signIn(page, "kai@example.test", pin);
  await expect(page).toHaveURL("http://127.0.0.1:3000/");
  await kai.context().clearCookies();
  await signIn(kai, "kai@example.test", pin);
  await expect(kai).toHaveURL("http://127.0.0.1:3000/");

  await organizer.goto("/organizer/people");
  await organizer.getByText("Accounts that have not joined (1)").click();
  const typo = organizer.getByRole("listitem").filter({ hasText: "typo@example.test" });
  await typo.getByText("Remove", { exact: true }).click();
  await typo.getByLabel("Reason").fill("Mistyped address");
  await typo.getByRole("button", { name: "Delete account" }).click();
  await expect(organizer.getByText("typo@example.test")).toHaveCount(0);
});

test("participants see published standings with ties and their own row", async () => {
  await kai.goto("/standings");
  const rows = kai.getByRole("row");
  await expect(rows.nth(1)).toHaveText(/1Lani K\.61,000/);
  await expect(rows.nth(2)).toHaveText(/2Kai NāoneYou47,000/);
  await expect(rows.nth(3)).toHaveText(/2Noa47,000/);
  await expect(kai.locator("tr.me")).toHaveCount(1);
  expect(await kai.content()).not.toContain("@example.test");
  await inspect(kai, "standings");
  await kai.getByRole("link", { name: "Season" }).click();
  await expect(kai.getByText("Total of 1 published week.")).toBeVisible();
  await kai.goto("/progress");
  await expect(kai.getByText("Published", { exact: true })).toBeVisible();
  await expect(kai.locator(".facts div", { hasText: "Finale entries" }).locator("dd")).toHaveText("1");
  await inspect(kai, "progress");
  await kai.goto("/rules");
  await inspect(kai, "rules");
});

test("records a verified weekly winner and exports the pool", async () => {
  await clock("2027-01-18T08:00");
  await kai.goto("/report");
  await kai.getByLabel("Device-tracked steps").fill("56000");
  await kai.getByRole("button", { name: "Submit report" }).click();
  await expect(kai.getByRole("heading", { name: "Saved: 56,000 credited steps" })).toBeVisible();
  await kai.goto("/progress");
  await expect(kai.getByText("Estimated: 1 entry in this week’s prize drawing")).toBeVisible();
  await expect(kai.getByText("Estimated: 1 finale entry")).toBeVisible();
  await expect(kai.getByText("4,000 credited steps to your second entry.")).toBeVisible();
  await inspect(kai, "progress-estimate");

  await clock("2027-01-20T09:00");
  await organizer.goto("/organizer/weeks/2027-01-11");
  await organizer.getByRole("button", { name: "Publish 3 results" }).click();
  await expect(organizer.getByText("2 people and 4 tickets in the drawing")).toBeVisible();
  const entrants = organizer.getByRole("table");
  await expect(entrants.getByRole("row", { name: /Kai Nāone/ }).getByRole("cell")).toHaveText(["56,000", "1", "In"]);
  await expect(entrants.getByRole("row", { name: /Lani K\./ }).getByRole("cell")).toHaveText(["90,000", "3", "In"]);
  await kai.goto("/progress");
  await expect(kai.getByText("1 entry in this week’s prize drawing", { exact: true })).toBeVisible();
  await expect(kai.getByText("Estimated")).toHaveCount(0);
  await inspect(kai, "progress-entries");
  const download = organizer.waitForEvent("download");
  await organizer.getByRole("link", { name: "Download eligible entries" }).click();
  expect(await readFile(await (await download).path(), "utf8")).toBe("\uFEFFDisplay name,Credited steps,Tickets\r\nKai Nāone,56000,1\r\nLani K.,90000,3\r\n");
  await organizer.getByLabel("Winner").selectOption({ label: "Lani K." });
  await organizer.getByLabel(/I checked/).check();
  await organizer.getByRole("button", { name: "Record verified winner" }).click();
  await expect(organizer.getByText("Lani K. won: Honolulu Coffee Company free drink coupon")).toBeVisible();
  await inspect(organizer, "organizer-prize");

  await organizer.goto("/organizer/finale");
  await expect(organizer.getByText("Still open:")).toBeVisible();
  await inspect(organizer, "organizer-finale");
  await organizer.goto("/organizer/settings");
  await expect(organizer.getByText("Locked because reports have been submitted")).toBeVisible();
  await inspect(organizer, "organizer-settings");

  await kai.goto("/standings");
  await kai.getByLabel("Published week").selectOption({ label: "Jan 4 to 10, Wailea Coastal Start" });
  await expect(kai.getByRole("heading", { name: "Wailea Coastal Start" })).toBeVisible();
});

test("finishes the season with both certificates", async () => {
  await clock("2027-03-31T10:00");
  const id = (await sql<{ id: string }>("select id from auth.users where email = 'malia@example.test'"))[0].id;
  // Publish the remaining weeks through the same function the button calls.
  await sql(`do $$ declare w date; begin
    perform set_config('request.jwt.claims', '{"sub":"${id}"}', true);
    for w in select week_start from trail_private.active_weeks where trail_private.revision(week_start) = 0 order by 1 loop
      perform trail.publish_week(w, 0); end loop; end $$`);
  await organizer.goto("/organizer/finale");
  await organizer.getByLabel("Winner").selectOption({ label: "Lani K." });
  await organizer.getByLabel(/I checked/).check();
  await organizer.getByRole("button", { name: "Record verified winner" }).click();
  await expect(organizer.getByText("Lani K. won: Trilogy Sailing gift certificate (reference value $277)")).toBeVisible();
  await expect(organizer.getByText("3 tickets across 2 people")).toBeVisible();
  await expect(organizer.getByLabel("Winner").locator("option")).toHaveText(["Choose from the pool", "Kai Nāone", "Noa"]);
  await organizer.getByLabel("Winner").selectOption({ label: "Noa" });
  await organizer.getByLabel(/I checked/).check();
  await organizer.getByRole("button", { name: "Record verified winner" }).click();
  await expect(organizer.getByText("Noa won: Trilogy Sailing gift certificate")).toBeVisible();

  await kai.goto("/");
  await expect(kai.getByRole("heading", { name: "Reporting is finished" })).toBeVisible();
  await kai.getByRole("button", { name: "Sign out" }).click();
  await expect(kai).toHaveURL(/\/login$/);
});
