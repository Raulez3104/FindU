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

const router = express.Router();
const parsearCuerpoReclamo = express.json({ strict: false });

router.post('/', autenticar, upload.single('image'), reportController.crear);
router.get('/', reportController.obtenerTodos);
router.get('/stats', reportController.obtenerEstadisticas);
router.get('/usuario/:usuarioId', autenticar, reportController.obtenerPorUsuario);
router.post(
  '/:id/reclamar',
  autenticar,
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
  validarIdRuta,
  reportController.obtenerCoincidencias,
);
router.get('/:id', reportController.obtenerPorId);

export = router;
