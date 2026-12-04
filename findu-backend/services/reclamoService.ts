import type { PoolClient } from 'pg';

import pool = require('../config/database');
import { crearNotificacionReclamo } from './notificationService';

type EstadoReclamo = 'pendiente' | 'aprobado' | 'rechazado' | 'cancelado';
type AccesoSql = Pick<PoolClient, 'query'>;

interface FilaReclamo {
  id: number | string;
  reporte_id: number | string;
  usuario_id?: number | string;
  estado: EstadoReclamo | null;
  fecha_creacion: Date | string | null;
  fecha_actualizacion: Date | string | null;
  reporte_titulo?: string;
  reporte_estado?: string;
  reporte_activo?: boolean;
  reporte_visibilidad?: string | null;
  reclamante_id?: number | string;
  reclamante_nombre?: string;
  hay_siguiente?: boolean;
}

interface ParametrosListado {
  readonly estado?: unknown;
  readonly reporte_id?: unknown;
  readonly incluir_aprobado?: unknown;
  readonly limite?: unknown;
  readonly cursor_id?: unknown;
  readonly [clave: string]: unknown;
}

interface ParametrosCierreReclamos {
  readonly reporteId: number;
  readonly administradorId: number;
  readonly estado: 'rechazado' | 'cancelado';
}

const ID_MAXIMO = 2147483647;
const ESTADOS = new Set<EstadoReclamo>([
  'pendiente',
  'aprobado',
  'rechazado',
  'cancelado',
]);
const ESTADOS_RESOLUCION = new Set<EstadoReclamo>(['aprobado', 'rechazado']);
const FECHA_NORMALIZADA = "COALESCE(fecha_creacion, TIMESTAMPTZ 'epoch')";
const FECHA_ACTUALIZACION_NORMALIZADA =
  "COALESCE(fecha_actualizacion, TIMESTAMPTZ 'epoch')";

function errorConEstado(message: string, status: number) {
  return Object.assign(new Error(message), { status });
}

function enteroPositivo(valor: unknown): number | null {
  if (typeof valor === 'number') {
    return Number.isInteger(valor) && valor >= 1 && valor <= ID_MAXIMO
      ? valor
      : null;
  }
  if (typeof valor !== 'string' || !/^[1-9]\d*$/.test(valor)) return null;
  const numero = Number(valor);
  return Number.isSafeInteger(numero) && numero <= ID_MAXIMO ? numero : null;
}

function esObjetoPlano(valor: unknown): valor is Record<string, unknown> {
  return valor !== null && typeof valor === 'object' && !Array.isArray(valor);
}

function validarCuerpoVacio(cuerpo: unknown) {
  const normalizado = cuerpo === undefined ? {} : cuerpo;
  if (!esObjetoPlano(normalizado) || Object.keys(normalizado).length !== 0) {
    throw errorConEstado('Cuerpo de reclamo inválido', 400);
  }
}

function validarCuerpoResolucion(cuerpo: unknown): EstadoReclamo {
  if (
    !esObjetoPlano(cuerpo) ||
    Object.keys(cuerpo).length !== 1 ||
    !ESTADOS_RESOLUCION.has(cuerpo.estado as EstadoReclamo)
  ) {
    throw errorConEstado('Resolución de reclamo inválida', 400);
  }
  return cuerpo.estado as EstadoReclamo;
}

function fechaIso(valor: Date | string | null | undefined): string {
  return new Date(valor ?? 0).toISOString();
}

function estadoNormalizado(valor: EstadoReclamo | null | undefined): EstadoReclamo {
  return valor ?? 'pendiente';
}

function proyectarReclamoPropio(fila: FilaReclamo) {
  return {
    id: Number(fila.id),
    reporte_id: Number(fila.reporte_id),
    estado: estadoNormalizado(fila.estado),
    fecha_creacion: fechaIso(fila.fecha_creacion),
    fecha_actualizacion: fechaIso(fila.fecha_actualizacion),
  };
}

function proyectarReclamoAdministrativo(fila: FilaReclamo) {
  return {
    ...proyectarReclamoPropio(fila),
    reporte: {
      id: Number(fila.reporte_id),
      titulo: String(fila.reporte_titulo),
      estado: String(fila.reporte_estado),
      activo: Boolean(fila.reporte_activo),
        ...(fila.reporte_visibilidad !== undefined
          ? { visibilidad: fila.reporte_visibilidad }
          : {}),
    },
    reclamante: {
      id: Number(fila.reclamante_id),
      nombre: String(fila.reclamante_nombre),
    },
  };
}

async function cerrarTransaccionSinCambios(client: PoolClient) {
  await client.query('ROLLBACK');
}

async function crearReclamo(
  reporteId: number,
  usuarioId: number,
  cuerpo: unknown,
) {
  validarCuerpoVacio(cuerpo);
  const client = await pool.connect();
  let transaccionAbierta = false;
  try {
    await client.query('BEGIN');
    transaccionAbierta = true;
    const reporteResultado = await client.query(
      `SELECT id, usuario_id, tipo_reporte, estado, activo, visibilidad
       FROM reportes
       WHERE id = $1
       FOR UPDATE`,
      [reporteId],
    );
    if (reporteResultado.rows.length === 0) {
      throw errorConEstado('Reporte no encontrado', 404);
    }

    const reporte = reporteResultado.rows[0];
    if (reporte.usuario_id !== null && Number(reporte.usuario_id) === usuarioId) {
      throw errorConEstado('No puedes reclamar tu propio reporte', 403);
    }
    const reclamosResultado = await client.query<FilaReclamo>(
      `SELECT id, reporte_id, usuario_id, COALESCE(estado, 'pendiente') AS estado,
              ${FECHA_NORMALIZADA} AS fecha_creacion,
              ${FECHA_ACTUALIZACION_NORMALIZADA} AS fecha_actualizacion
       FROM reclamos
       WHERE reporte_id = $1
       ORDER BY id ASC
       FOR UPDATE`,
      [reporteId],
    );
    const propio = reclamosResultado.rows.find(
      (fila) => Number(fila.usuario_id) === usuarioId,
    );
    if (propio) {
      const estado = estadoNormalizado(propio.estado);
      if (estado === 'pendiente' || estado === 'aprobado') {
        await cerrarTransaccionSinCambios(client);
        transaccionAbierta = false;
        return { creado: false as const, reclamo: proyectarReclamoPropio(propio) };
      }
      throw errorConEstado('El reclamo previo es definitivo', 409);
    }

    if (
      reporte.tipo_reporte !== 'encontrado' ||
      reporte.activo !== true ||
      reporte.visibilidad !== 'activo' ||
      !['encontrado', 'en_servicios'].includes(String(reporte.estado)) ||
      reclamosResultado.rows.some(
        (fila) => estadoNormalizado(fila.estado) === 'aprobado',
      )
    ) {
      throw errorConEstado('El reporte no admite nuevos reclamos', 409);
    }

    const conteoResultado = await client.query(
      `SELECT COUNT(*) AS cantidad
       FROM reclamos
       WHERE reporte_id = $1
         AND COALESCE(estado, 'pendiente') = 'pendiente'`,
      [reporteId],
    );
    if (Number(conteoResultado.rows[0]?.cantidad ?? 0) >= 10) {
      throw errorConEstado('El reporte alcanzó el límite de reclamos pendientes', 409);
    }

    const insercion = await client.query<FilaReclamo>(
      `INSERT INTO reclamos (reporte_id, usuario_id, estado)
       VALUES ($1, $2, 'pendiente')
       RETURNING id, reporte_id, usuario_id, COALESCE(estado, 'pendiente') AS estado,
                 ${FECHA_NORMALIZADA} AS fecha_creacion,
                 ${FECHA_ACTUALIZACION_NORMALIZADA} AS fecha_actualizacion`,
      [reporteId, usuarioId],
    );
    await crearNotificacionReclamo(client, {
      usuarioId,
      reporteId,
      resultado: 'registrado',
    });
    await client.query('COMMIT');
    transaccionAbierta = false;
    return {
      creado: true as const,
      reclamo: proyectarReclamoPropio(insercion.rows[0]),
    };
  } catch (error) {
    if (transaccionAbierta) {
      try {
        await client.query('ROLLBACK');
      } catch (_errorRollback: unknown) {
        // La conexión puede haberse cerrado; se conserva el error original.
      }
    }
    if ((error as { code?: string }).code === '23505') {
      throw errorConEstado('El reclamo entra en conflicto con otro vigente', 409);
    }
    throw error;
  } finally {
    client.release();
  }
}

async function obtenerReclamoPropio(
  reporteId: number,
  usuarioId: number,
  parametros: Record<string, unknown>,
) {
  if (Object.keys(parametros).length !== 0) {
    throw errorConEstado('Parámetros de reclamo inválidos', 400);
  }
  const reporteResultado = await pool.query(
    `SELECT id, usuario_id, tipo_reporte, estado, activo, visibilidad
     FROM reportes WHERE id = $1`,
    [reporteId],
  );
  if (reporteResultado.rows.length === 0) {
    throw errorConEstado('Reporte no encontrado', 404);
  }
  const propioResultado = await pool.query<FilaReclamo>(
    `SELECT id, reporte_id, COALESCE(estado, 'pendiente') AS estado,
            ${FECHA_NORMALIZADA} AS fecha_creacion,
            ${FECHA_ACTUALIZACION_NORMALIZADA} AS fecha_actualizacion
     FROM reclamos
     WHERE reporte_id = $1 AND usuario_id = $2`,
    [reporteId, usuarioId],
  );
  const reclamos = propioResultado.rows.map(proyectarReclamoPropio);
  if (reclamos.length > 0) {
    return { reclamos, reclamable: false, motivo_no_reclamable: null };
  }
  if (reporteResultado.rows[0].usuario_id !== null &&
      Number(reporteResultado.rows[0].usuario_id) === usuarioId) {
    return { reclamos, reclamable: false, motivo_no_reclamable: null };
  }
  const disponibilidad = await pool.query(
    `SELECT EXISTS (
       SELECT 1 FROM reclamos
       WHERE reporte_id = $1 AND COALESCE(estado, 'pendiente') = 'aprobado'
     ) AS aprobado,
     (
       SELECT COUNT(*) FROM reclamos
       WHERE reporte_id = $1 AND COALESCE(estado, 'pendiente') = 'pendiente'
     ) AS pendientes`,
    [reporteId],
  );
  const reporte = reporteResultado.rows[0];
  const cantidad = Number(disponibilidad.rows[0]?.pendientes ?? 0);
  const elegible =
    reporte.tipo_reporte === 'encontrado' &&
    reporte.activo === true &&
    reporte.visibilidad === 'activo' &&
    ['encontrado', 'en_servicios'].includes(String(reporte.estado)) &&
    disponibilidad.rows[0]?.aprobado !== true &&
    cantidad < 10;
  return {
    reclamos,
    reclamable: elegible,
    motivo_no_reclamable:
      !elegible && cantidad >= 10 ? ('limite_pendientes' as const) : null,
  };
}

function validarParametrosListado(parametros: ParametrosListado) {
  const permitidos = new Set(['estado', 'reporte_id', 'incluir_aprobado', 'limite', 'cursor_id']);
  if (Object.keys(parametros).some((clave) => !permitidos.has(clave))) {
    throw errorConEstado('Parámetros de reclamos inválidos', 400);
  }
  const reporteId = parametros.reporte_id === undefined
    ? null
    : enteroPositivo(parametros.reporte_id);
  if (parametros.reporte_id !== undefined && reporteId === null) {
    throw errorConEstado('Parámetros de reclamos inválidos', 400);
  }
  const incluirAprobado = parametros.incluir_aprobado === undefined
    ? reporteId !== null
    : parametros.incluir_aprobado === 'true' || parametros.incluir_aprobado === true;
  if (parametros.incluir_aprobado !== undefined &&
      parametros.incluir_aprobado !== 'true' &&
      parametros.incluir_aprobado !== 'false' &&
      parametros.incluir_aprobado !== true &&
      parametros.incluir_aprobado !== false) {
    throw errorConEstado('Parámetros de reclamos inválidos', 400);
  }
  const estado = parametros.estado === undefined
    ? (reporteId !== null ? null : 'pendiente')
    : parametros.estado;
  if (estado !== null && (typeof estado !== 'string' || !ESTADOS.has(estado as EstadoReclamo))) {
    throw errorConEstado('Parámetros de reclamos inválidos', 400);
  }
  const limite =
    parametros.limite === undefined ? 20 : enteroPositivo(parametros.limite);
  const cursor =
    parametros.cursor_id === undefined ? null : enteroPositivo(parametros.cursor_id);
  if (limite === null || limite > 50 || (parametros.cursor_id !== undefined && cursor === null)) {
    throw errorConEstado('Parámetros de reclamos inválidos', 400);
  }
  return { estado: estado as EstadoReclamo | null, reporteId, incluirAprobado, limite, cursor };
}

async function listarReclamosAdministrativos(parametros: ParametrosListado) {
  const { estado, reporteId, incluirAprobado, limite, cursor } = validarParametrosListado(parametros);
  const estadoCondicion = estado === null
    ? (incluirAprobado
      ? `($1::text IS NULL AND COALESCE(r.estado, 'pendiente') IN ('pendiente', 'aprobado'))`
      : `($1::text IS NULL AND COALESCE(r.estado, 'pendiente') = 'pendiente')`)
    : `COALESCE(r.estado, 'pendiente') = $1::text`;
  const resultado = await pool.query<FilaReclamo>(
    `SELECT r.id, r.reporte_id, COALESCE(r.estado, 'pendiente') AS estado,
            COALESCE(r.fecha_creacion, TIMESTAMPTZ 'epoch') AS fecha_creacion,
            COALESCE(r.fecha_actualizacion, TIMESTAMPTZ 'epoch') AS fecha_actualizacion,
            rep.titulo AS reporte_titulo, rep.estado AS reporte_estado,
            rep.activo AS reporte_activo, rep.visibilidad AS reporte_visibilidad,
             u.id AS reclamante_id,
             u.nombre AS reclamante_nombre,
             EXISTS (
               SELECT 1 FROM reclamos posterior
               WHERE ${estado === null
                  ? "($1::text IS NULL AND COALESCE(posterior.estado, 'pendiente') IN ('pendiente', 'aprobado'))"
                  : "COALESCE(posterior.estado, 'pendiente') = $1::text"}
                 AND posterior.id < r.id
                 ${reporteId === null ? '' : 'AND posterior.reporte_id = $3'}
             ) AS hay_siguiente
     FROM reclamos r
     JOIN reportes rep ON rep.id = r.reporte_id
     JOIN usuarios u ON u.id = r.usuario_id
      WHERE ${estadoCondicion}
        AND ($2::integer IS NULL OR r.id < $2)
        AND ($3::integer IS NULL OR r.reporte_id = $3)
      ORDER BY r.id DESC
      LIMIT $4`,
     [estado, cursor, reporteId, limite],
  );
  const reclamos = resultado.rows.map(proyectarReclamoAdministrativo);
  const ultima = resultado.rows.at(-1);
  return {
    reclamos,
    siguiente_cursor:
      resultado.rows.length === limite && ultima?.hay_siguiente === true
        ? { id: Number(ultima.id) }
        : null,
  };
}

async function consultarProyeccionAdministrativa(
  acceso: AccesoSql,
  reclamoId: number,
) {
  const resultado = await acceso.query<FilaReclamo>(
    `SELECT r.id, r.reporte_id, COALESCE(r.estado, 'pendiente') AS estado,
            COALESCE(r.fecha_creacion, TIMESTAMPTZ 'epoch') AS fecha_creacion,
            COALESCE(r.fecha_actualizacion, TIMESTAMPTZ 'epoch') AS fecha_actualizacion,
            rep.titulo AS reporte_titulo, rep.estado AS reporte_estado,
            rep.activo AS reporte_activo, rep.visibilidad AS reporte_visibilidad,
            u.id AS reclamante_id,
            u.nombre AS reclamante_nombre
     FROM reclamos r
     JOIN reportes rep ON rep.id = r.reporte_id
     JOIN usuarios u ON u.id = r.usuario_id
     WHERE r.id = $1`,
    [reclamoId],
  );
  return proyectarReclamoAdministrativo(resultado.rows[0]);
}

async function resolverReclamo(
  reclamoId: number,
  administradorId: number,
  cuerpo: unknown,
) {
  const estadoNuevo = validarCuerpoResolucion(cuerpo);
  const client = await pool.connect();
  let transaccionAbierta = false;
  try {
    await client.query('BEGIN');
    transaccionAbierta = true;
    const referencia = await client.query(
      'SELECT reporte_id FROM reclamos WHERE id = $1',
      [reclamoId],
    );
    if (referencia.rows.length === 0) {
      throw errorConEstado('Reclamo no encontrado', 404);
    }
    const reporteId = Number(referencia.rows[0].reporte_id);
    const reporteBloqueado = await client.query<{ id: number; visibilidad: string | null }>(
      `SELECT id, visibilidad FROM reportes WHERE id = $1 FOR UPDATE`,
      [reporteId],
    );
    if (reporteBloqueado.rows[0]?.visibilidad === 'desactivado') {
      throw errorConEstado('No se puede resolver un reclamo de un reporte desactivado', 409);
    }
    const bloqueados = await client.query<FilaReclamo>(
      `SELECT id, reporte_id, usuario_id, COALESCE(estado, 'pendiente') AS estado
       FROM reclamos
       WHERE reporte_id = $1
       ORDER BY id ASC
       FOR UPDATE`,
      [reporteId],
    );
    const actual = bloqueados.rows.find((fila) => Number(fila.id) === reclamoId);
    if (!actual) throw errorConEstado('Reclamo no encontrado', 404);
    const estadoAnterior = estadoNormalizado(actual.estado);
    if (estadoAnterior === estadoNuevo) {
      const reclamo = await consultarProyeccionAdministrativa(client, reclamoId);
      await cerrarTransaccionSinCambios(client);
      transaccionAbierta = false;
      return { reclamo, cambiado: false as const };
    }
    const transicionPermitida =
      estadoAnterior === 'pendiente' &&
      (estadoNuevo === 'aprobado' || estadoNuevo === 'rechazado');
    if (!transicionPermitida) {
      throw errorConEstado('Transición de reclamo en conflicto', 409);
    }
    await client.query(
      `UPDATE reclamos
       SET estado = $1, fecha_actualizacion = CURRENT_TIMESTAMP
       WHERE id = $2`,
      [estadoNuevo, reclamoId],
    );
    await client.query(
      `INSERT INTO registro_administradores
         (administrador_id, accion, tabla_destino, id_destino, detalles)
       VALUES ($1, 'resolucion_reclamo', 'reclamos', $2, $3)`,
      [
        administradorId,
        reclamoId,
        JSON.stringify({
          reporte_id: reporteId,
          usuario_id: Number(actual.usuario_id),
          estado_anterior: estadoAnterior,
          estado_nuevo: estadoNuevo,
        }),
      ],
    );
    await crearNotificacionReclamo(client, {
      usuarioId: Number(actual.usuario_id),
      reporteId,
      resultado: estadoNuevo,
    });
    const reclamo = await consultarProyeccionAdministrativa(client, reclamoId);
    await client.query('COMMIT');
    transaccionAbierta = false;
    return { reclamo, cambiado: true as const };
  } catch (error) {
    if (transaccionAbierta) {
      try {
        await client.query('ROLLBACK');
      } catch (_errorRollback: unknown) {
        // Se conserva el error original.
      }
    }
    if ((error as { code?: string }).code === '23505') {
      throw errorConEstado('Ya existe un reclamo aprobado para el reporte', 409);
    }
    throw error;
  } finally {
    client.release();
  }
}

async function cerrarReclamosPendientes(
  acceso: AccesoSql,
  {
    reporteId,
    administradorId,
    estado,
  }: ParametrosCierreReclamos,
): Promise<number> {
  const resultado = await acceso.query<{ id: number; usuario_id: number }>(
    `UPDATE reclamos
     SET estado = $1, fecha_actualizacion = CURRENT_TIMESTAMP
     WHERE reporte_id = $2
       AND COALESCE(estado, 'pendiente') = 'pendiente'
     RETURNING id, usuario_id`,
    [estado, reporteId],
  );
  const afectados = resultado.rows;
  if (afectados.length === 0) return 0;

  for (const reclamo of afectados) {
    await crearNotificacionReclamo(acceso, {
      usuarioId: Number(reclamo.usuario_id),
      reporteId,
      resultado: estado === 'rechazado' ? 'auto_rechazado' : 'auto_cancelado',
    });
  }
  await acceso.query(
    `INSERT INTO registro_administradores
       (administrador_id, accion, tabla_destino, id_destino, detalles)
     VALUES ($1, 'cierre_reclamos_pendientes', 'reportes', $2, $3)`,
    [
      administradorId,
      reporteId,
      JSON.stringify({ estado_destino: estado, cantidad: afectados.length }),
    ],
  );
  return afectados.length;
}

export {
  crearReclamo,
  cerrarReclamosPendientes,
  listarReclamosAdministrativos,
  obtenerReclamoPropio,
  resolverReclamo,
  validarCuerpoResolucion,
  validarCuerpoVacio,
};
