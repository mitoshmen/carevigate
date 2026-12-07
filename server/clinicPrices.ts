import { eq, inArray } from "drizzle-orm";
import { getDb } from "./db";
import { bookingClinics, clinicSchedules } from "../drizzle/schema";
import { scheduleInput, priceLabel } from "./clinicScheduling";

const TTL_MS = 60000, MAX_CHARS = 6000;
let cache: { at: number; text: string } | null = null;

/** Clinics connected to Carevigate with the prices they entered themselves, as plain lines for the assistant. Empty when no clinic is connected. */
export function priceText(clinics: { name: string; address: string; configuration: unknown }[]) {
  const blocks: string[] = [];
  for (const c of clinics) {
    const parsed = scheduleInput.safeParse(c.configuration);
    if (!parsed.success) { blocks.push(`${c.name} (${c.address}): услуги и цены клиника пока не указала`); continue; }
    const lines = parsed.data.services
      .filter(s => s.active)
      .map(s => `- ${s.name}: ${priceLabel(s) ?? "цену уточняйте в клинике"} (${s.durationMinutes} мин.)`);
    blocks.push(lines.length ? `${c.name} (${c.address}):\n${lines.join("\n")}` : `${c.name} (${c.address}): услуги и цены клиника пока не указала`);
  }
  const text = blocks.join("\n\n");
  return text.length > MAX_CHARS ? text.slice(0, MAX_CHARS) : text;
}

export async function clinicPriceText(now = Date.now()) {
  if (cache && now - cache.at < TTL_MS) return cache.text;
  let text = "";
  try {
    const d = await getDb();
    if (d) {
      const clinics = await d.select({ id: bookingClinics.id, name: bookingClinics.name, address: bookingClinics.address })
        .from(bookingClinics).where(eq(bookingClinics.active, true));
      const rows = clinics.length
        ? await d.select().from(clinicSchedules).where(inArray(clinicSchedules.clinicId, clinics.map(c => c.id)))
        : [];
      text = priceText(clinics.map(c => ({ ...c, configuration: rows.find(r => r.clinicId === c.id)?.configuration })));
    }
  } catch {
    console.warn("[AI] clinic_prices_load_failed");
  }
  cache = { at: now, text };
  return text;
}
