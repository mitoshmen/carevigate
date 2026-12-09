import type { Express } from "express";
import QRCode from "qrcode";

/**
 * Reminder emails: a short branded letter with one button and a QR code of the
 * same link, so a letter read on a computer opens on the phone with one scan.
 * The QR picture is served by the site itself (/qr.png) and only ever encodes
 * a page of this site.
 */
type Lang = "ru" | "kk" | "en";
const SUBJECT: Record<string, Record<Lang, string>> = {
  hour: { ru: "Через час — ваш приём", kk: "Бір сағаттан кейін — қабылдауыңыз", en: "Your visit is in an hour" },
  day: { ru: "Завтра — ваш приём", kk: "Ертең — қабылдауыңыз", en: "Your visit is tomorrow" },
  appointment: { ru: "Запись обновлена", kk: "Жазылу жаңартылды", en: "Your booking was updated" },
  plan: { ru: "План от врача", kk: "Дәрігерден жоспар", en: "A plan from your doctor" },
  reply: { ru: "Новое сообщение от клиники", kk: "Клиникадан жаңа хабарлама", en: "New message from the clinic" },
  queue: { ru: "Вас пригласили на приём", kk: "Сізді қабылдауға шақырды", en: "You are being called in" },
  recall: { ru: "Пора на профилактический осмотр", kk: "Профилактикалық тексеруге уақыт келді", en: "Time for a check-up" },
  medication: { ru: "Пора принять лекарство", kk: "Дәрі қабылдау уақыты", en: "Time for your medicine" },
  document: { ru: "Скоро плановая прививка", kk: "Жоспарлы екпе жақын", en: "A vaccination is coming up" },
  review: { ru: "Как прошёл визит?", kk: "Қабылдау қалай өтті?", en: "How was your visit?" },
  waitlist: { ru: "Освободилось время для записи", kk: "Жазылуға уақыт босады", en: "A time opened up for you" },
  reschedule: { ru: "Клиника не смогла перенести запись", kk: "Клиника жазылуды ауыстыра алмады", en: "The clinic could not move your visit" },
  test: { ru: "Проверка уведомлений", kk: "Хабарландыру тексерісі", en: "Notification test" },
};
const COPY: Record<Lang, { open: string; scan: string; manage: string; footer: string }> = {
  ru: { open: "Открыть в Carevigate", scan: "Отсканируйте камерой телефона, чтобы открыть на телефоне", manage: "Настроить уведомления", footer: "Вы получили это письмо, потому что включили уведомления о записи в Carevigate." },
  kk: { open: "Carevigate-те ашу", scan: "Телефонда ашу үшін камерамен сканерлеңіз", manage: "Хабарландыруды баптау", footer: "Сіз Carevigate-те жазылу туралы хабарландыруды қосқандықтан осы хатты алдыңыз." },
  en: { open: "Open in Carevigate", scan: "Scan with your phone camera to open it on your phone", manage: "Notification settings", footer: "You received this email because you turned on booking notifications in Carevigate." },
};
export const emailSubject = (kind: string, lang: Lang) => "Carevigate · " + (SUBJECT[kind]?.[lang] || SUBJECT.appointment[lang]);

const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
/** A path of this site that may go into a QR code: no other host, no odd characters. */
export const qrSafePath = (p: string) => /^\/(?!\/)[\x21-\x7e]{0,299}$/.test(p) && !p.includes("\\");
export const qrImageUrl = (origin: string, link: URL) =>
  new URL("/qr.png?u=" + encodeURIComponent(link.pathname + link.search + link.hash), origin).href;

export function emailHtml(o: { notice: string; link: URL; manage: URL; origin: string; lang: Lang; kind: string }) {
  const c = COPY[o.lang],
    title = SUBJECT[o.kind]?.[o.lang] || SUBJECT.appointment[o.lang];
  const body = esc(o.notice).replace(/\n/g, "<br>");
  return `<!doctype html><html lang="${o.lang}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(title)}</title></head>
<body style="margin:0;padding:0;background:#eef3fb;font-family:-apple-system,Segoe UI,Roboto,Arial,sans-serif;color:#13233d">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef3fb;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:18px;overflow:hidden">
<tr><td style="background:#1d4ed8;padding:18px 24px;color:#ffffff;font-size:20px;font-weight:700">Carevigate</td></tr>
<tr><td style="padding:24px 24px 8px"><h1 style="margin:0 0 12px;font-size:21px;line-height:1.3">${esc(title)}</h1>
<p style="margin:0;font-size:15px;line-height:1.6">${body}</p></td></tr>
<tr><td style="padding:18px 24px"><a href="${esc(o.link.href)}" style="display:inline-block;background:#1d4ed8;color:#ffffff;text-decoration:none;font-weight:700;font-size:15px;padding:13px 22px;border-radius:12px">${esc(c.open)}</a></td></tr>
<tr><td align="center" style="padding:6px 24px 18px"><img src="${esc(qrImageUrl(o.origin, o.link))}" width="168" height="168" alt="QR" style="display:block;width:168px;height:168px;border:0">
<p style="margin:8px 0 0;font-size:12px;color:#5b6b82">${esc(c.scan)}</p></td></tr>
<tr><td style="padding:14px 24px 22px;border-top:1px solid #e3eaf4;font-size:12px;line-height:1.5;color:#5b6b82">${esc(c.footer)}<br><a href="${esc(o.manage.href)}" style="color:#1d4ed8">${esc(c.manage)}</a></td></tr>
</table></td></tr></table></body></html>`;
}

const cache = new Map<string, Buffer>();
export function registerQrRoutes(app: Express) {
  app.get("/qr.png", async (req, res) => {
    const origin = process.env.APP_PUBLIC_ORIGIN || "";
    const path = typeof req.query.u === "string" ? req.query.u : "";
    if (!/^https?:\/\//.test(origin) || !qrSafePath(path)) {
      res.status(400).type("text/plain").send("bad");
      return;
    }
    let png = cache.get(path);
    if (!png) {
      png = await QRCode.toBuffer(new URL(path, origin).href, { type: "png", width: 336, margin: 1, errorCorrectionLevel: "M", color: { dark: "#13233dff", light: "#ffffffff" } });
      cache.set(path, png);
      if (cache.size > 500) cache.delete(cache.keys().next().value!);
    }
    res.set("Cache-Control", "public, max-age=2592000, immutable").type("png").send(png);
  });
}
