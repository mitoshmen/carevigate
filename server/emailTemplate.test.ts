import { describe, it, expect, vi, afterEach } from "vitest";
import express from "express";
import { emailHtml, emailSubject, qrSafePath, qrImageUrl, registerQrRoutes } from "./emailTemplate";

afterEach(() => vi.unstubAllEnvs());
describe("Reminder emails with a QR code", () => {
  it("names the reminder in the subject, in the patient's language", () => {
    expect(emailSubject("day", "ru")).toBe("Carevigate · Завтра — ваш приём");
    expect(emailSubject("recall", "kk")).toContain("Профилактикалық");
    expect(emailSubject("unknown", "en")).toBe("Carevigate · Your booking was updated");
  });
  it("escapes the notice and links the QR picture to this site only", () => {
    const html = emailHtml({ notice: "<b>Клиника</b>\nзавтра", link: new URL("https://carevigate.com/booking?rebook=1"), manage: new URL("https://carevigate.com/demo/#notifications"), origin: "https://carevigate.com", lang: "ru", kind: "day" });
    expect(html).toContain("&lt;b&gt;Клиника&lt;/b&gt;<br>завтра");
    expect(html).toContain("https://carevigate.com/qr.png?u=%2Fbooking%3Frebook%3D1");
    expect(qrImageUrl("https://carevigate.com", new URL("https://carevigate.com/demo/#clinical"))).toBe("https://carevigate.com/qr.png?u=%2Fdemo%2F%23clinical");
  });
  it("encodes only paths of this site", () => {
    expect(qrSafePath("/demo/#clinical")).toBe(true);
    expect(qrSafePath("//evil.example/x")).toBe(false);
    expect(qrSafePath("https://evil.example")).toBe(false);
    expect(qrSafePath("/a b")).toBe(false);
    expect(qrSafePath("/" + "a".repeat(400))).toBe(false);
  });
  it("serves a PNG for a site path and refuses anything else", async () => {
    vi.stubEnv("APP_PUBLIC_ORIGIN", "https://carevigate.com");
    const app = express();
    registerQrRoutes(app);
    const server = app.listen(0);
    const port = (server.address() as { port: number }).port;
    try {
      const ok = await fetch(`http://127.0.0.1:${port}/qr.png?u=${encodeURIComponent("/booking")}`);
      expect(ok.status).toBe(200);
      expect(ok.headers.get("content-type")).toContain("image/png");
      const bytes = new Uint8Array(await ok.arrayBuffer());
      expect([...bytes.slice(1, 4)].map(c => String.fromCharCode(c)).join("")).toBe("PNG");
      expect((await fetch(`http://127.0.0.1:${port}/qr.png?u=${encodeURIComponent("//evil.example")}`)).status).toBe(400);
    } finally {
      server.close();
    }
  });
});
