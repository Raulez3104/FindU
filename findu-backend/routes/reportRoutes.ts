import express from 'express';

import upload = require('../config/upload');
import * as reportController from '../controllers/reportController';
import * as reclamoController from '../controllers/reclamoController';
import { autenticar, autenticarMixto } from '../middleware/authMiddleware';
import { manejarErrorJsonInvalido } from '../middleware/jsonRuta';
import {
  validarCuerpoCreacionReclamo,
  validarQueryReclamoPropio,
} from '../middleware/reclamoContract';
import { autorizarLecturaMixta } from '../middleware/roleMiddleware';
import { validarIdRuta } from '../middleware/validarIdRuta';
import {
  limitadorCoincidencias,
  limitadorCrearReporte,
  limitadorLecturaPublicaCompartido,
  limitadorReclamar,
  limitadorVisibilidadEstudianteCompartido,
} from '../config/rateLimit';

const router = express.Router();
const parsearCuerpoReclamo = express.json({ strict: false });

router.post('/', autenticar, limitadorCrearReporte(), upload.single('image'), reportController.crear);
router.get('/', limitadorLecturaPublicaCompartido, reportController.obtenerTodos);
router.get('/stats', limitadorLecturaPublicaCompartido, reportController.obtenerEstadisticas);
router.get('/usuario/:usuarioId', autenticar, reportController.obtenerPorUsuario);
router.post(
  '/:id/desactivacion',
  autenticar,
  limitadorVisibilidadEstudianteCompartido,
  validarIdRuta,
  express.json({ strict: false }),
  manejarErrorJsonInvalido,
  reportController.desactivar,
);
router.post(
  '/:id/reactivacion',
  autenticar,
  limitadorVisibilidadEstudianteCompartido,
  validarIdRuta,
  express.json({ strict: false }),
  manejarErrorJsonInvalido,
  reportController.reactivar,
);
router.post(
  '/:id/reclamar',
  autenticar,
  limitadorReclamar(),
  validarIdRuta,
  parsearCuerpoReclamo,
  manejarErrorJsonInvalido,
  validarCuerpoCreacionReclamo,
  reclamoController.crear,
);
router.get(
  '/:id/reclamos',
  autenticar,
  validarIdRuta,
  validarQueryReclamoPropio,
  reclamoController.obtenerPropio,
);
router.get(
  '/:id/coincidencias',
  autenticarMixto,
  autorizarLecturaMixta,
  limitadorCoincidencias(),
  validarIdRuta,
  reportController.obtenerCoincidencias,
);
router.get('/:id', limitadorLecturaPublicaCompartido, reportController.obtenerPorId);

export = router;
