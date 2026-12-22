import { describe, expect, it } from "vitest";
import { loginCodeHash, normalizeEmail, normalizePhone, parseRegistration } from "./emailAuth";
import { loginCodeEmail } from "./notifications";

const form = { firstName: " Айгерим ", lastName: "Сапарова", phone: "+7 (707) 123-45-67", city: "Алматы", role: "patient", language: "kk" };

describe("email sign-up", () => {
  it("treats an address the same whatever its letter case", () => {
    expect(normalizeEmail("  New.User@Mail.RU ")).toBe("new.user@mail.ru");
    for (const bad of ["", "a@b", "a..b@mail.kz", "a b@mail.kz", 5]) expect(normalizeEmail(bad)).toBeNull();
  });
  it("reads a Kazakhstan number typed in any usual way", () => {
    for (const v of ["+7 (707) 123-45-67", "87071234567", "77071234567", "7071234567"]) expect(normalizePhone(v)).toBe("+77071234567");
    expect(normalizePhone("+49 151 23456789")).toBe("+4915123456789");
    expect(normalizePhone("")).toBeNull();
    expect(normalizePhone("+7 (")).toBeNull();
    for (const bad of ["+7 (707) 12", "123", "call me", "+7707123456789"]) expect(normalizePhone(bad)).toBeUndefined();
  });
  it("takes the form fields, with phone and city optional", () => {
    expect(parseRegistration(form)).toEqual({ firstName: "Айгерим", lastName: "Сапарова", phone: "+77071234567", city: "Алматы", role: "patient", language: "kk" });
    expect(parseRegistration({ ...form, phone: "", city: "" })).toMatchObject({ phone: null, city: null });
  });
  it("refuses missing names, a broken phone, markup and unknown roles", () => {
    for (const change of [{ firstName: "" }, { lastName: "123" }, { phone: "12" }, { city: "<b>" }, { role: "admin" }, { language: "de" }])
      expect(parseRegistration({ ...form, ...change })).toBeNull();
  });
  it("ties a code to one address", () => {
    expect(loginCodeHash("a@mail.kz", "123456")).not.toBe(loginCodeHash("b@mail.kz", "123456"));
    expect(loginCodeHash("a@mail.kz", "123456")).not.toContain("123456");
  });
  it("writes the letter in the reader's language", () => {
    expect(loginCodeEmail("123456", "ru").subject).toContain("Код для входа");
    expect(loginCodeEmail("123456", "kk").text).toContain("123456");
    expect(loginCodeEmail("123456", "en").html).toContain("Sign-in code");
  });
});
