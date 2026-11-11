import { describe, it, expect } from "vitest";
import {
  toothNumbers,
  personalSmileInput,
  clinicalSmileInput,
  smileToday,
} from "./smile";
describe("smile data boundaries", () => {
  it("accepts only valid adult and primary FDI numbers", () => {
    expect(toothNumbers).toHaveLength(52);
    for (const tooth of [11, 48, 51, 85])
      expect(
        personalSmileInput.safeParse({
          tooth,
          label: "Note",
          body: "",
          kind: "note",
          appointmentId: null,
          consent: true,
        }).success
      ).toBe(true);
    for (const tooth of [0, 19, 49, 56, 86, 1.5])
      expect(
        personalSmileInput.safeParse({
          tooth,
          label: "Note",
          body: "",
          kind: "note",
          appointmentId: null,
          consent: true,
        }).success
      ).toBe(false);
  });
  it("requires consent and rejects patient price or source injection", () => {
    const p = {
      tooth: null,
      label: "Habit",
      body: "",
      kind: "routine",
      appointmentId: null,
      consent: true,
    };
    expect(personalSmileInput.safeParse(p).success).toBe(true);
    expect(personalSmileInput.safeParse({ ...p, consent: false }).success).toBe(
      false
    );
    expect(personalSmileInput.safeParse({ ...p, priceKzt: 0 }).success).toBe(
      false
    );
    expect(
      personalSmileInput.safeParse({ ...p, source: "doctor" }).success
    ).toBe(false);
  });
  it("distinguishes unknown and zero prices and forbids priced routines", () => {
    const p = {
      tooth: null,
      label: "Stage",
      body: "",
      kind: "step",
      priceKzt: null,
      state: "planned",
    };
    expect(clinicalSmileInput.parse(p).priceKzt).toBe(null);
    expect(clinicalSmileInput.parse({ ...p, priceKzt: 0 }).priceKzt).toBe(0);
    expect(clinicalSmileInput.safeParse({ ...p, priceKzt: -1 }).success).toBe(
      false
    );
    expect(
      clinicalSmileInput.safeParse({ ...p, kind: "routine", priceKzt: 100 })
        .success
    ).toBe(false);
    expect(smileToday()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
