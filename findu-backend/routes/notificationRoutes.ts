import express from 'express';

import * as notificationController from '../controllers/notificationController';
import { autenticar } from '../middleware/authMiddleware';
import { manejarErrorJsonInvalido } from '../middleware/jsonRuta';

const router = express.Router();
const parsearCuerpoPatch = express.json({ strict: false });

router.get('/', autenticar, notificationController.listar);
router.patch(
  '/:id/leida',
  autenticar,
  parsearCuerpoPatch,
  manejarErrorJsonInvalido,
  notificationController.marcarLeida,
);

export = router;
