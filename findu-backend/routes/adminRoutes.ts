import express from 'express';

import * as adminController from '../controllers/adminController';
import * as reclamoController from '../controllers/reclamoController';
import upload = require('../config/upload');
import { autenticarAdministrador } from '../middleware/authMiddleware';
import {
  manejarErrorJsonInvalido,
  parsearJsonRuta,
} from '../middleware/jsonRuta';
import {
  autorizarAltaReporte,
  autorizarArchivoReporte,
  autorizarCierreReporte,
  autorizarDevolucionReporte,
  autorizarDonacionReporte,
  autorizarEdicionReporte,
  autorizarLecturaAdministrativa,
  autorizarReactivacionReporte,
  autorizarRecepcionReporte,
} from '../middleware/roleMiddleware';
import { validarIdRuta } from '../middleware/validarIdRuta';
import {
  claveCorreo,
  limitadorLoginCorreo,
  limitadorLoginIp,
  claveIp,
  limitadorSugerenciaReceptores,
} from '../config/rateLimit';

const router = express.Router();
const loginPorCorreo = limitadorLoginCorreo();
const loginPorIp = limitadorLoginIp();

function reiniciarLoginExitoso(
  req: express.Request,
  res: express.Response,
  next: express.NextFunction,
) {
  res.once('finish', () => {
    if (res.statusCode >= 200 && res.statusCode < 300) {
      loginPorCorreo.resetKey(claveCorreo(req));
      loginPorIp.resetKey(claveIp(req));
    }
  });
  return next();
}

router.post(
  '/login',
  parsearJsonRuta,
  manejarErrorJsonInvalido,
  loginPorCorreo,
  loginPorIp,
  reiniciarLoginExitoso,
  adminController.login,
);
router.get(
  '/reclamos',
  autenticarAdministrador,
  autorizarLecturaAdministrativa,
  reclamoController.listarAdministrativos,
);
router.post(
  '/reportes',
  autenticarAdministrador,
  autorizarAltaReporte,
  upload.single('image'),
  adminController.crearReporte,
);
router.post(
  '/reportes/:id/recepcion',
  autenticarAdministrador,
  autorizarRecepcionReporte,
  validarIdRuta,
  parsearJsonRuta,
  manejarErrorJsonInvalido,
  adminController.recepcionarReporte,
);
router.post(
  '/reportes/:id/devolucion',
  autenticarAdministrador,
  autorizarDevolucionReporte,
  validarIdRuta,
  parsearJsonRuta,
  manejarErrorJsonInvalido,
  adminController.devolverReporteIntegrado,
);
router.post(
  '/reportes/:id/cierre',
  autenticarAdministrador,
  autorizarCierreReporte,
  validarIdRuta,
  parsearJsonRuta,
  manejarErrorJsonInvalido,
  adminController.cerrarReportePerdido,
);
router.post(
  '/reportes/:id/donacion',
  autenticarAdministrador,
  autorizarDonacionReporte,
  validarIdRuta,
  parsearJsonRuta,
  manejarErrorJsonInvalido,
  adminController.donarReporte,
);
router.patch(
  '/reportes/:id',
  autenticarAdministrador,
  autorizarEdicionReporte,
  validarIdRuta,
  parsearJsonRuta,
  manejarErrorJsonInvalido,
  adminController.editarReporte,
);
router.post(
  '/reportes/:id/archivo',
  autenticarAdministrador,
  autorizarArchivoReporte,
  validarIdRuta,
  parsearJsonRuta,
  manejarErrorJsonInvalido,
  adminController.archivarReporte,
);
router.post(
  '/reportes/:id/reactivacion',
  autenticarAdministrador,
  autorizarReactivacionReporte,
  validarIdRuta,
  parsearJsonRuta,
  manejarErrorJsonInvalido,
  adminController.reactivarReporte,
);
router.get(
  '/reportes',
  autenticarAdministrador,
  autorizarLecturaAdministrativa,
  adminController.obtenerReportes,
);
router.get(
  '/reportes/estadisticas',
  autenticarAdministrador,
  autorizarLecturaAdministrativa,
  adminController.obtenerEstadisticas,
);
router.get(
  '/reportes/informes',
  autenticarAdministrador,
  autorizarLecturaAdministrativa,
  adminController.obtenerInformePeriodo,
);
router.get(
  '/reportes/informes/pdf',
  autenticarAdministrador,
  autorizarLecturaAdministrativa,
  adminController.exportarInformePeriodoPdf,
);
router.get(
  '/reportes/informes/excel',
  autenticarAdministrador,
  autorizarLecturaAdministrativa,
  adminController.exportarInformePeriodoExcel,
);
router.get(
  '/reportes/:id/historial',
  autenticarAdministrador,
  autorizarLecturaAdministrativa,
  validarIdRuta,
  adminController.obtenerTrazaReporte,
);
router.get(
  '/reportes/:id/candidatos-cierre',
  autenticarAdministrador,
  autorizarLecturaAdministrativa,
  validarIdRuta,
  adminController.obtenerCandidatosCierre,
);
router.get(
  '/reportes/:id/candidatos-devolucion',
  autenticarAdministrador,
  autorizarLecturaAdministrativa,
  validarIdRuta,
  adminController.obtenerCandidatosDevolucion,
);
router.get(
  '/reportes/:id/receptores-sugeridos',
  autenticarAdministrador,
  autorizarDevolucionReporte,
  validarIdRuta,
  limitadorSugerenciaReceptores(),
  adminController.sugerirReceptores,
);
router.get(
  '/reportes/:id',
  autenticarAdministrador,
  autorizarLecturaAdministrativa,
  adminController.obtenerReportePorId,
);
router.get(
  '/donaciones/pdf',
  autenticarAdministrador,
  autorizarDonacionReporte,
  adminController.exportarDonacionesPdf,
);
router.get(
  '/donaciones/:id/pdf',
  autenticarAdministrador,
  autorizarDonacionReporte,
  validarIdRuta,
  adminController.exportarProcesoDonacionPdf,
);
router.get(
  '/donaciones/elegibles',
  autenticarAdministrador,
  autorizarDonacionReporte,
  adminController.listarElegiblesDonacion,
);
router.get(
  '/donaciones',
  autenticarAdministrador,
  autorizarDonacionReporte,
  adminController.listarProcesosDonacion,
);
router.get(
  '/donaciones/:id',
  autenticarAdministrador,
  autorizarDonacionReporte,
  validarIdRuta,
  adminController.obtenerDetalleProcesoDonacion,
);
router.post(
  '/donaciones',
  autenticarAdministrador,
  autorizarDonacionReporte,
  parsearJsonRuta,
  manejarErrorJsonInvalido,
  adminController.crearProcesoDonacion,
);

export = router;
