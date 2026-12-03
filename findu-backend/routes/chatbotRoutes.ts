import express from 'express';
import type { NextFunction, Request, Response } from 'express';

import * as chatbotController from '../controllers/chatbotController';
import { autenticar } from '../middleware/authMiddleware';
import { parsearJsonRuta } from '../middleware/jsonRuta';
import { limitadorChatbot } from '../config/rateLimit';

const router = express.Router();

function manejarJsonInvalido(
  error: unknown,
  _req: Request,
  res: Response,
  next: NextFunction,
) {
  const fallo = error as { status?: unknown; type?: unknown };
  if (
    error instanceof SyntaxError &&
    fallo.status === 400 &&
    fallo.type === 'entity.parse.failed'
  ) {
    return res.status(400).json({
      message: 'El mensaje o historial no es válido',
      code: 'CHATBOT_MENSAJE_INVALIDO',
      posibles_coincidencias: [],
    });
  }
  return next(error);
}

router.post(
  '/mensaje',
  autenticar,
  limitadorChatbot(),
  parsearJsonRuta,
  manejarJsonInvalido,
  chatbotController.enviarMensaje,
);

export = router;
