import { afterEach, describe, expect, it, vi } from "vitest";
import { ResendKeyError, checkResendKey, resendApiKey, resendFrom, DEFAULT_RESEND_FROM } from "./resendSettings";

const KEY = "re_" + "A".repeat(30);
afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.RESEND_API_KEY;
  delete process.env.RESEND_FROM;
});

describe("Resend key for reminder emails", () => {
  it("rejects text that is not a Resend key without calling Resend", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    await expect(checkResendKey("hello")).rejects.toThrow(ResendKeyError);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("accepts a key Resend answers to", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ data: [] }))));
    await expect(checkResendKey(KEY)).resolves.toBeUndefined();
  });

  it("refuses a sending-only key, which cannot cancel scheduled emails", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ name: "restricted_api_key" }), { status: 401 })));
    await expect(checkResendKey(KEY)).rejects.toThrow("restricted");
  });

  it("refuses a key Resend rejects", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response(JSON.stringify({ name: "validation_error" }), { status: 401 })));
    await expect(checkResendKey(KEY)).rejects.toThrow("rejected");
  });

  it("falls back to the environment and a default sender", () => {
    process.env.RESEND_API_KEY = KEY;
    expect(resendApiKey()).toBe(KEY);
    expect(resendFrom()).toBe(DEFAULT_RESEND_FROM);
  });
});
