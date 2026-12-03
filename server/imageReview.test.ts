import { beforeEach, afterEach, describe, it, expect, vi } from "vitest";
import express from "express";
import { createServer, type Server } from "node:http";
import {
  createImageReviewer,
  createImageAdmission,
  imageReviewInput,
  photoPayload,
} from "./imageReview";
let server: Server, origin: string, local: any, key: any, upstream: any;
const encoded = Buffer.alloc(128, 1).toString("base64");
const body = (extra = {}) => ({
  kind: "photo",
  imageBase64: encoded,
  consent: true,
  cloudConsent: true,
  ...extra,
});
const valid = {
  isDentalImage: true,
  quality: "limited",
  observations: ["Видна поверхность зубов."],
  limitations: ["Внутренние структуры на фото не видны."],
  questions: ["Что стоит проверить при осмотре?"],
};
const provider = (value: any = valid) =>
  new Response(
    JSON.stringify({
      candidates: [{ content: { parts: [{ text: JSON.stringify(value) }] } }],
    }),
    { status: 200 }
  );
beforeEach(async () => {
  local = vi.fn().mockResolvedValue({
    status: 200,
    data: {
      imageBase64: encoded,
      mimeType: "image/jpeg",
      width: 320,
      height: 240,
    },
  });
  key = vi.fn().mockResolvedValue("server-test-key");
  upstream = vi.fn().mockResolvedValue(provider());
  const app = express();
  app.use(express.json({ limit: "5mb" }));
  app.post("/review", createImageReviewer({ local, key, fetch: upstream }));
  server = createServer(app);
  await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
  origin = "http://127.0.0.1:" + (server.address() as any).port;
});
afterEach(async () => {
  await new Promise<void>(r => server.close(() => r()));
  vi.unstubAllEnvs();
});
const send = (b = body()) =>
  fetch(origin + "/review", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(b),
  });
describe("Image review privacy and method boundaries", () => {
  it("requires separate cloud consent and rejects client keys", async () => {
    for (const b of [
      body({ consent: false }),
      body({ cloudConsent: false }),
      body({ api_key: "client-key" }),
      body({ kind: "other" }),
    ])
      expect((await send(b)).status).toBe(400);
    expect(local).not.toHaveBeenCalled();
    expect(upstream).not.toHaveBeenCalled();
  });
  it("defaults to visual description for photo and panorama", async () => {
    expect(imageReviewInput.parse(body()).engine).toBe("visual");
    const r = await send(body({ kind: "panoramic" }));
    expect(r.status).toBe(200);
    expect(local.mock.calls[0][0]).toBe("/review/prepare-photo");
    const d = await r.json();
    expect(d.kind).toBe("panoramic");
    expect(d.engine).toBe("visual");
    expect(d).not.toHaveProperty("imageBase64");
    expect(JSON.stringify(d)).not.toContain("server-test-key");
  });
  it("uses only the server key and a fixed Google host, after image re-encoding", async () => {
    expect((await send()).status).toBe(200);
    expect(upstream.mock.calls[0][0]).toMatch(
      /^https:\/\/generativelanguage.googleapis.com\/v1beta\/models\//
    );
    expect(upstream.mock.calls[0][1].headers["x-goog-api-key"]).toBe(
      "server-test-key"
    );
    const p = JSON.parse(upstream.mock.calls[0][1].body);
    expect(p.contents[0].parts[1].inlineData.mimeType).toBe("image/jpeg");
    expect(
      photoPayload(encoded, "ru").system_instruction.parts[0].text
    ).toContain("not a diagnostic system");
  });
  it("keeps YOLO off without an explicit research setting", async () => {
    vi.stubEnv("XRAY_RESEARCH_ENABLED", "");
    expect(
      (
        await send(
          body({
            kind: "panoramic",
            engine: "research_yolo",
            cloudConsent: false,
          })
        )
      ).status
    ).toBe(403);
    expect(local).not.toHaveBeenCalled();
  });
  it("does not send research YOLO images to Google and disables that mode for payments", async () => {
    vi.stubEnv("XRAY_RESEARCH_ENABLED", "true");
    vi.stubEnv("PAYMENTS_ENABLED", "false");
    vi.stubEnv("PATIENT_XRAY_YOLO_ENABLED", "true");
    local.mockResolvedValue({
      status: 200,
      data: { detections: [], width: 320, height: 240 },
    });
    expect(
      (
        await send(
          body({
            kind: "panoramic",
            engine: "research_yolo",
            cloudConsent: false,
          })
        )
      ).status
    ).toBe(200);
    expect(upstream).not.toHaveBeenCalled();
    expect(key).not.toHaveBeenCalled();
    vi.stubEnv("PAYMENTS_ENABLED", "true");
    expect(
      (
        await send(
          body({
            kind: "panoramic",
            engine: "research_yolo",
            cloudConsent: false,
          })
        )
      ).status
    ).toBe(403);
  });
  it("clears observations if the provider says image is unsuitable", async () => {
    upstream.mockResolvedValue(
      provider({
        ...valid,
        isDentalImage: false,
        observations: ["must not appear"],
      })
    );
    const d = await (await send()).json();
    expect(d.observations).toEqual([]);
  });
  it("never forwards provider error bodies or credentials", async () => {
    upstream.mockResolvedValue(
      new Response("server-test-key PRIVATE PROVIDER DETAIL", { status: 429 })
    );
    const r = await send();
    expect(r.status).toBe(503);
    expect(await r.text()).not.toMatch(/server-test-key|PRIVATE/);
  });
  it("rejects invalid prepared files before sending to Google", async () => {
    local.mockResolvedValue({
      status: 200,
      data: {
        mimeType: "image/svg+xml",
        imageBase64: encoded,
        width: 320,
        height: 240,
      },
    });
    expect((await send()).status).toBe(503);
    expect(upstream).not.toHaveBeenCalled();
  });
  it("limits simultaneous work rather than queueing unbounded images", async () => {
    let release: any;
    local.mockImplementation(() => new Promise(r => (release = r)));
    const first = send();
    while (!release) await new Promise(r => setTimeout(r, 5));
    const second = await send();
    expect(second.status).toBe(429);
    release({
      status: 200,
      data: {
        imageBase64: encoded,
        mimeType: "image/jpeg",
        width: 320,
        height: 240,
      },
    });
    expect((await first).status).toBe(200);
  });
});

describe("Image admission before large-body parsing", () => {
  it("rejects a concurrent upload early and releases capacity on close", () => {
    const gate = createImageAdmission();
    const callbacks: Record<string, () => void> = {};
    const first: any = {
      on: vi.fn((event: string, fn: () => void) => {
        callbacks[event] = fn;
      }),
      off: vi.fn(),
    };
    const next = vi.fn();
    gate({} as any, first, next);
    expect(next).toHaveBeenCalledTimes(1);
    const second: any = {
      set: vi.fn().mockReturnThis(),
      status: vi.fn().mockReturnThis(),
      json: vi.fn(),
    };
    const rejected = vi.fn();
    gate({} as any, second, rejected);
    expect(second.status).toHaveBeenCalledWith(429);
    expect(rejected).not.toHaveBeenCalled();
    callbacks.close();
    gate({} as any, first, next);
    expect(next).toHaveBeenCalledTimes(2);
  });
});

describe("Own tooth-region segmentation", () => {
  it("accepts local panoramic processing without cloud consent", () => {
    expect(
      imageReviewInput.safeParse(
        body({ kind: "panoramic", engine: "tooth_mask", cloudConsent: false })
      ).success
    ).toBe(true);
    expect(
      imageReviewInput.safeParse(
        body({ kind: "photo", engine: "tooth_mask", cloudConsent: false })
      ).success
    ).toBe(false);
  });
  it("returns a mask without reading the Google key or calling a cloud provider", async () => {
    await new Promise<void>(r => server.close(() => r()));
    local.mockResolvedValue({
      status: 200,
      data: {
        maskBase64: encoded,
        maskAvailable: true,
        maskWidth: 512,
        maskHeight: 256,
        width: 640,
        height: 360,
      },
    });
    const app = express();
    app.use(express.json());
    app.post(
      "/review",
      createImageReviewer({
        local,
        key,
        fetch: upstream,
        toothReady: () => true,
      })
    );
    server = createServer(app);
    await new Promise<void>(r => server.listen(0, "127.0.0.1", r));
    origin = "http://127.0.0.1:" + (server.address() as any).port;
    const r = await send(
      body({ kind: "panoramic", engine: "tooth_mask", cloudConsent: false })
    );
    expect(r.status).toBe(200);
    const d = await r.json();
    expect(d.engine).toBe("tooth_mask");
    expect(d.maskAvailable).toBe(true);
    expect(local.mock.calls[0][0]).toBe("/review/teeth");
    expect(key).not.toHaveBeenCalled();
    expect(upstream).not.toHaveBeenCalled();
  });
  it("blocks the local method when the operator disabled the model", async () => {
    vi.stubEnv("TOOTH_MASK_ENABLED", "false");
    expect(
      (
        await send(
          body({ kind: "panoramic", engine: "tooth_mask", cloudConsent: false })
        )
      ).status
    ).toBe(403);
    expect(local).not.toHaveBeenCalled();
  });
});
