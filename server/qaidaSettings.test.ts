import { afterEach, describe, expect, it, vi } from "vitest";
import { QaidaKeyError, checkQaidaApiKey, qaidaApiKey, qaidaBrowserKey } from "./qaidaSettings";

const KEY = "a".repeat(48);
afterEach(() => {
  vi.unstubAllGlobals();
  delete process.env.QAIDA_API_KEY;
  delete process.env.QAIDA_BROWSER_KEY;
});

describe("Qaida keys from the owner panel", () => {
  it("rejects a server key of the wrong shape without calling Qaida", async () => {
    const fetch = vi.fn();
    vi.stubGlobal("fetch", fetch);
    await expect(checkQaidaApiKey("not-a-key")).rejects.toThrow(QaidaKeyError);
    expect(fetch).not.toHaveBeenCalled();
  });

  it("refuses a server key Qaida answers 401 to", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("{}", { status: 401 })));
    await expect(checkQaidaApiKey(KEY)).rejects.toThrow("api_rejected");
  });

  it("accepts a server key Qaida answers to", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response('{"results":[]}', { status: 200 })));
    await expect(checkQaidaApiKey(KEY)).resolves.toBeUndefined();
  });

  it("uses the environment keys until keys are saved", () => {
    process.env.QAIDA_API_KEY = KEY;
    process.env.QAIDA_BROWSER_KEY = "browser-key-1234567890";
    expect(qaidaApiKey()).toBe(KEY);
    expect(qaidaBrowserKey()).toBe("browser-key-1234567890");
  });
});
