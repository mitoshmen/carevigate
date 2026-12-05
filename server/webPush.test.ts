import { describe, expect, it } from "vitest";
import { allowedPushEndpoint, validSubscription } from "./webPush";

const keys = { p256dh: "B" + "A".repeat(86), auth: "c".repeat(22) };
describe("Web Push subscriptions", () => {
  it("accepts the push services of real browsers", () => {
    for (const url of [
      "https://fcm.googleapis.com/fcm/send/abc:def",
      "https://updates.push.services.mozilla.com/wpush/v2/xyz",
      "https://web.push.apple.com/QH1x",
      "https://wns2-db5p.notify.windows.com/w/?token=1",
    ])
      expect(allowedPushEndpoint(url)).toBe(true);
  });
  it("refuses addresses that would aim the server elsewhere", () => {
    for (const url of [
      "http://fcm.googleapis.com/fcm/send/abc",
      "https://127.0.0.1/push",
      "https://fcm.googleapis.com.evil.example/x",
      "https://evilpush.apple.com.example/x",
      "https://user:pw@fcm.googleapis.com/x",
      "https://fcm.googleapis.com:8443/x",
      "https://metadata.google.internal/computeMetadata",
      "not a url",
    ])
      expect(allowedPushEndpoint(url)).toBe(false);
  });
  it("checks the shape of the browser's keys", () => {
    const endpoint = "https://fcm.googleapis.com/fcm/send/abc";
    expect(validSubscription({ endpoint, keys })).toBe(true);
    expect(validSubscription({ endpoint, keys: { ...keys, auth: "x" } })).toBe(false);
    expect(validSubscription({ endpoint, keys: { ...keys, p256dh: "<script>".repeat(12) } })).toBe(false);
    expect(validSubscription({ endpoint: "https://10.0.0.1/x", keys })).toBe(false);
    expect(validSubscription(null)).toBe(false);
  });
});
import { lateWindowOpen, slotOf } from "./runningLate";
describe("Running late", () => {
  const a = { status: "confirmed", confirmedDate: "2026-12-20", confirmedTime: "10:30" };
  const at = +new Date("2026-12-20T10:30:00+05:00");
  it("opens three hours before the visit and closes 30 minutes after", () => {
    expect(lateWindowOpen(a, at - 3 * 3600000 - 1)).toBe(false);
    expect(lateWindowOpen(a, at - 3 * 3600000)).toBe(true);
    expect(lateWindowOpen(a, at + 30 * 60000)).toBe(true);
    expect(lateWindowOpen(a, at + 30 * 60000 + 1)).toBe(false);
  });
  it("needs a confirmed visit with a time", () => {
    expect(lateWindowOpen({ ...a, status: "requested" }, at)).toBe(false);
    expect(lateWindowOpen({ ...a, confirmedTime: null }, at)).toBe(false);
  });
  it("ties the note to the exact slot", () => expect(slotOf(a)).toBe("2026-12-20T10:30"));
});
