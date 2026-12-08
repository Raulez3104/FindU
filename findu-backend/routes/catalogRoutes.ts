import express from 'express';

import * as catalogController from '../controllers/catalogController';
import { limitadorLecturaPublicaCompartido } from '../config/rateLimit';

const rutasCategorias = express.Router();
const rutasUbicaciones = express.Router();
const rutasCampus = express.Router();

rutasCategorias.get('/', limitadorLecturaPublicaCompartido, catalogController.obtenerCategorias);
rutasUbicaciones.get('/', limitadorLecturaPublicaCompartido, catalogController.obtenerUbicaciones);
rutasCampus.get('/', limitadorLecturaPublicaCompartido, catalogController.obtenerCampus);

export = { rutasCategorias, rutasUbicaciones, rutasCampus };
