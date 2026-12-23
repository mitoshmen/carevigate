import { describe, it, expect } from "vitest";
import {
  toothNumbers,
  personalSmileInput,
  clinicalSmileInput,
  planStages,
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
describe("treatment plan stages", () => {
  const stage = { tooth: null, label: "Курс", body: "", kind: "step" as const, priceKzt: 5000, state: "in_progress" as const };
  const ok = (o: object) => clinicalSmileInput.safeParse({ ...stage, ...o }).success;
  it("takes a real date or none, also from a page without the field", () => {
    expect(ok({})).toBe(true);
    expect(ok({ dueDate: null })).toBe(true);
    expect(ok({ dueDate: "2027-01-31" })).toBe(true);
    expect(ok({ dueDate: "2027-02-31" })).toBe(false);
    expect(ok({ dueDate: "31.01.2027" })).toBe(false);
  });
  it("keeps a course within limits and only for stages with a date", () => {
    const repeat = { count: 6, everyDays: 21 };
    expect(ok({ dueDate: "2027-01-10", repeat })).toBe(true);
    expect(ok({ repeat })).toBe(false);
    for (const bad of [{ count: 1, everyDays: 21 }, { count: 13, everyDays: 21 }, { count: 6, everyDays: 0 }])
      expect(ok({ dueDate: "2027-01-10", repeat: bad })).toBe(false);
    expect(ok({ kind: "routine", priceKzt: null, dueDate: "2027-01-10" })).toBe(false);
  });
  it("works out the dates of a course across a month and a leap day", () => {
    const rows = planStages({ ...stage, dueDate: "2028-02-15", repeat: { count: 3, everyDays: 14 } });
    expect(rows.map(r => [r.label, r.dueDate, r.state])).toEqual([
      ["Курс 1/3", "2028-02-15", "in_progress"],
      ["Курс 2/3", "2028-02-29", "planned"],
      ["Курс 3/3", "2028-03-14", "planned"],
    ]);
    expect(planStages(stage)).toEqual([{ ...stage, dueDate: null }]);
  });
});
