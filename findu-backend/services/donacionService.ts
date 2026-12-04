import type { PoolClient } from 'pg';

import pool = require('../config/database');
import { cerrarReclamosPendientes } from './reclamoService';
import { expirarCoincidenciasPendientes } from './matchingService';
import type {
  DetalleProcesoDonacion,
  ElegibleDonacion,
  PayloadDonacion,
  ProcesoDonacion,
} from '../types/modelos';

const ID_MAXIMO = 2147483647;
const CLAVES_PAYLOAD = new Set([
  'destinatario',
  'fecha_entrega',
  'reporte_ids',
  'idempotencia_clave',
]);
const FECHA_YYYY_MM_DD = /^\d{4}-\d{2}-\d{2}$/;

function errorConEstado(mensaje: string, status: number) {
  return Object.assign(new Error(mensaje), { status });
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

function fechaValida(valor: unknown): valor is string {
  if (typeof valor !== 'string' || !FECHA_YYYY_MM_DD.test(valor)) return false;
  const [año, mes, dia] = valor.split('-').map(Number);
  const fecha = new Date(Date.UTC(año, mes - 1, dia));
  return (
    fecha.getUTCFullYear() === año &&
    fecha.getUTCMonth() === mes - 1 &&
    fecha.getUTCDate() === dia
  );
}

function validarClave(valor: unknown): string {
  if (typeof valor !== 'string' || valor.trim() === '' || valor.length > 64) {
    throw errorConEstado('idempotencia_clave inválida', 400);
  }
  return valor;
}

export function normalizarPayloadDonacion(cuerpo: unknown): PayloadDonacion {
  if (
    cuerpo === null ||
    typeof cuerpo !== 'object' ||
    Array.isArray(cuerpo)
  ) {
    throw errorConEstado('Datos de donación inválidos', 400);
  }
  const datos = cuerpo as Record<string, unknown>;
  if (
    Object.keys(datos).some((clave) => !CLAVES_PAYLOAD.has(clave)) ||
    Object.keys(datos).length !== CLAVES_PAYLOAD.size
  ) {
    throw errorConEstado('Datos de donación inválidos', 400);
  }
  if (typeof datos.destinatario !== 'string') {
    throw errorConEstado('destinatario inválido', 400);
  }
  const destinatario = datos.destinatario.trim();
  if (destinatario.length === 0 || destinatario.length > 255) {
    throw errorConEstado('destinatario inválido', 400);
  }
  if (!fechaValida(datos.fecha_entrega)) {
    throw errorConEstado('fecha_entrega inválida', 400);
  }
  if (!Array.isArray(datos.reporte_ids) || datos.reporte_ids.length === 0) {
    throw errorConEstado('reporte_ids inválidos', 400);
  }
  const ids = datos.reporte_ids.map(enteroPositivo);
  if (ids.some((id) => id === null)) {
    throw errorConEstado('reporte_ids inválidos', 400);
  }
  const reporteIds = [...new Set(ids as number[])].sort((a, b) => a - b);
  if (reporteIds.length !== ids.length) {
    throw errorConEstado('reporte_ids duplicados', 400);
  }
  return {
    destinatario,
    fecha_entrega: datos.fecha_entrega,
    reporte_ids: reporteIds,
    idempotencia_clave: validarClave(datos.idempotencia_clave),
  };
}

export function validarPeriodoDonacion(desde: unknown, hasta: unknown) {
  if (
    typeof desde !== 'string' ||
    typeof hasta !== 'string' ||
    !fechaValida(desde) ||
    !fechaValida(hasta) ||
    desde > hasta
  ) {
    throw errorConEstado('Periodo de donación inválido', 400);
  }
  return { desde, hasta };
}

function fechaTexto(valor: unknown): string {
  if (valor instanceof Date) return valor.toISOString().slice(0, 10);
  return String(valor);
}

function fechaIso(valor: unknown): string {
  return new Date(valor as string | number | Date).toISOString();
}

function proyectarProceso(fila: Record<string, unknown>): ProcesoDonacion {
  return {
    id: Number(fila.id),
    destinatario: String(fila.destinatario),
    fecha_entrega: fechaTexto(fila.fecha_entrega),
    fecha_creacion: fechaIso(fila.fecha_creacion),
    responsable_nombre: String(fila.responsable_nombre ?? ''),
    cantidad_objetos: Number(fila.cantidad_objetos ?? 0),
  };
}

async function obtenerProcesoPorClave(
  acceso: Pick<PoolClient, 'query'>,
  clave: string,
) {
  return acceso.query(
    `SELECT p.id, p.administrador_id, p.destinatario, p.fecha_entrega,
            p.fecha_creacion, a.nombre AS responsable_nombre,
            COUNT(pdr.reporte_id)::integer AS cantidad_objetos
       FROM procesos_donacion p
       JOIN administradores a ON a.id = p.administrador_id
       LEFT JOIN proceso_donacion_reportes pdr ON pdr.proceso_id = p.id
      WHERE p.idempotencia_clave = $1
      GROUP BY p.id, a.nombre`,
    [clave],
  );
}

async function cargarIdsProceso(
  acceso: Pick<PoolClient, 'query'>,
  procesoId: number,
) {
  const resultado = await acceso.query(
    `SELECT reporte_id
       FROM proceso_donacion_reportes
      WHERE proceso_id = $1
      ORDER BY reporte_id ASC`,
    [procesoId],
  );
  return resultado.rows.map((fila) => Number(fila.reporte_id));
}

async function respuestaIdempotente(
  acceso: Pick<PoolClient, 'query'>,
  payload: PayloadDonacion,
) {
  const resultado = await obtenerProcesoPorClave(acceso, payload.idempotencia_clave);
  const fila = resultado.rows[0];
  if (!fila) return null;
  const ids = await cargarIdsProceso(acceso, Number(fila.id));
  const mismaCarga =
    String(fila.destinatario).trim() === payload.destinatario &&
    fechaTexto(fila.fecha_entrega) === payload.fecha_entrega &&
    ids.join(',') === payload.reporte_ids.join(',');
  if (!mismaCarga) {
    throw errorConEstado('La clave de idempotencia ya fue usada con otro payload', 409);
  }
  return { cambiado: false as const, proceso: proyectarProceso(fila) };
}

async function finalizarRollback(client: PoolClient) {
  try {
    await client.query('ROLLBACK');
  } catch (_errorRollback: unknown) {
    // El error original es el resultado relevante.
  }
}

export async function crearProcesoDonacion(
  actor: { readonly id: number },
  cuerpo: unknown,
) {
  const payload = normalizarPayloadDonacion(cuerpo);
  const client = await pool.connect();
  let transaccionAbierta = false;
  try {
    await client.query('BEGIN');
    transaccionAbierta = true;
    const idempotente = await respuestaIdempotente(client, payload);
    if (idempotente) {
      await finalizarRollback(client);
      transaccionAbierta = false;
      return idempotente;
    }

    const reportesResultado = await client.query(
      `SELECT r.id, r.tipo_reporte, r.estado, r.activo, r.visibilidad,
              EXISTS (
                SELECT 1 FROM reclamos ra
                 WHERE ra.reporte_id = r.id
                   AND COALESCE(ra.estado, 'pendiente') = 'aprobado'
              ) AS reclamo_aprobado
         FROM reportes r
        WHERE r.id = ANY($1::int[])
        ORDER BY r.id ASC
        FOR UPDATE`,
      [payload.reporte_ids],
    );
    const idsEncontrados = new Set(
      reportesResultado.rows.map((fila) => Number(fila.id)),
    );
    const idsInexistentes = payload.reporte_ids.filter((id) => !idsEncontrados.has(id));
    if (idsInexistentes.length > 0) {
      throw errorConEstado(
        `Reportes no encontrados: ${idsInexistentes.map((id) => `#${id}`).join(', ')}`,
        404,
      );
    }

    const reclamosResultado = await client.query(
      `SELECT id, reporte_id, usuario_id, COALESCE(estado, 'pendiente') AS estado
         FROM reclamos
        WHERE reporte_id = ANY($1::int[])
        ORDER BY id ASC
        FOR UPDATE`,
      [payload.reporte_ids],
    );
    await client.query(
      `SELECT id, reporte_perdido_id, reporte_encontrado_id, estado
         FROM coincidencias
        WHERE reporte_perdido_id = ANY($1::int[])
           OR reporte_encontrado_id = ANY($1::int[])
        ORDER BY id ASC
        FOR UPDATE`,
      [payload.reporte_ids],
    );

    const idsNoElegibles = reportesResultado.rows
      .filter(
        (fila) =>
          fila.tipo_reporte !== 'encontrado' ||
          fila.estado !== 'en_servicios' ||
          fila.activo !== true ||
          fila.visibilidad !== 'activo' ||
          fila.reclamo_aprobado === true ||
          reclamosResultado.rows.some(
            (reclamo) =>
              Number(reclamo.reporte_id) === Number(fila.id) &&
              reclamo.estado === 'aprobado',
          ),
      )
      .map((fila) => Number(fila.id))
      .sort((a, b) => a - b);
    if (idsNoElegibles.length > 0) {
      throw errorConEstado(
        `Reportes no elegibles: ${idsNoElegibles.map((id) => `#${id}`).join(', ')}`,
        409,
      );
    }

    const procesoResultado = await client.query(
      `INSERT INTO procesos_donacion
         (administrador_id, destinatario, fecha_entrega, idempotencia_clave)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (idempotencia_clave) DO NOTHING
       RETURNING id`,
      [actor.id, payload.destinatario, payload.fecha_entrega, payload.idempotencia_clave],
    );
    if (procesoResultado.rows.length === 0) {
      await finalizarRollback(client);
      transaccionAbierta = false;
      const repetido = await respuestaIdempotente(pool, payload);
      if (repetido) return repetido;
      throw errorConEstado('No se pudo resolver la idempotencia', 409);
    }
    const procesoId = Number(procesoResultado.rows[0].id);

    await client.query(
      `INSERT INTO proceso_donacion_reportes (proceso_id, reporte_id)
       SELECT $1, UNNEST($2::int[])`,
      [procesoId, payload.reporte_ids],
    );
    await client.query(
      `UPDATE reportes
          SET estado = 'donado'
        WHERE id = ANY($1::int[])`,
      [payload.reporte_ids],
    );
    for (const reporteId of payload.reporte_ids) {
      await cerrarReclamosPendientes(client, {
        reporteId,
        administradorId: actor.id,
        estado: 'rechazado',
      });
      await expirarCoincidenciasPendientes(reporteId, client);
      await client.query(
        `INSERT INTO historial
           (reporte_id, accion, valor_anterior, valor_nuevo, realizado_por, tipo_realizado_por)
         VALUES ($1, 'donacion', 'en_servicios', 'donado', $2, 'admin')`,
        [reporteId, actor.id],
      );
      await client.query(
        `INSERT INTO registro_administradores
           (administrador_id, accion, tabla_destino, id_destino, detalles)
         VALUES ($1, 'donacion_reporte', 'reportes', $2, $3)`,
        [
          actor.id,
          reporteId,
          JSON.stringify({
            proceso_id: procesoId,
            destinatario: payload.destinatario,
            fecha_entrega: payload.fecha_entrega,
          }),
        ],
      );
    }
    const proceso = await obtenerProcesoPorClave(client, payload.idempotencia_clave);
    await client.query('COMMIT');
    transaccionAbierta = false;
    return {
      cambiado: true as const,
      proceso: proyectarProceso(proceso.rows[0]),
    };
  } catch (error) {
    if (transaccionAbierta) await finalizarRollback(client);
    throw error;
  } finally {
    client.release();
  }
}

export async function listarElegiblesDonacion(): Promise<ElegibleDonacion[]> {
  const resultado = await pool.query(
    `SELECT r.id, r.titulo, c.nombre AS categoria, COALESCE(u.nombre, r.ubicacion_otro) AS ubicacion,
            r.campus, r.fecha_incidente, r.imagen,
            COUNT(*) FILTER (WHERE COALESCE(rl.estado, 'pendiente') = 'pendiente')::integer
              AS reclamos_pendientes
       FROM reportes r
       LEFT JOIN categorias c ON c.id = r.categoria_id
       LEFT JOIN ubicaciones u ON u.id = r.ubicacion_id AND u.campus = r.campus
       LEFT JOIN reclamos rl ON rl.reporte_id = r.id
      WHERE r.tipo_reporte = 'encontrado'
        AND r.estado = 'en_servicios'
        AND r.activo = TRUE
        AND r.visibilidad = 'activo'
        AND NOT EXISTS (
          SELECT 1 FROM reclamos ra
           WHERE ra.reporte_id = r.id AND COALESCE(ra.estado, 'pendiente') = 'aprobado'
        )
        AND NOT EXISTS (
          SELECT 1 FROM proceso_donacion_reportes pdr WHERE pdr.reporte_id = r.id
        )
      GROUP BY r.id, c.nombre, u.nombre`,
  );
  return resultado.rows.map((fila) => ({
    id: Number(fila.id),
    titulo: String(fila.titulo),
    categoria: fila.categoria === null ? null : String(fila.categoria),
    ubicacion: fila.ubicacion === null ? null : String(fila.ubicacion),
    campus: fila.campus === null ? null : String(fila.campus),
    fecha_incidente: fechaTexto(fila.fecha_incidente),
    imagen: fila.imagen === null ? null : String(fila.imagen),
    reclamos_pendientes: Number(fila.reclamos_pendientes ?? 0),
  }));
}

export async function listarProcesosDonacion(
  desde?: unknown,
  hasta?: unknown,
): Promise<ProcesoDonacion[]> {
  if ((desde === undefined) !== (hasta === undefined)) {
    throw errorConEstado('Periodo de donación inválido', 400);
  }
  const periodo = desde === undefined ? null : validarPeriodoDonacion(desde, hasta);
  const resultado = await pool.query(
    `SELECT p.id, p.destinatario, p.fecha_entrega, p.fecha_creacion,
            a.nombre AS responsable_nombre,
            COUNT(pdr.reporte_id)::integer AS cantidad_objetos
       FROM procesos_donacion p
       JOIN administradores a ON a.id = p.administrador_id
       LEFT JOIN proceso_donacion_reportes pdr ON pdr.proceso_id = p.id
      WHERE ($1::date IS NULL OR p.fecha_entrega >= $1::date)
        AND ($2::date IS NULL OR p.fecha_entrega <= $2::date)
      GROUP BY p.id, a.nombre
      ORDER BY p.fecha_entrega DESC, p.id DESC`,
    [periodo?.desde ?? null, periodo?.hasta ?? null],
  );
  return resultado.rows.map(proyectarProceso);
}

export async function obtenerDetalleProcesoDonacion(idRecibido: unknown): Promise<DetalleProcesoDonacion | null> {
  const id = enteroPositivo(idRecibido);
  if (id === null) throw errorConEstado('Proceso inválido', 400);
  const procesoResultado = await pool.query(
    `SELECT p.id, p.destinatario, p.fecha_entrega, p.fecha_creacion,
            a.nombre AS responsable_nombre,
            COUNT(pdr.reporte_id)::integer AS cantidad_objetos
       FROM procesos_donacion p
       JOIN administradores a ON a.id = p.administrador_id
       LEFT JOIN proceso_donacion_reportes pdr ON pdr.proceso_id = p.id
      WHERE p.id = $1
      GROUP BY p.id, a.nombre`,
    [id],
  );
  if (procesoResultado.rows.length === 0) return null;
  const objetosResultado = await pool.query(
    `SELECT r.id, r.titulo, c.nombre AS categoria,
            COALESCE(u.nombre, r.ubicacion_otro) AS ubicacion,
            r.campus, r.fecha_incidente, r.imagen
       FROM proceso_donacion_reportes pdr
       JOIN reportes r ON r.id = pdr.reporte_id
       LEFT JOIN categorias c ON c.id = r.categoria_id
       LEFT JOIN ubicaciones u ON u.id = r.ubicacion_id AND u.campus = r.campus
      WHERE pdr.proceso_id = $1
      ORDER BY r.id ASC`,
    [id],
  );
  return {
    ...proyectarProceso(procesoResultado.rows[0]),
    objetos: objetosResultado.rows.map((fila) => ({
      id: Number(fila.id),
      titulo: String(fila.titulo),
      categoria: fila.categoria === null ? null : String(fila.categoria),
      ubicacion: fila.ubicacion === null ? null : String(fila.ubicacion),
      campus: fila.campus === null ? null : String(fila.campus),
      fecha_incidente: fechaTexto(fila.fecha_incidente),
      imagen: fila.imagen === null ? null : String(fila.imagen),
    })),
  };
}
