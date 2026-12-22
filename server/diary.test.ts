import { describe, expect, it } from "vitest";
import { DIARY_METRICS, diaryEntryInput } from "./diary";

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
});
