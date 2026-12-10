import { describe, expect, it } from "vitest";
import { telegramFetch } from "./notifications";

describe("telegramFetch", () => {
  it("retries a dropped connection and returns the answer", async () => {
    let calls = 0;
    const send = (async () => {
      calls++;
      if (calls < 3) throw Object.assign(new TypeError("fetch failed"), { cause: { code: "ECONNRESET" } });
      return new Response(JSON.stringify({ ok: true, result: 1 }));
    }) as typeof fetch;
    const r = await telegramFetch("https://api.telegram.org/botX/sendMessage", "{}", [1, 1], send);
    expect(calls).toBe(3);
    expect(await r.json()).toEqual({ ok: true, result: 1 });
  });
  it("gives up after the last retry", async () => {
    let calls = 0;
    const send = (async () => { calls++; throw new TypeError("fetch failed"); }) as typeof fetch;
    await expect(telegramFetch("u", "{}", [1, 1], send)).rejects.toThrow("fetch failed");
    expect(calls).toBe(3);
  });
  it("does not retry an answer from Telegram", async () => {
    let calls = 0;
    const send = (async () => { calls++; return new Response(JSON.stringify({ ok: false, error_code: 403 }), { status: 403 }); }) as typeof fetch;
    const r = await telegramFetch("u", "{}", [1, 1], send);
    expect(calls).toBe(1);
    expect(r.status).toBe(403);
  });
});
