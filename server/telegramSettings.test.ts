import { afterEach, describe, expect, it, vi } from "vitest";
import { TelegramTokenError, checkTelegramToken, currentTelegramToken } from "./telegramSettings";

const TOKEN = "123456789:" + "A".repeat(35);
afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.TELEGRAM_NOTIFICATION_BOT_TOKEN;
});

describe("Telegram reminder bot token", () => {
  it("rejects text that is not a bot token without calling Telegram", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    await expect(checkTelegramToken("hello")).rejects.toThrow(TelegramTokenError);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("accepts a token Telegram recognises and returns the bot name", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: true, result: { is_bot: true, username: "carevigate_bot" } }))));
    await expect(checkTelegramToken(TOKEN)).resolves.toBe("carevigate_bot");
  });

  it("refuses a token Telegram rejects", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ ok: false, error_code: 401 }), { status: 401 })));
    await expect(checkTelegramToken(TOKEN)).rejects.toThrow("rejected");
  });

  it("falls back to the environment token until one is saved", () => {
    process.env.TELEGRAM_NOTIFICATION_BOT_TOKEN = TOKEN;
    expect(currentTelegramToken()).toBe(TOKEN);
  });
});
