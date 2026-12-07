import { describe, it, expect } from "vitest";
import { freeTimes, priceLabel, almatyNotBefore, scheduleInput, type ClinicSchedule } from "./clinicScheduling";
import { priceText } from "./clinicPrices";
import { chatPayload } from "./patientChat";

const doctor = "11111111-1111-4111-8111-111111111111";
const service = "22222222-2222-4222-8222-222222222222";
const config: ClinicSchedule = {
  providers: [{ id: doctor, name: "Д-р Ахметова", active: true, days: [1, 2, 3, 4, 5], start: "09:00", end: "12:00", breakStart: "10:00", breakEnd: "10:30" }],
  services: [{ id: service, name: "Лечение кариеса", active: true, durationMinutes: 30, price: 15000, priceTo: 25000 }],
};
const monday = "2026-12-14";

describe("free times of a clinic's doctor", () => {
  it("offers times inside the shift, skipping the break and taken visits", () => {
    const busy = [{ start: 11 * 60, end: 11 * 60 + 30 }];
    expect(freeTimes(config, doctor, monday, 30, busy)).toEqual(["09:00", "09:30", "10:30", "11:30"]);
  });
  it("does not let a long visit run into the break or past the shift", () => {
    expect(freeTimes(config, doctor, monday, 60, [])).toEqual(["09:00", "10:30", "11:00"]);
  });
  it("offers nothing on a day off, for an unknown doctor, or before the cutoff", () => {
    expect(freeTimes(config, doctor, "2026-12-13", 30, [])).toEqual([]);
    expect(freeTimes(config, "33333333-3333-4333-8333-333333333333", monday, 30, [])).toEqual([]);
    expect(freeTimes(config, doctor, monday, 30, [], 11 * 60)).toEqual(["11:30"]);
  });
  it("hides times less than 30 minutes ahead only on today's date in Almaty", () => {
    const now = new Date("2026-12-14T04:00:00Z"); // 09:00 in Almaty
    expect(almatyNotBefore("2026-12-14", now)).toBe(9 * 60 + 30);
    expect(almatyNotBefore("2026-12-15", now)).toBe(-1);
  });
});

describe("clinic prices", () => {
  it("formats a single price, a range, and an empty price", () => {
    expect(priceLabel({ price: 15000 })).toBe("15 000 ₸");
    expect(priceLabel({ price: 15000, priceTo: 25000 })).toBe("15 000–25 000 ₸");
    expect(priceLabel({ price: null })).toBeNull();
    expect(priceLabel({})).toBeNull();
  });
  it("accepts older schedules without prices and refuses a range that goes down", () => {
    const { price, priceTo, ...old } = config.services[0];
    expect(scheduleInput.safeParse({ ...config, services: [old] }).success).toBe(true);
    expect(scheduleInput.safeParse({ ...config, services: [{ ...old, price: 20000, priceTo: 10000 }] }).success).toBe(false);
    expect(scheduleInput.safeParse({ ...config, services: [{ ...old, price: -1 }] }).success).toBe(false);
  });
  it("lists every connected clinic, only active services, and says when a price is not set", () => {
    const text = priceText([
      { name: "Dental Plus", address: "Алматы, Абая 10", configuration: { ...config, services: [...config.services, { id: "44444444-4444-4444-8444-444444444444", name: "Консультация", active: true, durationMinutes: 15, price: null }, { id: "55555555-5555-4555-8555-555555555555", name: "Скрыто", active: false, durationMinutes: 15, price: 1 }] } },
      { name: "Без расписания", address: "—", configuration: undefined },
    ]);
    expect(text).toContain("Dental Plus (Алматы, Абая 10)");
    expect(text).toContain("Лечение кариеса: 15 000–25 000 ₸ (30 мин.)");
    expect(text).toContain("Консультация: цену уточняйте в клинике");
    expect(text).not.toContain("Скрыто");
    expect(text).toContain("Без расписания (—): услуги и цены клиника пока не указала");
  });
  it("gives the assistant the clinics' prices and forbids made-up ones", () => {
    const withPrices = chatPayload({ message: "Сколько стоит лечение кариеса?", ai_consent: true }, "ru", "Dental Plus:\n- Лечение кариеса: 15 000 ₸").system_instruction.parts[0].text;
    expect(withPrices).toContain("Лечение кариеса: 15 000 ₸");
    expect(withPrices).toContain("Не придумывай цены");
    const without = chatPayload({ message: "Сколько стоит?", ai_consent: true }, "ru").system_instruction.parts[0].text;
    expect(without).toContain("Не придумывай цены, клиники и адреса");
  });
});
