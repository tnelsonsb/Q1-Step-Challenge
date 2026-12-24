const TIME_ZONE = "Pacific/Honolulu";

const number = new Intl.NumberFormat("en-US");
export const steps = (n: number) => number.format(n);

export const plural = (n: number, one: string, many = `${one}s`) => `${steps(n)} ${n === 1 ? one : many}`;

/** Once a week is published its score is final, so the message looks back instead of ahead. */
export function nextEntryText({ entries, estimated, remaining }: { entries: number; estimated: boolean; remaining: number | null }) {
  if (!remaining) return "";
  const next = ["first", "second", "third"][entries];
  return estimated ? `${plural(remaining, "credited step")} to your ${next} entry.` : `You were ${plural(remaining, "credited step")} short of a ${next} entry.`;
}

/** Format a calendar date (YYYY-MM-DD) without any time-zone shift. */
function calendar(date: string, options: Intl.DateTimeFormatOptions) {
  return new Intl.DateTimeFormat("en-US", { ...options, timeZone: "UTC" }).format(new Date(`${date}T00:00:00Z`));
}

export const longDate = (date: string) => calendar(date, { weekday: "long", month: "long", day: "numeric" });
export const shortDate = (date: string) => calendar(date, { month: "short", day: "numeric" });

export function addDays(date: string, days: number) {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** "Jan 4 to 10" or "Jan 25 to 31" or "Mar 29 to Apr 4". */
export function weekRange(weekStart: string) {
  const end = addDays(weekStart, 6);
  const sameMonth = weekStart.slice(0, 7) === end.slice(0, 7);
  return `${shortDate(weekStart)} to ${sameMonth ? Number(end.slice(8)) : shortDate(end)}`;
}

/** Closing instants are exclusive midnights, so name the last minute people actually have. */
export function deadline(closesAt: string) {
  const last = new Date(new Date(closesAt).getTime() - 60_000);
  const day = new Intl.DateTimeFormat("en-US", { timeZone: TIME_ZONE, weekday: "long", month: "long", day: "numeric" }).format(last);
  return `${day}, 11:59 p.m. Hawaiʻi time`;
}

export function hawaiiDateTime(instant: string) {
  const text = new Intl.DateTimeFormat("en-US", {
    timeZone: TIME_ZONE, month: "short", day: "numeric", hour: "numeric", minute: "2-digit",
  }).format(new Date(instant));
  return `${text.replace("AM", "a.m.").replace("PM", "p.m.")} HST`;
}

export function hawaiiDay(instant: string) {
  return new Intl.DateTimeFormat("en-US", { timeZone: TIME_ZONE, weekday: "long", month: "long", day: "numeric" }).format(new Date(instant));
}

export const isWeek = (value: unknown): value is string => typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value);
