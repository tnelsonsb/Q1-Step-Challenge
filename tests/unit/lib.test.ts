import { describe, expect, it } from "vitest";
import { toCsv } from "@/lib/csv";
import { deadline, longDate, nextEntryText, weekRange } from "@/lib/format";
import { pinOk } from "@/lib/pin";
import { MAX_STEPS, wholeNumber } from "@/lib/whole-number";

describe("wholeNumber", () => {
  it.each([["0", 0], ["42000", 42000], ["42,000", 42000], [" 1,000,000 ", 1000000]])("reads %j", (text, value) => {
    expect(wholeNumber(text, MAX_STEPS)).toBe(value);
  });
  it.each(["", "-1", "1.5", "1e5", "4,20", "abc", "0x10", "1000001"])("rejects %j", (text) => {
    expect(wholeNumber(text, MAX_STEPS)).toBeNull();
  });
  it("treats blank as zero only when asked", () => {
    expect(wholeNumber("", 10, "zero")).toBe(0);
    expect(wholeNumber(null, 10, "zero")).toBe(0);
  });
});

describe("pinOk", () => {
  it.each(["482913", "000001", "112233"])("accepts %j", (pin) => expect(pinOk(pin)).toBe(true));
  it.each(["", "12345", "1234567", "abcdef", "111111", "123456", "456789", "567890", "654321", "987654", "12 456"])("rejects %j", (pin) => expect(pinOk(pin)).toBe(false));
});

describe("nextEntryText", () => {
  it.each([
    [{ entries: 1, estimated: true, remaining: 4000 }, "4,000 credited steps to your second entry."],
    [{ entries: 0, estimated: true, remaining: 1 }, "1 credited step to your first entry."],
    [{ entries: 2, estimated: false, remaining: 500 }, "You were 500 credited steps short of a third entry."],
    [{ entries: 3, estimated: false, remaining: null }, ""],
  ])("describes %j", (drawing, text) => expect(nextEntryText(drawing)).toBe(text));
});

describe("dates", () => {
  it("names the last Tuesday minute for an exclusive Wednesday midnight", () => {
    expect(deadline("2027-01-13T10:00:00Z")).toBe("Tuesday, January 12, 11:59 p.m. Hawaiʻi time");
    expect(deadline("2027-03-31T10:00:00Z")).toBe("Tuesday, March 30, 11:59 p.m. Hawaiʻi time");
  });
  it("keeps calendar dates fixed in any server time zone", () => {
    expect(longDate("2027-01-04")).toBe("Monday, January 4");
    expect(weekRange("2027-01-04")).toBe("Jan 4 to 10");
    expect(weekRange("2027-02-22")).toBe("Feb 22 to 28");
    expect(weekRange("2027-03-29")).toBe("Mar 29 to Apr 4");
  });
});

describe("toCsv", () => {
  it("quotes, keeps Hawaiian text and defuses formulas", () => {
    expect(toCsv(["Name", "Steps"], [["Kealiʻi, K.", 5], ['=HYPERLINK("x")', -1]])).toBe(
      '\uFEFFName,Steps\r\n"Kealiʻi, K.",5\r\n"\'=HYPERLINK(""x"")",-1\r\n',
    );
  });
});
