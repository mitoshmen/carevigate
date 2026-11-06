import { afterEach, describe, expect, it } from 'vitest';
import express from 'express';
import { createServer, type RequestListener, type Server } from 'node:http';
import { createDentalProxy } from './dentalProxy';

const servers: Server[] = [];
async function listen(handler: RequestListener) {
  const server = createServer(handler); servers.push(server);
  await new Promise<void>(resolve => server.listen(0, '127.0.0.1', resolve));
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('No address');
  return { server, port: address.port, origin: `http://127.0.0.1:${address.port}` };
}
async function setup(handler: RequestListener, options: Parameters<typeof createDentalProxy>[0] = {}) {
  const backend = await listen(handler);
  const app = express(); app.use('/api/dental', createDentalProxy({ port: backend.port, ...options }));
  return { backend, ...(await listen(app)) };
}
afterEach(async () => {
  await Promise.all(servers.splice(0).map(server => new Promise<void>(resolve => {
    server.closeAllConnections(); server.close(() => resolve());
  })));
});

describe('inference JSON boundary', () => {
  it.each([
    ['application/xml', '<?xml version="1.0"?><Error><Secret>do-not-expose</Secret></Error>', 200],
    ['text/html', '<html>do-not-expose</html>', 502],
    ['application/json', '<?xml version="1.0"?><Error>do-not-expose</Error>', 200],
  ])('replaces non-JSON or malformed upstream responses (%s)', async (contentType, body, status) => {
    const app = await setup((_req, res) => { res.writeHead(status, { 'Content-Type': contentType }); res.end(body); });
    const response = await fetch(app.origin + '/api/dental/health');
    expect(response.status).toBe(502);
    expect(response.headers.get('content-type')).toContain('application/json');
    expect(response.headers.get('cache-control')).toBe('no-store');
    const data = await response.json();
    expect(data.error).toContain('некорректный ответ');
    expect(JSON.stringify(data)).not.toContain('do-not-expose');
  });
  it('forwards a complete valid JSON health response', async () => {
    const payload = { status: 'ok', model_available: true, gemini: false };
    const app = await setup((_req, res) => { res.setHeader('Content-Type', 'application/json; charset=utf-8'); res.end(JSON.stringify(payload)); });
    const response = await fetch(app.origin + '/api/dental/health');
    expect(response.status).toBe(200); expect(await response.json()).toEqual(payload);
  });
  it.each([400, 413, 503])('preserves intended JSON error status %s', async status => {
    const app = await setup((_req, res) => { res.writeHead(status, { 'Content-Type': 'application/json' }); res.end(JSON.stringify({ error: 'Ожидаемое сообщение.' })); });
    const response = await fetch(app.origin + '/api/dental/detect', { method: 'POST' });
    expect(response.status).toBe(status); expect(await response.json()).toEqual({ error: 'Ожидаемое сообщение.' });
  });
  it('forwards allowed language only and excludes caller-controlled paths or hosts', async () => {
    const paths: string[] = [];
    const app = await setup((req, res) => { paths.push(req.url || ''); res.setHeader('Content-Type', 'application/json'); res.end('{}'); });
    await fetch(app.origin + '/api/dental/chat?lang=kk&host=attacker.example', { method: 'POST' });
    await fetch(app.origin + '/api/dental/chat?lang=other', { method: 'POST' });
    const invalid = await fetch(app.origin + '/api/dental/private');
    expect(invalid.status).toBe(404); expect(paths).toEqual(['/chat?lang=kk', '/chat']);
  });
  it('returns JSON when the local upstream is not running', async () => {
    const vacant = await listen((_req, res) => res.end());
    await new Promise<void>(resolve => vacant.server.close(() => resolve()));
    const app = express(); app.use('/api/dental', createDentalProxy({ port: vacant.port }));
    const web = await listen(app);
    const response = await fetch(web.origin + '/api/dental/health');
    expect(response.status).toBe(503); expect((await response.json()).error).toContain('недоступен');
  });
  it('rejects a declared oversized upload before sending it upstream', async () => {
    let called = false;
    const app = await setup((_req, res) => { called = true; res.end(); }, { maxRequestBytes: 4 });
    const response = await fetch(app.origin + '/api/dental/detect', { method: 'POST', body: '12345' });
    expect(response.status).toBe(413); expect(called).toBe(false); expect((await response.json()).error).toContain('12 МБ');
  });
  it('replaces an oversized response without forwarding its body', async () => {
    const app = await setup((_req, res) => { res.setHeader('Content-Type', 'application/json'); res.end(JSON.stringify({ data: 'x'.repeat(100) })); }, { maxResponseBytes: 32 });
    const response = await fetch(app.origin + '/api/dental/health');
    expect(response.status).toBe(502); expect((await response.json()).error).toContain('некорректный');
  });
  it('returns a single JSON timeout response', async () => {
    const app = await setup((_req, _res) => {}, { timeoutMs: 30 });
    const response = await fetch(app.origin + '/api/dental/health');
    expect(response.status).toBe(504); expect((await response.json()).error).toContain('не ответил вовремя');
  });
});
