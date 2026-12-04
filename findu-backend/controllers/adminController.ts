import type { NextFunction, Request, Response } from 'express';

import * as adminService from '../services/adminService';
import * as reportService from '../services/reportService';
import * as userService from '../services/userService';
import * as servicioOperaciones from '../services/servicioOperacionesReportes';
import * as donacionService from '../services/donacionService';
import {
  generarPdfProcesoDonacion,
  generarPdfTodosProcesosDonacion,
} from '../services/donacionPdfService';
import * as informesService from '../services/informesService';
import {
  generarExcelInformePeriodo,
  generarPdfInformePeriodo,
} from '../services/informesExportService';

async function login(req: Request, res: Response, next: NextFunction) {
  const { correo, contrasena } = (req.body || {}) as {
    readonly correo?: unknown;
    readonly contrasena?: unknown;
  };

  try {
    const sesion = await adminService.login(correo, contrasena);
    return res.status(200).json(sesion);
  } catch (error) {
    const errorControlado = error as {
      readonly status?: unknown;
      readonly message?: string;
    };
    if (
      error &&
      (errorControlado.status === 400 || errorControlado.status === 401)
    ) {
      return res
        .status(errorControlado.status)
        .json({ message: errorControlado.message });
    }

    return next(
      Object.assign(new Error('No fue posible completar el inicio de sesión'), {
        status: 500,
      }),
    );
  }
}

async function obtenerReportes(
  _req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const reportes = await reportService.obtenerReportesAdministrativos();
    return res.status(200).json(reportes);
  } catch (error) {
    return next(error);
  }
}

async function obtenerEstadisticas(
  _req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const estadisticas = await reportService.obtenerEstadisticas();
    return res.status(200).json(estadisticas);
  } catch (error) {
    return next(error);
  }
}

function parametrosInforme(req: Request) {
  return informesService.validarParametrosInforme(req.query.tipo, req.query.fecha);
}

async function obtenerInformePeriodo(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    return res.status(200).json(await informesService.obtenerInformePeriodo(parametrosInforme(req)));
  } catch (error) {
    return next(error);
  }
}

async function exportarInformePeriodoPdf(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const parametros = parametrosInforme(req);
    const informe = await informesService.obtenerInformePeriodo(parametros);
    const archivo = await generarPdfInformePeriodo(informe);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="informe-${parametros.tipo}-${parametros.fecha}.pdf"`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    return res.status(200).send(archivo);
  } catch (error) {
    return next(error);
  }
}

async function exportarInformePeriodoExcel(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const parametros = parametrosInforme(req);
    const informe = await informesService.obtenerInformePeriodo(parametros);
    const archivo = await generarExcelInformePeriodo(informe);
    res.set({
      'Content-Type': 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      'Content-Disposition': `attachment; filename="informe-${parametros.tipo}-${parametros.fecha}.xlsx"`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    return res.status(200).send(archivo);
  } catch (error) {
    return next(error);
  }
}

async function obtenerReportePorId(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const reporte = await reportService.obtenerPorIdAdministrativo(req.params.id);
    if (!reporte) {
      return res.status(404).json({ message: 'Reporte no encontrado' });
    }

    return res.status(200).json(reporte);
  } catch (error) {
    return next(error);
  }
}

async function crearReporte(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const autor = { tipo: 'admin' as const, id: req.administrador!.id };
    const imagenPath = req.file?.filename;
    const resultado = await reportService.crearReporte({
      autor,
      datos: req.body,
      imagenPath,
    });

    return res.status(201).json({
      message: 'Reporte creado exitosamente',
      id: resultado.id,
      imagen: resultado.imagen,
      imageUrl: `/uploads/${resultado.imagen}`,
      estado: 'En servicios',
    });
  } catch (error) {
    return next(error);
  }
}

async function recepcionarReporte(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const id = Number(req.params.id);
    const actor = req.administrador!;
    const resultado = await servicioOperaciones.ejecutarOperacionReporte({
      id,
      operacion: 'recepcion',
      actor,
      payload: req.body,
    });

    return res.status(200).json(resultado);
  } catch (error) {
    return next(error);
  }
}

async function devolverReporte(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const id = Number(req.params.id);
    const actor = req.administrador!;
    const resultado = await servicioOperaciones.ejecutarOperacionReporte({
      id,
      operacion: 'devolucion',
      actor,
      payload: req.body,
    });

    return res.status(200).json(resultado);
  } catch (error) {
    return next(error);
  }
}

async function devolverReporteIntegrado(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const resultado = await servicioOperaciones.ejecutarDevolucionIntegrada({
      id: Number(req.params.id),
      actor: req.administrador!,
      payload: req.body,
    });
    return res.status(200).json(resultado);
  } catch (error) {
    return next(error);
  }
}

async function cerrarReportePerdido(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const id = Number(req.params.id);
    const actor = req.administrador!;
    const resultado = await servicioOperaciones.ejecutarOperacionReporte({
      id,
      operacion: 'cierre',
      actor,
      payload: req.body,
    });

    return res.status(200).json(resultado);
  } catch (error) {
    return next(error);
  }
}

async function donarReporte(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const id = Number(req.params.id);
    const actor = req.administrador!;
    const resultado = await servicioOperaciones.ejecutarOperacionReporte({
      id,
      operacion: 'donacion',
      actor,
      payload: req.body,
    });

    return res.status(200).json(resultado);
  } catch (error) {
    return next(error);
  }
}

async function editarReporte(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const id = Number(req.params.id);
    const actor = req.administrador!;
    const resultado = await servicioOperaciones.ejecutarOperacionReporte({
      id,
      operacion: 'edicion',
      actor,
      payload: req.body,
    });

    return res.status(200).json(resultado);
  } catch (error) {
    return next(error);
  }
}

async function archivarReporte(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const id = Number(req.params.id);
    const actor = req.administrador!;
    const resultado = await servicioOperaciones.ejecutarOperacionReporte({
      id,
      operacion: 'archivo',
      actor,
      payload: req.body,
    });

    return res.status(200).json(resultado);
  } catch (error) {
    return next(error);
  }
}

async function reactivarReporte(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const id = Number(req.params.id);
    const actor = req.administrador!;
    const resultado = await servicioOperaciones.ejecutarOperacionReporte({
      id,
      operacion: 'reactivacion',
      actor,
      payload: req.body,
    });

    return res.status(200).json(resultado);
  } catch (error) {
    return next(error);
  }
}

async function obtenerTrazaReporte(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const id = Number(req.params.id);
    const traza = await servicioOperaciones.consultarTrazaReporte(id);
    return res.status(200).json(traza);
  } catch (error) {
    return next(error);
  }
}

async function obtenerCandidatosCierre(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const id = Number(req.params.id);
    const busqueda = typeof req.query.busqueda === 'string' ? req.query.busqueda : undefined;
    const candidatos = await servicioOperaciones.consultarCandidatosCierre(id, busqueda);
    return res.status(200).json(candidatos);
  } catch (error) {
    return next(error);
  }
}

async function obtenerCandidatosDevolucion(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const candidatos = await servicioOperaciones.consultarCandidatosDevolucion(
      Number(req.params.id),
      req.query,
    );
    return res.status(200).json(candidatos);
  } catch (error) {
    return next(error);
  }
}

async function sugerirReceptores(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
    const limiteTexto = typeof req.query.limite === 'string' ? req.query.limite : '10';
    const limite = Number(limiteTexto);
    if (
      q.length < 2 ||
      q.length > 60 ||
      !/^\d+$/.test(limiteTexto) ||
      !Number.isSafeInteger(limite) ||
      limite < 1 ||
      limite > 10
    ) {
      throw Object.assign(new Error('Parámetros de sugerencias inválidos'), {
        status: 400,
      });
    }
    const receptores = await userService.buscarReceptoresSugeridos(
      Number(req.params.id),
      q,
      limite,
    );
    return res.status(200).json({ receptores });
  } catch (error) {
    return next(error);
  }
}

async function listarElegiblesDonacion(
  _req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    return res.status(200).json(await donacionService.listarElegiblesDonacion());
  } catch (error) {
    return next(error);
  }
}

async function listarProcesosDonacion(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const claves = Object.keys(req.query);
    if (claves.some((clave) => !['desde', 'hasta'].includes(clave))) {
      throw Object.assign(new Error('Parámetros de donación inválidos'), { status: 400 });
    }
    if ((req.query.desde === undefined) !== (req.query.hasta === undefined)) {
      throw Object.assign(new Error('Periodo de donación inválido'), { status: 400 });
    }
    const procesos = await donacionService.listarProcesosDonacion(
      req.query.desde,
      req.query.hasta,
    );
    return res.status(200).json(procesos);
  } catch (error) {
    return next(error);
  }
}

async function obtenerDetalleProcesoDonacion(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const proceso = await donacionService.obtenerDetalleProcesoDonacion(req.params.id);
    if (!proceso) return res.status(404).json({ message: 'Proceso no encontrado' });
    return res.status(200).json(proceso);
  } catch (error) {
    return next(error);
  }
}

async function crearProcesoDonacion(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const resultado = await donacionService.crearProcesoDonacion(
      { id: req.administrador!.id },
      req.body,
    );
    return res.status(200).json(resultado);
  } catch (error) {
    return next(error);
  }
}

async function exportarDonacionesPdf(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    if (Object.keys(req.query).length > 0) {
      throw Object.assign(new Error('Periodo de donación inválido'), { status: 400 });
    }
    const pdf = await generarPdfTodosProcesosDonacion();
    res.status(200);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': 'attachment; filename="donaciones-todos-los-procesos.pdf"',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    return res.send(pdf);
  } catch (error) {
    return next(error);
  }
}

async function exportarProcesoDonacionPdf(
  req: Request,
  res: Response,
  next: NextFunction,
) {
  try {
    const pdf = await generarPdfProcesoDonacion(Number(req.params.id));
    res.status(200);
    res.set({
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="donacion-proceso-${Number(req.params.id)}.pdf"`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    return res.send(pdf);
  } catch (error) {
    return next(error);
  }
}

export {
  archivarReporte,
  cerrarReportePerdido,
  crearReporte,
  devolverReporte,
  devolverReporteIntegrado,
  donarReporte,
  editarReporte,
  login,
  obtenerCandidatosCierre,
  obtenerCandidatosDevolucion,
  sugerirReceptores,
  obtenerEstadisticas,
  obtenerInformePeriodo,
  exportarInformePeriodoPdf,
  exportarInformePeriodoExcel,
  obtenerReportePorId,
  obtenerReportes,
  obtenerTrazaReporte,
  listarElegiblesDonacion,
  listarProcesosDonacion,
  obtenerDetalleProcesoDonacion,
  crearProcesoDonacion,
  exportarDonacionesPdf,
  exportarProcesoDonacionPdf,
  reactivarReporte,
  recepcionarReporte,
};
