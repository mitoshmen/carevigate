import { describe, expect, it } from "vitest";
import { DIARY_METRICS, diaryEntryInput, nextKinds, sharedKinds } from "./diary";

const entry = { familyId: null, kind: "therapy" as const, date: "2026-12-01", values: { systolic: 128, diastolic: 82 }, note: "" };

describe("diary entry input", () => {
  it("keeps readings of the chosen direction", () => {
    expect(diaryEntryInput.safeParse(entry).success).toBe(true);
    expect(diaryEntryInput.safeParse({ ...entry, kind: "oncology", values: { pain: 0, weakness: 10 } }).success).toBe(true);
    expect(diaryEntryInput.safeParse({ ...entry, values: {}, note: "кружилась голова" }).success).toBe(true);
  });
  it("refuses empty, foreign or mistyped readings and future dates", () => {
    for (const bad of [
      { values: {} },
      { values: { pain: 3 } },
      { values: { toString: 3 } },
      { values: { systolic: 1280 } },
      { values: { systolic: Number.NaN } },
      { date: "2999-01-01" },
      { date: "2026-02-31" },
      { note: "a\u202eb" },
      { userId: "someone" },
    ])
      expect(diaryEntryInput.safeParse({ ...entry, ...bad }).success, JSON.stringify(bad)).toBe(false);
  });
  it("has limits for every metric", () => {
    for (const metrics of Object.values(DIARY_METRICS))
      for (const [min, max] of Object.values(metrics)) expect(min).toBeLessThan(max);
  });
  it("keeps readings of the newer sections apart", () => {
    expect(diaryEntryInput.safeParse({ ...entry, kind: "pregnancy", values: { week: 24, weight: 68 } }).success).toBe(true);
    expect(diaryEntryInput.safeParse({ ...entry, kind: "wellbeing", values: { mood: 6, sleep: 7.5 } }).success).toBe(true);
    expect(diaryEntryInput.safeParse({ ...entry, kind: "wellbeing", values: { week: 24 } }).success).toBe(false);
  });
});

describe("sections opened to a doctor", () => {
  it("an older consent never opens the newer sections", () => {
    expect(sharedKinds(null)).toEqual(["therapy", "oncology", "pediatrics"]);
  });
  it("reads what is stored and drops unknown names", () => {
    expect(sharedKinds(["pregnancy", "x"])).toEqual(["pregnancy"]);
    expect(sharedKinds('["wellbeing"]')).toEqual(["wellbeing"]);
    expect(sharedKinds([])).toEqual([]);
  });
  it("switches one section and leaves the rest", () => {
    expect(nextKinds([], true, "pregnancy")).toEqual(["pregnancy"]);
    expect(nextKinds(["therapy", "pregnancy"], false, "therapy")).toEqual(["pregnancy"]);
    expect(nextKinds(["pregnancy"], false, "pregnancy")).toEqual([]);
  });
  it("a page loaded before the update opens only the first three and closes everything", () => {
    expect(nextKinds([], true)).toEqual(["therapy", "oncology", "pediatrics"]);
    expect(nextKinds(["therapy", "pregnancy"], false)).toEqual([]);
  });
});
