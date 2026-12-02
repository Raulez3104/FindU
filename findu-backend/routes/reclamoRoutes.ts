import express from 'express';
import type { NextFunction, Request, Response } from 'express';

import * as reclamoController from '../controllers/reclamoController';
import { autenticarAdministrador } from '../middleware/authMiddleware';
import { manejarErrorJsonInvalido } from '../middleware/jsonRuta';
import { validarCuerpoResolucionReclamo } from '../middleware/reclamoContract';
import { crearAutorizadorPorRoles } from '../middleware/roleMiddleware';

const router = express.Router();
const parsearCuerpo = express.json({ strict: false });
const autorizarResolucion = crearAutorizadorPorRoles([
  'admin',
  'personal_servicios',
]);

router.put(
  '/:id',
  autenticarAdministrador,
  autorizarResolucion,
  (req: Request, res: Response, next: NextFunction) => {
    const id = req.params.id;
    if (typeof id !== 'string' || !/^[1-9]\d*$/.test(id) || Number(id) > 2147483647) {
      return res.status(404).json({ message: 'Reclamo no encontrado' });
    }
    return next();
  },
  parsearCuerpo,
  manejarErrorJsonInvalido,
  validarCuerpoResolucionReclamo,
  reclamoController.resolver,
);

export = router;
