/**
 * Read a typed whole number. Accepts thousands separators ("42,000") because people copy
 * totals from health apps. Returns null for anything that is not a nonnegative whole number.
 */
export function wholeNumber(input: unknown, max: number, blank: "zero" | "invalid" = "invalid"): number | null {
  const text = String(input ?? "").trim();
  if (text === "") return blank === "zero" ? 0 : null;
  if (!/^(\d+|\d{1,3}(,\d{3})+)$/.test(text)) return null;
  const value = Number(text.replaceAll(",", ""));
  return value <= max ? value : null;
}

export const MAX_STEPS = 1_000_000;
export const MAX_MINUTES = 10_080; // minutes in a week
