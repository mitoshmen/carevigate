import { describe, it, expect } from "vitest";
import {
  lifeBudget,
  lifePreferences,
  lifeReview,
  lifeStepsHash,
} from "./lifePlan";
describe("life plan keeps financial and clinical decisions separate", () => {
  it("does not turn unknown prices into zero or include completed costs", () => {
    const p = lifeBudget(
      [
        { id: "a", priceKzt: 40000, state: "planned" },
        { id: "b", priceKzt: null, state: "planned" },
        { id: "c", priceKzt: 10000, state: "done" },
      ],
      30000,
      [
        { itemId: "a", month: "2026-12" },
        { itemId: "b", month: "2026-12" },
      ]
    );
    expect(p.knownTotal).toBe(40000);
    expect(p.unknownPrices).toBe(1);
    expect(p.remaining).toBe(2);
    expect(p.months["2026-12"].overBudget).toBe(true);
    expect(p.months["2026-12"].unknown).toBe(1);
  });
  it("does not allocate stages or infer a treatment duration from budget", () => {
    const p = lifeBudget(
      [{ id: "a", priceKzt: 50000, state: "planned" }],
      1000
    );
    expect(p.months).toEqual({});
    expect(p.unallocated).toBe(1);
  });
  it("requires consent, unique weekdays and real dates", () => {
    const p = {
      version: 0,
      monthlyBudget: null,
      weekdays: [6, 7],
      timeWindow: "any",
      worries: "",
      importantDate: null,
      eventNote: "",
      submit: false,
      consent: true,
    };
    expect(lifePreferences.safeParse(p).success).toBe(true);
    for (const bad of [
      { consent: false },
      { weekdays: [7, 7] },
      { monthlyBudget: -1 },
      { importantDate: "2026-02-30" },
      { reviewerName: "Fake doctor" },
    ])
      expect(lifePreferences.safeParse({ ...p, ...bad }).success).toBe(false);
  });
  it("invalidates a review after prices, text or stage versions change", () => {
    const stages = [
      {
        id: "a",
        version: 0,
        priceKzt: 10000,
        state: "planned",
        label: "Stage",
        body: "",
        tooth: 16,
      },
    ];
    const hash = lifeStepsHash(stages);
    expect(lifeStepsHash([...stages].reverse())).toBe(hash);
    expect(lifeStepsHash([{ ...stages[0], priceKzt: 20000 }])).not.toBe(hash);
    expect(lifeStepsHash([{ ...stages[0], version: 1 }])).not.toBe(hash);
    expect(
      lifeReview.safeParse({
        version: 1,
        stepsHash: hash,
        decision: "reviewed",
        note: "Reviewed",
        allocations: [],
        confirmed: false,
      }).success
    ).toBe(false);
  });
});
