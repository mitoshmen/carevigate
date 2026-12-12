import type { NextFunction, Request, Response } from 'express';

/** Patient X-ray analysis stays off until the Ministry of Health of Kazakhstan answers; the owner panel keeps the research detector. */
export const XRAY_PAUSED_MESSAGE = 'Разбор рентгена временно отключён: ждём ответа Минздрава РК. Фото зубов можно отправить как обычно.';

export function xrayPausedResponse(_req: Request, res: Response) {
  res.set('Cache-Control', 'no-store').status(403).json({ error: XRAY_PAUSED_MESSAGE, xrayPaused: true });
}

export function blockPanoramic(req: Request, res: Response, next: NextFunction) {
  if (req.body && typeof req.body === 'object' && (req.body as { kind?: unknown }).kind === 'panoramic') {
    xrayPausedResponse(req, res);
    return;
  }
  next();
}
