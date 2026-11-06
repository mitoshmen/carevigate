import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { describe, expect, it, vi } from 'vitest';

type JsonData = Record<string, unknown>;
type Validator = (data: JsonData) => boolean;
type ApiClient = {
  requestJSON: (url: string, options?: RequestInit, validator?: Validator) => Promise<JsonData>;
  validate: Record<'health' | 'detect' | 'chat' | 'report', Validator>;
};
const source = fs.readFileSync(path.resolve(import.meta.dirname, '../client/public/api-client.js'), 'utf8');

function client() {
  const fetch = vi.fn();
  const window: { DentalXApi?: ApiClient; DENTALX_STANDALONE?: boolean } = {};
  const context = vm.createContext({
    window,
    document: { documentElement: { lang: 'ru' } },
    localStorage: { getItem: () => null },
    location: { protocol: 'https:' },
    fetch,
  });
  vm.runInContext(source, context);
  return { api: window.DentalXApi!, fetch, window };
}
function json(data: unknown, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json; charset=utf-8' } });
}
const health = { status: 'ok', model_available: true, model_loaded: false, gemini: false, gemini_model: 'gemini-2.5-flash' };
const emptyDetection = { detections: [], width: 640, height: 480, summary: { total: 0 }, model: 'YOLO / best.pt', disclaimer: 'Предварительный анализ, не диагноз.' };

describe('browser API client response contract', () => {
  it.each([
    { label: 'XML with success status', body: '<?xml version="1.0"?><Error><Code>NoSuchKey</Code></Error>', type: 'application/xml', status: 200 },
    { label: 'HTML error page', body: '<!doctype html><html><body>Not found</body></html>', type: 'text/html', status: 404 },
    { label: 'malformed JSON', body: '<?xml version="1.0"?><Error/>', type: 'application/json', status: 200 },
  ])('shows a controlled failure for $label', async ({ body, type, status }) => {
    const { api, fetch } = client();
    fetch.mockResolvedValue(new Response(body, { status, headers: { 'Content-Type': type } }));
    const request = api.requestJSON('/api/dental/health', {}, api.validate.health);
    await expect(request).rejects.toMatchObject({ code: 'bad_response', status });
    await expect(request).rejects.not.toMatchObject({ message: expect.stringMatching(/Unexpected token|<\?xml|<!doctype/) });
  });

  it('does not label a JSON success with missing health fields as an online API', async () => {
    const { api, fetch } = client();
    fetch.mockResolvedValue(json({ status: 'ok' }));
    await expect(api.requestJSON('/api/dental/health', {}, api.validate.health)).rejects.toMatchObject({ code: 'invalid_data' });
  });

  it.each([
    { ...emptyDetection, detections: null },
    { ...emptyDetection, detections: 'not-an-array' },
    { ...emptyDetection, summary: { total: 1 } },
    { detections: [], summary: { total: 0 } },
    { ...emptyDetection, detections: [{ id: '1', label: 'Caries', conf: 4, x1: 10, y1: 20, x2: 60, y2: 80 }], summary: { total: 1 } },
  ])('rejects incomplete or invalid detection payload %# instead of showing zero findings', async payload => {
    const { api, fetch } = client();
    fetch.mockResolvedValue(json(payload));
    await expect(api.requestJSON('/api/dental/detect', {}, api.validate.detect)).rejects.toMatchObject({ code: 'invalid_data' });
  });

  it('accepts a real empty-model result and valid bounded model detections', async () => {
    const { api, fetch } = client();
    fetch.mockResolvedValueOnce(json(emptyDetection));
    await expect(api.requestJSON('/api/dental/detect', {}, api.validate.detect)).resolves.toMatchObject({ detections: [], summary: { total: 0 } });
    const data = { ...emptyDetection, detections: [{ id: '1', label: 'Caries', conf: 0.84, x1: 10, y1: 20, x2: 60, y2: 80 }], summary: { total: 1 } };
    fetch.mockResolvedValueOnce(json(data));
    await expect(api.requestJSON('/api/dental/detect', {}, api.validate.detect)).resolves.toMatchObject(data);
  });

  it('accepts complete health and Gemini responses', async () => {
    const { api, fetch } = client();
    fetch.mockResolvedValueOnce(json(health));
    await expect(api.requestJSON('/api/dental/health', {}, api.validate.health)).resolves.toMatchObject(health);
    const chat = { reply: 'Обсудите находки со стоматологом.', source: 'gemini', model: 'gemini-2.5-flash', response_id: '35a290d4-fbc4-4cf0-8328-c32b4e767b53' };
    fetch.mockResolvedValueOnce(json(chat));
    await expect(api.requestJSON('/api/dental/chat', {}, api.validate.chat)).resolves.toMatchObject(chat);
  });

  it('preserves the actionable missing-key error returned by the API', async () => {
    const { api, fetch } = client();
    fetch.mockResolvedValue(json({ error: 'Gemini не подключён. Администратору нужно добавить GEMINI_API_KEY в настройки сервера.' }, 503));
    await expect(api.requestJSON('/api/dental/chat', {}, api.validate.chat)).rejects.toMatchObject({ status: 503, message: expect.stringContaining('GEMINI_API_KEY') });
  });

  it('makes no API request for a standalone HTML even when a preview uses HTTPS', async () => {
    const { api, fetch, window } = client();
    window.DENTALX_STANDALONE = true;
    await expect(api.requestJSON('/api/dental/detect', {}, api.validate.detect)).rejects.toMatchObject({ code: 'standalone' });
    await expect(api.requestJSON('/api/dental/chat', {}, api.validate.chat)).rejects.toMatchObject({ code: 'standalone' });
    expect(fetch).not.toHaveBeenCalled();
  });
});
