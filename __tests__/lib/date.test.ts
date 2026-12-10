import { describe, expect, it } from "vitest";

import { formatShortDate } from "../../src/lib/date";

describe("formatShortDate", () => {
  it("formats a Keystatic date as a short month and day", () => {
    expect(formatShortDate("2026-12-07")).toBe("Dec 7");
  });

  it("keeps the calendar day rather than shifting to the previous day", () => {
    expect(formatShortDate("2026-01-01")).toBe("Jan 1");
  });

  it("returns null for missing or invalid input", () => {
    expect(formatShortDate(null)).toBeNull();
    expect(formatShortDate("not a date")).toBeNull();
  });
});
