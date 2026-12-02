import type { NextFunction, Request, Response } from 'express';

import {
  crearReclamo,
  listarReclamosAdministrativos,
  obtenerReclamoPropio,
  resolverReclamo,
} from '../services/reclamoService';

async function crear(req: Request, res: Response, next: NextFunction) {
  try {
    const resultado = await crearReclamo(
      Number(req.params.id),
      req.usuario!.id,
      req.body,
    );
    return res.status(resultado.creado ? 201 : 200).json(
      resultado.creado
        ? { reclamo: resultado.reclamo }
        : { reclamo: resultado.reclamo, existente: true },
    );
  } catch (error) {
    return next(error);
  }
}

async function obtenerPropio(req: Request, res: Response, next: NextFunction) {
  try {
    const resultado = await obtenerReclamoPropio(
      Number(req.params.id),
      req.usuario!.id,
      req.query,
    );
    return res.status(200).json(resultado);
  } catch (error) {
    return next(error);
  }
}

async function listarAdministrativos(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    return res
      .status(200)
      .json(await listarReclamosAdministrativos(req.query));
  } catch (error) {
    return next(error);
  }
}

async function resolver(req: Request, res: Response, next: NextFunction) {
  try {
    return res.status(200).json(
      await resolverReclamo(
        Number(req.params.id),
        req.administrador!.id,
        req.body,
      ),
    );
  } catch (error) {
    return next(error);
  }
}

export { crear, listarAdministrativos, obtenerPropio, resolver };
