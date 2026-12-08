import type { NextFunction, Request, Response } from 'express';

import * as catalogService from '../services/catalogService';

function obtenerCategorias(
  _req: Request,
  res: Response,
  next: NextFunction,
) {
  return catalogService.obtenerCategoriasActivas()
    .then(categorias => res.json(categorias))
    .catch(next);
}

function obtenerUbicaciones(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  return catalogService.obtenerUbicacionesActivas(
    req.query.campus as string | undefined,
  )
    .then(ubicaciones => res.json(ubicaciones))
    .catch(next);
}

function obtenerCampus(
  _req: Request,
  res: Response,
  next: NextFunction,
) {
  return catalogService.obtenerCampusActivos()
    .then(campus => res.json(campus))
    .catch(() => res.status(500).json({ message: 'Error del servidor' }));
}

export { obtenerCategorias, obtenerUbicaciones, obtenerCampus };
