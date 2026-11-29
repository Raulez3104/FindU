import type { NextFunction, Request, Response } from 'express';

import {
  listarNotificaciones,
  marcarNotificacionLeida,
} from '../services/notificationService';

async function listar(req: Request, res: Response, next: NextFunction) {
  try {
    const resultado = await listarNotificaciones(req.usuario!.id, req.query);
    return res.status(200).json(resultado);
  } catch (error) {
    return next(error);
  }
}

async function marcarLeida(req: Request, res: Response, next: NextFunction) {
  try {
    const resultado = await marcarNotificacionLeida(
      req.usuario!.id,
      req.params.id,
      req.body,
    );
    return res.status(200).json(resultado);
  } catch (error) {
    return next(error);
  }
}

export { listar, marcarLeida };
