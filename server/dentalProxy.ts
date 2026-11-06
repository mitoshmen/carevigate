import type { Request, Response } from 'express';
import { request as httpRequest } from 'node:http';

const DEFAULT_REQUEST_LIMIT = 13 * 1024 * 1024;
const DEFAULT_RESPONSE_LIMIT = 2 * 1024 * 1024;
const UPSTREAM_UNAVAILABLE = 'Сервис анализа не запущен или временно недоступен. Попробуйте позже.';
const UPSTREAM_INVALID = 'Сервис анализа вернул некорректный ответ. Проверьте запуск Python API и маршрут /api/dental.';

type ProxyOptions = {
  /** Server-owned test/runtime settings; never read from an incoming request. */
  port?: number;
  timeoutMs?: number;
  maxRequestBytes?: number;
  maxResponseBytes?: number;
};

function isJsonObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

/** Only fixed loopback inference endpoints are reachable. No caller-controlled host. */
export function createDentalProxy(options: ProxyOptions = {}) {
  const port = options.port ?? 8081;
  const timeoutMs = options.timeoutMs ?? 120_000;
  const maxRequestBytes = options.maxRequestBytes ?? DEFAULT_REQUEST_LIMIT;
  const maxResponseBytes = options.maxResponseBytes ?? DEFAULT_RESPONSE_LIMIT;
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new Error('Invalid local inference port');

  return function dentalProxyHandler(req: Request, res: Response) {
    res.setHeader('Cache-Control', 'no-store');
    const target = req.path;
    if (!((req.method === 'GET' && target === '/health') ||
          (req.method === 'POST' && ['/chat', '/detect', '/report'].includes(target)))) {
      res.status(404).json({ error: 'Неизвестный endpoint.' });
      return;
    }
    const declaredSize = Number(req.headers['content-length']);
    if (Number.isFinite(declaredSize) && declaredSize > maxRequestBytes) {
      res.status(413).json({ error: 'Максимальный размер — 12 МБ.' });
      return;
    }
    const lang = typeof req.query.lang === 'string' && ['ru', 'en', 'kk'].includes(req.query.lang)
      ? req.query.lang : undefined;
    const upstreamPath = target + (lang ? `?lang=${lang}` : '');
    let settled = false;
    let requestSize = 0;
    const sendError = (status: number, message: string) => {
      if (settled || res.destroyed) return;
      settled = true;
      res.status(status).json({ error: message });
    };
    const upstream = httpRequest({
      hostname: '127.0.0.1', port, path: upstreamPath, method: req.method,
      headers: { 'content-type': req.headers['content-type'] || 'application/json' },
    }, response => {
      const mediaType = (response.headers['content-type'] || '').split(';', 1)[0].trim().toLowerCase();
      if (!(mediaType === 'application/json' || /^application\/[a-z0-9!#$&^_.+-]+\+json$/.test(mediaType))) {
        sendError(502, UPSTREAM_INVALID);
        response.destroy();
        upstream.destroy();
        return;
      }
      const chunks: Buffer[] = [];
      let responseSize = 0;
      response.on('data', (chunk: Buffer) => {
        if (settled) return;
        responseSize += chunk.length;
        if (responseSize > maxResponseBytes) {
          sendError(502, UPSTREAM_INVALID);
          response.destroy();
          upstream.destroy();
          return;
        }
        chunks.push(chunk);
      });
      response.on('aborted', () => sendError(502, UPSTREAM_INVALID));
      response.on('error', () => sendError(502, UPSTREAM_INVALID));
      response.on('end', () => {
        if (settled || res.destroyed) return;
        let body: unknown;
        try { body = JSON.parse(Buffer.concat(chunks).toString('utf8')); }
        catch { sendError(502, UPSTREAM_INVALID); return; }
        const status = response.statusCode || 502;
        if (!isJsonObject(body) || status < 200 || (status >= 300 && status < 400)) {
          sendError(502, UPSTREAM_INVALID);
          return;
        }
        settled = true;
        // Buffer and parse first: XML/HTML, truncated bodies and malformed JSON are never forwarded.
        res.status(status).json(body);
      });
    });
    upstream.setTimeout(timeoutMs, () => {
      sendError(504, 'Сервис анализа не ответил вовремя. Попробуйте позже.');
      upstream.destroy();
    });
    upstream.on('error', () => sendError(503, UPSTREAM_UNAVAILABLE));
    req.on('data', (chunk: Buffer) => {
      requestSize += chunk.length;
      if (requestSize > maxRequestBytes) {
        sendError(413, 'Максимальный размер — 12 МБ.');
        req.unpipe(upstream);
        upstream.destroy();
      }
    });
    req.on('aborted', () => { settled = true; upstream.destroy(); });
    req.on('error', () => { settled = true; upstream.destroy(); });
    res.on('close', () => {
      if (!res.writableFinished) { settled = true; upstream.destroy(); }
    });
    req.pipe(upstream);
  };
}

export const dentalProxy = createDentalProxy();
