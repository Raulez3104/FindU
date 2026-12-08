import type { Request } from 'express';
import type { PoolClient } from 'pg';

import pool = require('../config/database');
import * as contrato from './reportContract';
import {
  expirarCoincidenciasPendientes,
  programarProcesamientoReporte,
} from './matchingService';
import type { OpcionesProcesamientoReporte } from './matchingService';
import type {
  ActorAutenticado,
  AltaReporteResuelta,
  AutorReporte,
  DatosAltaReporte,
  EstadoPresentado,
  EstadoReporte,
  FilaConteoEstado,
  FilaEstadoReporte,
  FilaId,
  FilaReporte,
  FilaSerieFecha,
  FilaSerieUbicacion,
  FilaTotalesReportes,
  RolAdministrativo,
  VisibilidadReporte,
} from '../types/modelos';

interface EntradaAltaReporte {
  readonly autor?: {
    readonly tipo?: unknown;
    readonly id?: unknown;
  } | null;
  readonly datos: unknown;
  readonly imagenPath: unknown;
}

interface OpcionesFecha {
  readonly hoy?: string;
  readonly programarProcesamiento?: (
    reporteId: number,
    opciones?: OpcionesProcesamientoReporte,
  ) => void;
}

interface CambioEstadoReporte {
  readonly reporteId?: unknown;
  readonly estado?: unknown;
  readonly administradorId?: unknown;
}

interface FilaActorAdministrativo {
  readonly id: number;
  readonly rol: RolAdministrativo | string | null;
}

function errorAlta(message: string): never {
  const error = new Error(message);
  error.status = 400;
  throw error;
}

const enteroAlta = contrato.validarIdAlta;
const textoAlta = contrato.textoObligatorio;

// Preparación de T3: solo valida y consulta; no inserta reportes ni historial.
// El autor interno no es una credencial y no se expone por HTTP.
async function resolverAlta(
  { autor, datos, imagenPath }: EntradaAltaReporte,
  opciones: OpcionesFecha = {},
): Promise<AltaReporteResuelta> {
  const entrada: DatosAltaReporte = contrato.normalizarEntrada(datos);
  if (!autor || (autor.tipo !== 'usuario' && autor.tipo !== 'admin')) {
    errorAlta('Se requiere un actor autenticado válido');
  }
  const autorResuelto: AutorReporte = {
    tipo: autor.tipo,
    id: enteroAlta(autor.id, 'autor.id'),
  };
  const tipoEstado = contrato.resolverTipoEstado(entrada, autorResuelto);
  const titulo = textoAlta(entrada.titulo, 'titulo', 255);
  const descripcion = textoAlta(entrada.descripcion, 'descripcion');
  const contacto = textoAlta(entrada.contacto, 'contacto', 255);
  const categoriaId = enteroAlta(entrada.categoria_id, 'categoria_id');
  const fecha = contrato.validarFechaIncidente(entrada.fecha_incidente, opciones);
  const imagen = textoAlta(imagenPath, 'fotografía');
  const forma = contrato.resolverFormaUbicacion(entrada);

  const tablaAutor = autorResuelto.tipo === 'admin' ? 'administradores' : 'usuarios';
  const existente = await pool.query<FilaId>(`SELECT id FROM ${tablaAutor} WHERE id = $1`, [autorResuelto.id]);
  if (existente.rows.length === 0) errorAlta('El autor no existe');
  const categoria = await pool.query<FilaId>('SELECT id FROM categorias WHERE id = $1 AND activo = TRUE', [categoriaId]);
  if (categoria.rows.length === 0) errorAlta('La categoría no existe o está inactiva');

  let ubicacion: { ubicacion_id: number | null; ubicacion_otro: string | null };
  if (forma.forma === 'id') {
    const resultado = await pool.query<FilaId>(
      'SELECT id FROM ubicaciones WHERE id = $1 AND TRIM(campus) = $2 AND activo = TRUE',
      [forma.ubicacion_id, forma.campus.trim()],
    );
    if (resultado.rows.length === 0) errorAlta('La ubicación no existe, está inactiva o no pertenece al campus');
    ubicacion = { ubicacion_id: resultado.rows[0].id, ubicacion_otro: null };
  } else {
    const campusActivo = await pool.query(
      'SELECT 1 FROM ubicaciones WHERE TRIM(campus) = $1 AND activo = TRUE LIMIT 1',
      [forma.campus.trim()],
    );
    if (campusActivo.rows.length === 0) {
      errorAlta('El campus no existe o no tiene ubicaciones activas');
    }
    ubicacion = { ubicacion_id: null, ubicacion_otro: forma.ubicacion_otro };
  }
  return {
    autor: autorResuelto, titulo, descripcion, contacto, categoria_id: categoriaId,
    fecha_incidente: fecha, campus: forma.campus, ...ubicacion, ...tipoEstado, imagen,
  };
}

function buildImageUrl(
  req: Pick<Request, 'get' | 'protocol'>,
  filename: string | null | undefined,
) {
  if (!filename) return null;
  const host = req.get('host');
  const proto = req.protocol || 'http';
  return `${proto}://${host}/uploads/${filename}`;
}

async function conTransaccion<T>(
  ejecutar: (client: PoolClient) => Promise<T>,
): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const resultado = await ejecutar(client);
    await client.query('COMMIT');
    return resultado;
  } catch (error: unknown) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

async function crearReporte(
  entrada: EntradaAltaReporte,
  opciones: OpcionesFecha = {},
) {
  const alta = await resolverAlta(entrada, opciones);
  const resultadoCreado = await conTransaccion(async (client) => {
    const resultado = await client.query<FilaId>(`
      INSERT INTO reportes (usuario_id, administrador_id, titulo, descripcion, categoria_id,
        campus, ubicacion_id, ubicacion_otro, contacto, tipo_reporte, estado, imagen,
        fecha_incidente, visibilidad)
      VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
      RETURNING id
    `, [
      alta.autor.tipo === 'usuario' ? alta.autor.id : null,
      alta.autor.tipo === 'admin' ? alta.autor.id : null,
      alta.titulo, alta.descripcion, alta.categoria_id, alta.campus,
      alta.ubicacion_id, alta.ubicacion_otro, alta.contacto, alta.tipo_reporte,
       alta.estado, alta.imagen, alta.fecha_incidente, 'activo',
    ]);
    const id = resultado.rows[0].id;
    await client.query(`
      INSERT INTO historial (reporte_id, accion, valor_anterior, valor_nuevo, realizado_por, tipo_realizado_por)
      VALUES ($1, 'creacion', NULL, $2, $3, $4)
    `, [id, alta.estado, alta.autor.id, alta.autor.tipo]);

    if (alta.autor.tipo === 'admin') {
      await client.query(`
        INSERT INTO registro_administradores (administrador_id, accion, tabla_destino, id_destino, detalles)
        VALUES ($1, 'creacion_reporte_administrativo', 'reportes', $2, NULL)
      `, [alta.autor.id, id]);
    }

    return { id, imagen: alta.imagen };
  });
  const programarProcesamiento =
    opciones.programarProcesamiento ?? programarProcesamientoReporte;
  programarProcesamiento(resultadoCreado.id);
  return resultadoCreado;
}

const columnasPublicas = `
  SELECT r.id, r.usuario_id, r.administrador_id,
    CASE WHEN r.administrador_id IS NOT NULL THEN 'admin' ELSE 'usuario' END AS tipo_autor,
    r.titulo, r.descripcion,
    r.categoria_id, c.nombre AS categoria_nombre,
    TO_CHAR(r.fecha_incidente, 'YYYY-MM-DD') AS fecha_incidente,
     TO_CHAR(r.fecha_creacion AT TIME ZONE 'America/La_Paz', 'YYYY-MM-DD HH24:MI') AS fecha,
    r.campus, r.ubicacion_id, b.nombre AS ubicacion_nombre, r.ubicacion_otro,
    r.imagen, r.tipo_reporte, r.estado, r.activo
`;
const columnasPrivadas = `
  SELECT r.id, r.usuario_id, r.administrador_id,
    CASE WHEN r.administrador_id IS NOT NULL THEN 'admin' ELSE 'usuario' END AS tipo_autor,
    u.nombre AS usuario_nombre, u.correo AS usuario_correo,
    a.nombre AS administrador_nombre, r.titulo, r.descripcion, r.contacto,
    r.categoria_id, c.nombre AS categoria_nombre,
    TO_CHAR(r.fecha_incidente, 'YYYY-MM-DD') AS fecha_incidente,
     TO_CHAR(r.fecha_creacion AT TIME ZONE 'America/La_Paz', 'YYYY-MM-DD HH24:MI') AS fecha,
    r.campus, r.ubicacion_id, b.nombre AS ubicacion_nombre, r.ubicacion_otro,
    r.imagen, r.tipo_reporte, r.estado, r.activo, r.visibilidad
`;
const desdeReporte = `
  FROM reportes r
  LEFT JOIN usuarios u ON r.usuario_id = u.id
  LEFT JOIN administradores a ON r.administrador_id = a.id
  LEFT JOIN categorias c ON r.categoria_id = c.id
  LEFT JOIN ubicaciones b ON r.ubicacion_id = b.id
`;

async function consultarReportes(
  filtro: string,
  valores: unknown[] = [],
  privada = false,
) {
  const columnas = privada ? columnasPrivadas : columnasPublicas;
  const result = await pool.query<FilaReporte>(`${columnas} ${desdeReporte} ${filtro}`, valores);
  return result.rows.map((reporte) => ({
    ...reporte, estado: contrato.presentarEstado(reporte.estado),
  }));
}

async function obtenerTodosLosReportes() {
  return consultarReportes('WHERE r.activo = TRUE ORDER BY r.fecha_creacion DESC');
}

async function obtenerReportesAdministrativos() {
  return consultarReportes('ORDER BY r.fecha_creacion DESC', [], true);
}

function validarIdUsuarioRuta(valor: unknown) {
  if (typeof valor !== 'string' || !/^[1-9]\d*$/.test(valor)) {
    throw Object.assign(new Error('Identificador de usuario inválido'), { status: 400 });
  }
  const id = Number(valor);
  if (!Number.isSafeInteger(id) || id > 2147483647) {
    throw Object.assign(new Error('Identificador de usuario inválido'), { status: 400 });
  }
  return id;
}

async function obtenerReportesPorUsuario(
  usuarioIdSolicitado: unknown,
  usuarioIdAutenticado: number,
) {
  const idSolicitado = validarIdUsuarioRuta(usuarioIdSolicitado);
  if (idSolicitado !== usuarioIdAutenticado) {
    throw Object.assign(
      new Error('No puede consultar reportes de otro usuario'),
      { status: 403 },
    );
  }
  return consultarReportes(
    'WHERE r.usuario_id = $1 ORDER BY r.fecha_creacion DESC',
    [usuarioIdAutenticado],
    true,
  );
}

async function obtenerPorId(id: unknown) {
  if (!/^\d+$/.test(String(id)) || !Number.isSafeInteger(Number(id)) || Number(id) <= 0) return undefined;
  const reportes = await consultarReportes(
    "WHERE r.id = $1 AND r.visibilidad IS DISTINCT FROM 'desactivado'",
    [id],
  );
  return reportes[0];
}

async function obtenerPorIdAdministrativo(id: unknown) {
  if (!/^\d+$/.test(String(id)) || !Number.isSafeInteger(Number(id)) || Number(id) <= 0) return undefined;
  const reportes = await consultarReportes('WHERE r.id = $1', [id], true);
  return reportes[0];
}

interface EntradaCambioVisibilidad {
  readonly reporteId: unknown;
  readonly actorId: unknown;
  readonly accion: 'desactivar' | 'reactivar';
}

async function cambiarVisibilidadPropia({
  reporteId,
  actorId,
  accion,
}: EntradaCambioVisibilidad) {
  if (!/^\d+$/.test(String(reporteId)) || !/^\d+$/.test(String(actorId))) {
    throw Object.assign(new Error('Reporte no encontrado'), { status: 404 });
  }
  const id = Number(reporteId);
  const usuarioId = Number(actorId);
  const resultado = await conTransaccion(async (client) => {
    const bloqueado = await client.query<{
      id: number;
      usuario_id: number | null;
      estado: EstadoReporte;
      activo: boolean | null;
      visibilidad: VisibilidadReporte | null;
    }>(
     `SELECT id, usuario_id, estado, activo, visibilidad, visibilidad_previa_archivo
       FROM reportes WHERE id = $1 FOR UPDATE`,
      [id],
    );
    const reporte = bloqueado.rows[0];
    if (!reporte) throw Object.assign(new Error('Reporte no encontrado'), { status: 404 });
    if (reporte.usuario_id !== usuarioId) {
      throw Object.assign(new Error('No puede operar sobre este reporte'), { status: 403 });
    }
    const visibilidad = reporte.visibilidad ??
      (reporte.activo === false ? 'archivado' : 'activo');
    const decision = contrato.decidirTransicionVisibilidadEstudiante({
      accion,
      visibilidad,
      estado: reporte.estado,
      propietarioId: reporte.usuario_id,
      actorId: usuarioId,
    });
    if (decision.tipo === 'error') {
      throw Object.assign(
        new Error(accion === 'reactivar'
          ? 'El reporte no puede ser reactivado'
          : 'El reporte no puede ser desactivado'),
        { status: decision.status },
      );
    }
    if (decision.tipo === 'sin_efecto') return decision;

    await client.query(
      `UPDATE reportes SET activo = $1, visibilidad = $2 WHERE id = $3`,
      [decision.activo, decision.visibilidad, id],
    );
    await client.query(
      `INSERT INTO historial
       (reporte_id, accion, valor_anterior, valor_nuevo, realizado_por, tipo_realizado_por)
       VALUES ($1, $2, $3, $4, $5, 'usuario')`,
      [id, accion, visibilidad, decision.visibilidad, usuarioId],
    );
    if (accion === 'desactivar') {
      await expirarCoincidenciasPendientes(id, client);
    }
    return { tipo: 'mutacion' as const, cambiado: true, id, visibilidad: decision.visibilidad, activo: decision.activo };
  });

  if (resultado.tipo === 'mutacion' && accion === 'reactivar') {
    programarProcesamientoReporte(id, { reutilizarEmbeddingExistente: true });
  }
  return resultado.tipo === 'sin_efecto'
    ? resultado
    : { cambiado: true, id, activo: resultado.activo, visibilidad: resultado.visibilidad };
}

async function obtenerCoincidencias(reporteId: number, actor: ActorAutenticado) {
  const origen = await pool.query<{ id: number; usuario_id: number | null }>(
    'SELECT id, usuario_id FROM reportes WHERE id = $1',
    [reporteId],
  );
  const reporte = origen.rows[0];
  if (!reporte) throw Object.assign(new Error('Reporte no encontrado'), { status: 404 });
  if (actor.ambito === 'estudiante' && reporte.usuario_id !== actor.id) {
    throw Object.assign(new Error('No puede consultar coincidencias de este reporte'), { status: 403 });
  }
  const resultado = await pool.query(
    `SELECT c.id, c.puntuacion_similitud, c.tipo_similitud, c.estado,
       jsonb_build_object(
         'id', relacionado.id,
         'usuario_id', relacionado.usuario_id,
         'administrador_id', relacionado.administrador_id,
         'tipo_autor', CASE WHEN relacionado.administrador_id IS NOT NULL THEN 'admin' ELSE 'usuario' END,
         'titulo', relacionado.titulo,
         'descripcion', relacionado.descripcion,
         'categoria_id', relacionado.categoria_id,
         'categoria_nombre', categoria.nombre,
         'fecha_incidente', TO_CHAR(relacionado.fecha_incidente, 'YYYY-MM-DD'),
         'fecha', TO_CHAR(relacionado.fecha_creacion, 'YYYY-MM-DD HH24:MI'),
         'campus', relacionado.campus,
         'ubicacion_id', relacionado.ubicacion_id,
         'ubicacion_nombre', ubicacion.nombre,
         'ubicacion_otro', relacionado.ubicacion_otro,
         'imagen', relacionado.imagen,
         'tipo_reporte', relacionado.tipo_reporte,
         'estado', relacionado.estado,
         'activo', relacionado.activo
       ) AS reporte_relacionado
     FROM coincidencias c
     JOIN reportes relacionado ON relacionado.id = CASE
       WHEN c.reporte_perdido_id = $1 THEN c.reporte_encontrado_id
       ELSE c.reporte_perdido_id END
     LEFT JOIN usuarios u ON u.id = relacionado.usuario_id
     LEFT JOIN administradores a ON a.id = relacionado.administrador_id
     LEFT JOIN categorias categoria ON categoria.id = relacionado.categoria_id
     LEFT JOIN ubicaciones ubicacion ON ubicacion.id = relacionado.ubicacion_id
     WHERE (c.reporte_perdido_id = $1 OR c.reporte_encontrado_id = $1)
       AND c.estado = 'pendiente'
       AND relacionado.activo = TRUE
     ORDER BY c.puntuacion_similitud DESC, c.id ASC`,
    [reporteId],
  );
  return {
    reporte_id: reporteId,
    aviso: 'Estas son posibles coincidencias; no confirman la propiedad del objeto.',
    coincidencias: resultado.rows,
  };
}

async function obtenerEstadisticas() {
  const byEstadoSql = `
    SELECT estado, COUNT(*) AS count
    FROM reportes
    GROUP BY estado
  `;

  const totalesSql = `
    SELECT
      COUNT(*) FILTER (WHERE activo = TRUE) AS activos,
      COUNT(*) FILTER (WHERE activo = FALSE) AS inactivos,
      COUNT(*) AS total
    FROM reportes
  `;

  const porFechaSql = `
    SELECT TO_CHAR(fecha_creacion, 'YYYY-MM-DD') AS fecha, COUNT(*) AS count
    FROM reportes
    GROUP BY TO_CHAR(fecha_creacion, 'YYYY-MM-DD')
    ORDER BY fecha ASC
  `;

  const porUbicacionSql = `
    SELECT r.campus, b.nombre AS ubicacion, COUNT(*) AS count
    FROM reportes r
    JOIN ubicaciones b ON r.ubicacion_id = b.id
    GROUP BY r.campus, b.nombre
    ORDER BY r.campus, b.nombre
  `;

  // Secuenciales: también funcionan sobre un único cliente transaccional.
  const estadoResult = await pool.query<FilaConteoEstado>(byEstadoSql);
  const totalesResult = await pool.query<FilaTotalesReportes>(totalesSql);
  const fechaResult = await pool.query<FilaSerieFecha>(porFechaSql);
  const ubicacionResult = await pool.query<FilaSerieUbicacion>(porUbicacionSql);
  return contrato.formatearEstadisticas({
    totales: totalesResult.rows[0],
    porEstado: estadoResult.rows,
    seriesFechas: fechaResult.rows,
    seriesUbicaciones: ubicacionResult.rows,
  });
}

// Capacidad interna: el ID recibido no acredita identidad y nunca se toma de HTTP.
async function cambiarEstadoReporte({
  reporteId,
  estado,
  administradorId,
}: CambioEstadoReporte = {}) {
  const denegar = (): never => { throw Object.assign(new Error('Se requiere personal de servicios'), { status: 403 }); };
  if (!/^\d+$/.test(String(administradorId)) || !Number.isSafeInteger(Number(administradorId)) || Number(administradorId) <= 0) denegar();
  const actor = await pool.query<FilaActorAdministrativo>('SELECT id, rol FROM administradores WHERE id = $1', [administradorId]);
  if (actor.rows[0]?.rol !== 'personal_servicios') denegar();
  if (!/^\d+$/.test(String(reporteId)) || !Number.isSafeInteger(Number(reporteId)) || Number(reporteId) <= 0) {
    throw Object.assign(new Error('Reporte no encontrado'), { status: 404 });
  }
  return conTransaccion(async (client) => {
    const resultado = await client.query<FilaEstadoReporte>('SELECT id, tipo_reporte, estado FROM reportes WHERE id = $1 FOR UPDATE', [reporteId]);
    const reporte = resultado.rows[0];
    if (!reporte) throw Object.assign(new Error('Reporte no encontrado'), { status: 404 });
    if (estado === reporte.estado) return { cambiado: false, estado: contrato.presentarEstado(reporte.estado) };
    if (!contrato.esTransicionValida(reporte.tipo_reporte, reporte.estado, estado)) errorAlta('Transición de estado no permitida');
    await client.query('UPDATE reportes SET estado = $1 WHERE id = $2', [estado, reporte.id]);
    await client.query(`
      INSERT INTO historial (reporte_id, accion, valor_anterior, valor_nuevo, realizado_por, tipo_realizado_por)
      VALUES ($1, 'cambio_estado', $2, $3, $4, 'admin')
    `, [reporte.id, reporte.estado, estado, actor.rows[0].id]);
    return { cambiado: true, id: reporte.id, estado: contrato.presentarEstado(estado) };
  });
}

async function actualizarActivoReporte(id: unknown, activo: unknown) {
  const esActivo = activo === true;
  const visibilidad = esActivo ? 'activo' : 'archivado';
  const query = 'UPDATE reportes SET activo = $1, visibilidad = $2 WHERE id = $3 RETURNING id';
  const result = await pool.query<FilaId>(query, [esActivo, visibilidad, id]);
  if (result.rowCount === 0) throw { notFound: true };
  return { id, activo };
}

export {
  resolverAlta,
  buildImageUrl,
  crearReporte,
  obtenerTodosLosReportes,
  obtenerReportesAdministrativos,
  obtenerReportesPorUsuario,
  obtenerPorId,
  obtenerPorIdAdministrativo,
  obtenerCoincidencias,
  cambiarVisibilidadPropia,
  obtenerEstadisticas,
  cambiarEstadoReporte,
  actualizarActivoReporte,
};
