import type { PoolClient } from 'pg';

import pool = require('../config/database');
import type { EstadoPresentado } from '../types/modelos';

type AccesoNotificaciones = Pick<PoolClient, 'query'>;

interface DatosCoincidencia {
  readonly usuarioId: number;
  readonly reporteEncontradoId: number;
  readonly coincidenciaId: number;
}

interface DatosCambioEstado {
  readonly usuarioId: number;
  readonly reporteId: number;
  readonly estado: EstadoPresentado | null;
}

interface DatosReclamo {
  readonly usuarioId: number;
  readonly reporteId: number;
  readonly resultado:
    | 'registrado'
    | 'aprobado'
    | 'rechazado'
    | 'auto_rechazado'
    | 'auto_cancelado';
}

interface ParametrosListado {
  readonly limite?: unknown;
  readonly cursor_fecha?: unknown;
  readonly cursor_id?: unknown;
  readonly [clave: string]: unknown;
}

const MENSAJE_PARAMETROS_INVALIDOS = 'Parámetros de notificaciones inválidos';
const MENSAJE_NO_ENCONTRADA = 'Notificación no encontrada';
const ID_MAXIMO = 2147483647;
const EXPRESION_FECHA =
  "date_trunc('milliseconds', COALESCE(fecha_creacion, TIMESTAMPTZ 'epoch'))";
const ISO_UTC_MILISEGUNDOS =
  /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

function errorConEstado(message: string, status: number) {
  return Object.assign(new Error(message), { status });
}

function enteroPositivo(valor: unknown): number | null {
  if (typeof valor !== 'string' || !/^[1-9]\d*$/.test(valor)) return null;
  const numero = Number(valor);
  return Number.isSafeInteger(numero) && numero <= ID_MAXIMO ? numero : null;
}

function validarParametrosListado(parametros: ParametrosListado) {
  const clavesPermitidas = new Set(['limite', 'cursor_fecha', 'cursor_id']);
  if (Object.keys(parametros).some((clave) => !clavesPermitidas.has(clave))) {
    throw errorConEstado(MENSAJE_PARAMETROS_INVALIDOS, 400);
  }

  const limite = parametros.limite === undefined
    ? 20
    : enteroPositivo(parametros.limite);
  if (limite === null || limite > 50) {
    throw errorConEstado(MENSAJE_PARAMETROS_INVALIDOS, 400);
  }

  const tieneFecha = parametros.cursor_fecha !== undefined;
  const tieneId = parametros.cursor_id !== undefined;
  if (tieneFecha !== tieneId) {
    throw errorConEstado(MENSAJE_PARAMETROS_INVALIDOS, 400);
  }
  if (!tieneFecha) return { limite, cursorFecha: null, cursorId: null };

  const cursorFecha = parametros.cursor_fecha;
  const cursorId = enteroPositivo(parametros.cursor_id);
  if (
    typeof cursorFecha !== 'string' ||
    !ISO_UTC_MILISEGUNDOS.test(cursorFecha) ||
    Number.isNaN(Date.parse(cursorFecha)) ||
    cursorId === null
  ) {
    throw errorConEstado(MENSAJE_PARAMETROS_INVALIDOS, 400);
  }
  return { limite, cursorFecha, cursorId };
}

async function crearNotificacionCoincidencia(
  acceso: AccesoNotificaciones,
  datos: DatosCoincidencia,
): Promise<void> {
  await acceso.query(
    `INSERT INTO notificaciones
       (usuario_id, titulo, mensaje, tipo, reporte_relacionado_id, coincidencia_id, leido)
     VALUES ($1, $2, $3, 'coincidencia', $4, $5, FALSE)`,
    [
      datos.usuarioId,
      'Posible coincidencia disponible',
      'Hay una posible coincidencia relacionada con uno de tus reportes. Revísala en FindU.',
      datos.reporteEncontradoId,
      datos.coincidenciaId,
    ],
  );
}

async function crearNotificacionCambioEstado(
  acceso: AccesoNotificaciones,
  datos: DatosCambioEstado,
): Promise<void> {
  const estadosPermitidos = new Set<EstadoPresentado>([
    'Perdido',
    'Encontrado',
    'En servicios',
    'Devuelto',
    'Donado',
  ]);
  const mensaje = datos.estado && estadosPermitidos.has(datos.estado)
    ? `Tu reporte cambió a ${datos.estado}.`
    : 'Tu reporte fue actualizado.';
  await acceso.query(
    `INSERT INTO notificaciones
       (usuario_id, titulo, mensaje, tipo, reporte_relacionado_id, coincidencia_id, leido)
     VALUES ($1, $2, $3, 'cambio_estado', $4, NULL, FALSE)`,
    [datos.usuarioId, 'Actualización de tu reporte', mensaje, datos.reporteId],
  );
}

async function crearNotificacionReclamo(
  acceso: AccesoNotificaciones,
  datos: DatosReclamo,
): Promise<void> {
  const contenido = {
    registrado: {
      titulo: 'Reclamo registrado',
      mensaje:
        'Apersónate en Servicios Estudiantiles con comprobantes de propiedad para continuar con tu reclamo.',
    },
    aprobado: {
      titulo: 'Actualización de tu reclamo',
      mensaje: 'Tu reclamo fue aprobado por Servicios Estudiantiles.',
    },
    rechazado: {
      titulo: 'Actualización de tu reclamo',
      mensaje: 'Tu reclamo fue rechazado.',
    },
    auto_rechazado: {
      titulo: 'Actualización de tu reclamo',
      mensaje:
        'Tu reclamo fue rechazado porque el objeto fue devuelto o donado.',
    },
    auto_cancelado: {
      titulo: 'Actualización de tu reclamo',
      mensaje:
        'Tu reclamo fue cancelado porque el reporte fue archivado.',
    },
  }[datos.resultado];
  await acceso.query(
    `INSERT INTO notificaciones
       (usuario_id, titulo, mensaje, tipo, reporte_relacionado_id, coincidencia_id, leido)
     VALUES ($1, $2, $3, 'reclamo', $4, NULL, FALSE)`,
    [datos.usuarioId, contenido.titulo, contenido.mensaje, datos.reporteId],
  );
}

async function listarNotificaciones(
  usuarioId: number,
  parametros: ParametrosListado,
) {
  const { limite, cursorFecha, cursorId } = validarParametrosListado(parametros);
  const resultado = await pool.query(
    `SELECT id, titulo, mensaje, COALESCE(tipo, 'sistema') AS tipo,
            reporte_relacionado_id, COALESCE(leido, FALSE) AS leido,
            ${EXPRESION_FECHA} AS fecha_creacion
     FROM notificaciones
     WHERE usuario_id = $1
       AND ($3::timestamptz IS NULL OR (${EXPRESION_FECHA}, id) < ($3::timestamptz, $4::integer))
     ORDER BY ${EXPRESION_FECHA} DESC, id DESC
     LIMIT $2`,
    [usuarioId, limite + 1, cursorFecha, cursorId],
  );
  const haySiguiente = resultado.rows.length > limite;
  const filas = resultado.rows.slice(0, limite);
  const notificaciones = filas.map((fila) => ({
    id: Number(fila.id),
    titulo: String(fila.titulo),
    mensaje: String(fila.mensaje),
    tipo: String(fila.tipo),
    reporte_relacionado_id:
      fila.reporte_relacionado_id === null ? null : Number(fila.reporte_relacionado_id),
    leido: Boolean(fila.leido),
    fecha_creacion: new Date(fila.fecha_creacion).toISOString(),
  }));
  const ultima = notificaciones.at(-1);
  return {
    notificaciones,
    siguiente_cursor: haySiguiente && ultima
      ? { fecha: ultima.fecha_creacion, id: ultima.id }
      : null,
  };
}

async function marcarNotificacionLeida(
  usuarioId: number,
  idRecibido: unknown,
  cuerpo: unknown,
) {
  const id = enteroPositivo(idRecibido);
  if (id === null) throw errorConEstado(MENSAJE_NO_ENCONTRADA, 404);
  const cuerpoNormalizado = cuerpo === undefined ? {} : cuerpo;
  if (
    cuerpoNormalizado === null ||
    typeof cuerpoNormalizado !== 'object' ||
    Array.isArray(cuerpoNormalizado) ||
    Object.keys(cuerpoNormalizado as Record<string, unknown>).length > 0
  ) {
    throw errorConEstado(MENSAJE_PARAMETROS_INVALIDOS, 400);
  }
  const resultado = await pool.query(
    `UPDATE notificaciones
     SET leido = TRUE
     WHERE id = $1 AND usuario_id = $2
     RETURNING id, TRUE AS leido`,
    [id, usuarioId],
  );
  if (resultado.rows.length === 0) {
    throw errorConEstado(MENSAJE_NO_ENCONTRADA, 404);
  }
  return { id: Number(resultado.rows[0].id), leido: true as const };
}

export {
  crearNotificacionCambioEstado,
  crearNotificacionCoincidencia,
  crearNotificacionReclamo,
  listarNotificaciones,
  marcarNotificacionLeida,
};
