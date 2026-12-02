import type { NextFunction, Request, Response } from 'express';

function validarCuerpoCreacionReclamo(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  const cuerpo = req.body === undefined ? {} : req.body;
  if (
    cuerpo === null ||
    typeof cuerpo !== 'object' ||
    Array.isArray(cuerpo) ||
    Object.keys(cuerpo).length !== 0
  ) {
    return res.status(400).json({ message: 'Cuerpo de reclamo inválido' });
  }
  return next();
}

function validarQueryReclamoPropio(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  if (Object.keys(req.query).length !== 0) {
    return res.status(400).json({ message: 'Parámetros de reclamo inválidos' });
  }
  return next();
}

function validarCuerpoResolucionReclamo(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  const cuerpo = req.body;
  if (
    cuerpo === null ||
    typeof cuerpo !== 'object' ||
    Array.isArray(cuerpo) ||
    Object.keys(cuerpo).length !== 1 ||
    !['aprobado', 'rechazado'].includes(String(cuerpo.estado))
  ) {
    return res.status(400).json({ message: 'Resolución de reclamo inválida' });
  }
  return next();
}

export {
  validarCuerpoCreacionReclamo,
  validarCuerpoResolucionReclamo,
  validarQueryReclamoPropio,
};
