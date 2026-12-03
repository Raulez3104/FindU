import type { Request, Response, NextFunction } from 'express';

function cabecerasSeguridad(_req: Request, res: Response, next: NextFunction) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  if (_req.secure) {
    res.setHeader('Strict-Transport-Security', 'max-age=31536000');
  }
  return next();
}

export = cabecerasSeguridad;
