import { describe, it, expect, vi, afterEach } from "vitest";
vi.mock("./aiSettings", () => ({ readAIKey: vi.fn() }));
vi.mock("./db", () => ({ getDb: vi.fn(async () => null) }));
import { readAIKey } from "./aiSettings";
import { triagePayload, readTriage, clinicMatches, careTriage } from "./careTriage";

afterEach(() => {
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});
const reply = (o: unknown) => ({ ok: true, json: async () => ({ candidates: [{ content: { parts: [{ text: JSON.stringify(o) }] } }] }) });
const fakeRes = () => ({ destroyed: false, set: vi.fn().mockReturnThis(), status: vi.fn().mockReturnThis(), json: vi.fn() }) as any;

describe("Which doctor to see", () => {
  it("needs consent and a short description", () => {
    expect(() => triagePayload({ symptoms: "болит зуб" }, "ru")).toThrow("consent");
    expect(() => triagePayload({ symptoms: "a", ai_consent: true }, "ru")).toThrow();
    expect(() => triagePayload({ symptoms: "x".repeat(1001), ai_consent: true }, "ru")).toThrow();
    const p = triagePayload({ symptoms: "болит зуб", ai_consent: true, child: true }, "kk");
    expect(p.contents[0].parts[0].text).toContain("ребёнок");
    expect(p.generationConfig.responseSchema.properties.specialty.enum).toContain("dentist");
    expect(p.system_instruction.parts[0].text).toContain("қазақша");
  });
  it("accepts only a known specialty and urgency", () => {
    expect(readTriage('{"specialty":"dentist","urgency":"today","reason":"Зуб"}')).toEqual({ specialty: "dentist", urgency: "today", reason: "Зуб" });
    expect(readTriage('```json\n{"specialty":"ent","urgency":"soon","reason":"x"}\n```')?.specialty).toBe("ent");
    expect(readTriage('{"specialty":"surgeon<script>","urgency":"today","reason":"x"}')).toBeNull();
    expect(readTriage('{"specialty":"dentist","urgency":"now","reason":"x"}')).toBeNull();
    expect(readTriage("not json")).toBeNull();
  });
  it("matches clinics by their services and doctors", () => {
    expect(clinicMatches("dentist", "Smile · Лечение кариеса · Иванова А.")).toBe(true);
    expect(clinicMatches("pediatric_dentist", "Smile · Лечение кариеса")).toBe(false);
    expect(clinicMatches("pediatric_dentist", "Smile · Детская стоматология")).toBe(true);
    expect(clinicMatches("ent", "Клиника · Приём ЛОР-врача")).toBe(true);
    expect(clinicMatches("ent", "Колоризация · treatment")).toBe(false);
    expect(clinicMatches("therapist", "Стоматология")).toBe(false);
    expect(clinicMatches("allergist", "Приём аллерголога-иммунолога")).toBe(true);
    expect(clinicMatches("pulmonologist", "Пульмонолог")).toBe(true);
    expect(clinicMatches("pulmonologist", "Аллерголог")).toBe(false);
  });
  it("calls the fixed provider and returns a checked answer", async () => {
    vi.mocked(readAIKey).mockResolvedValue("server-key");
    const fetcher = vi.fn().mockResolvedValue(reply({ specialty: "dentist", urgency: "soon", reason: "Боль в зубе — к стоматологу." }));
    vi.stubGlobal("fetch", fetcher);
    const res = fakeRes();
    await careTriage({ body: { symptoms: "ноет зуб третий день", ai_consent: true }, query: { lang: "ru" } } as any, res);
    expect(fetcher.mock.calls[0][0]).toMatch(/^https:\/\/generativelanguage\.googleapis\.com\//);
    expect(res.json).toHaveBeenCalledWith({ specialty: "dentist", urgency: "soon", reason: "Боль в зубе — к стоматологу.", clinics: [], source: "gemini" });
  });
  it("asks again without the schema if the model refuses it", async () => {
    vi.mocked(readAIKey).mockResolvedValue("server-key");
    const fetcher = vi.fn().mockResolvedValueOnce({ ok: false, status: 400 }).mockResolvedValueOnce(reply({ specialty: "ent", urgency: "soon", reason: "Ухо" }));
    vi.stubGlobal("fetch", fetcher);
    const res = fakeRes();
    await careTriage({ body: { symptoms: "болит ухо", ai_consent: true }, query: {} } as any, res);
    expect(JSON.parse(fetcher.mock.calls[1][1].body).generationConfig.responseSchema).toBeUndefined();
    expect(res.json.mock.calls[0][0].specialty).toBe("ent");
  });
  it("refuses an answer outside the list", async () => {
    vi.mocked(readAIKey).mockResolvedValue("server-key");
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(reply({ specialty: "wizard", urgency: "soon", reason: "x" })));
    const res = fakeRes();
    await careTriage({ body: { symptoms: "болит голова", ai_consent: true }, query: {} } as any, res);
    expect(res.status).toHaveBeenCalledWith(502);
  });
});
