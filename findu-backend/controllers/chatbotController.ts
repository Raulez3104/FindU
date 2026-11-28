import type { NextFunction, Request, Response } from 'express';

import {
  procesarMensajeChatbot,
} from '../services/chatbotService';

async function enviarMensaje(req: Request, res: Response, next: NextFunction) {
  try {
    const resultado = await procesarMensajeChatbot(req.body);
    return res.status(200).json(resultado);
  } catch (error) {
    const fallo = error as { status?: unknown; code?: unknown; message?: unknown };
    if (
      typeof fallo.status === 'number' &&
      typeof fallo.code === 'string' &&
      typeof fallo.message === 'string'
    ) {
      return res.status(fallo.status).json({
        message: fallo.message,
        code: fallo.code,
        posibles_coincidencias: [],
      });
    }
    return next(error);
  }
}

export { enviarMensaje };
