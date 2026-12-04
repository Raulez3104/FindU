import type { PoolClient } from 'pg';

import pool = require('../config/database');
import { cargarConfiguracionAi, type ConfiguracionAi } from '../config/ai';
import {
  construirTextoEmbedding,
  generarEmbedding,
  normalizarEmbeddingPersistido,
  persistirEmbedding,
} from './embeddingService';
import { crearNotificacionCoincidencia } from './notificationService';

interface ReporteProcesable {
  readonly id: number;
  readonly titulo: string;
  readonly descripcion: string;
  readonly categoria_nombre: string | null;
  readonly tipo_reporte: 'perdido' | 'encontrado';
  readonly activo: boolean;
  readonly visibilidad: string | null;
}

interface DependenciasProcesamiento {
  readonly generar?: typeof generarEmbedding;
  readonly advertir?: (mensaje: string) => void;
  readonly configuracion?: Readonly<ConfiguracionAi>;
  readonly reutilizarEmbeddingExistente?: boolean;
}

export interface OpcionesProcesamientoReporte {
  readonly reutilizarEmbeddingExistente?: boolean;
}

interface AccesoQuery {
  query(texto: string, valores?: unknown[]): Promise<{ rowCount?: number | null; rows: any[] }>;
}

export interface CandidataCoincidencia {
  readonly origenId: number;
  readonly candidatoId: number;
  readonly puntuacion: number;
}

const advertirPorDefecto = (mensaje: string) => console.warn(`[IA] ${mensaje}`);

function vectorPg(vector: readonly number[]): string {
  return `[${vector.join(',')}]`;
}

function esElegible(
  reporte: { tipo_reporte: string; estado: string; activo: boolean; visibilidad?: string | null },
): boolean {
  if (!reporte.activo || reporte.visibilidad === 'desactivado' || reporte.visibilidad === 'archivado') return false;
  return reporte.tipo_reporte === 'perdido'
    ? reporte.estado === 'perdido'
    : reporte.tipo_reporte === 'encontrado' &&
        (reporte.estado === 'encontrado' || reporte.estado === 'en_servicios');
}

export async function guardarCoincidenciaSegura(
  client: PoolClient,
  candidata: Readonly<CandidataCoincidencia>,
): Promise<0 | 1 | null> {
  const ids = [candidata.origenId, candidata.candidatoId].sort((a, b) => a - b);
  const bloqueados = await client.query(
     `SELECT id, usuario_id, tipo_reporte, estado, activo, visibilidad
     FROM reportes WHERE id = ANY($1::int[]) ORDER BY id FOR UPDATE`,
    [ids],
  );
  if (bloqueados.rows.length !== 2 || !bloqueados.rows.every(esElegible)) {
    return null;
  }
  const perdido = bloqueados.rows.find((fila) => fila.tipo_reporte === 'perdido');
  const encontrado = bloqueados.rows.find((fila) => fila.tipo_reporte === 'encontrado');
  if (!perdido || !encontrado) {
    return null;
  }
  const insercion = await client.query(
    `INSERT INTO coincidencias
       (reporte_perdido_id, reporte_encontrado_id, puntuacion_similitud, tipo_similitud, estado)
     VALUES ($1, $2, $3, 'texto', 'pendiente')
     ON CONFLICT (reporte_perdido_id, reporte_encontrado_id) DO NOTHING
     RETURNING id`,
    [perdido.id, encontrado.id, candidata.puntuacion],
  );
  if (insercion.rows.length > 0) {
    if (perdido.usuario_id !== null) {
      await crearNotificacionCoincidencia(client, {
        usuarioId: Number(perdido.usuario_id),
        reporteEncontradoId: encontrado.id,
        coincidenciaId: Number(insercion.rows[0].id),
      });
    }
    return 1;
  }
  await client.query(
    `UPDATE coincidencias
     SET puntuacion_similitud = $3,
         tipo_similitud = 'texto',
         fecha_actualizacion = CURRENT_TIMESTAMP
     WHERE reporte_perdido_id = $1
       AND reporte_encontrado_id = $2
       AND estado = 'pendiente'`,
    [perdido.id, encontrado.id, candidata.puntuacion],
  );
  return 0;
}

async function guardarCandidataConTransaccion(
  candidata: Readonly<CandidataCoincidencia>,
): Promise<void> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const insertadas = await guardarCoincidenciaSegura(client, candidata);
    await client.query(insertadas === null ? 'ROLLBACK' : 'COMMIT');
  } catch (error) {
    try {
      await client.query('ROLLBACK');
    } catch (_rollback) {
      // La excepción original es la relevante.
    }
    throw error;
  } finally {
    client.release();
  }
}

export async function procesarReporte(
  reporteId: number,
  {
    generar = generarEmbedding,
    advertir = advertirPorDefecto,
    configuracion = cargarConfiguracionAi(),
    reutilizarEmbeddingExistente = false,
  }: DependenciasProcesamiento = {},
): Promise<void> {
  if (!configuracion.habilitado) {
    advertir('Procesamiento omitido: GEMINI_API_KEY no configurada');
    return;
  }
  const resultado = await pool.query<ReporteProcesable>(
     `SELECT r.id, r.titulo, r.descripcion, r.tipo_reporte, r.activo, r.visibilidad,
             c.nombre AS categoria_nombre
     FROM reportes r
     LEFT JOIN categorias c ON c.id = r.categoria_id
      WHERE r.id = $1 AND r.activo = TRUE AND r.visibilidad = 'activo'`,
    [reporteId],
  );
  const reporte = resultado.rows[0];
  if (!reporte) return;
  const texto = construirTextoEmbedding({
    titulo: reporte.titulo,
    categoria: reporte.categoria_nombre,
    descripcion: reporte.descripcion,
  });
  if (!texto) {
    advertir(`Procesamiento omitido para reporte ${reporteId}: categoría sin etiqueta legible`);
    return;
  }
   let vector: number[] | null = null;
   if (reutilizarEmbeddingExistente) {
     const embeddingExistente = await pool.query<{
       incrustacion_texto: unknown;
     }>(
       `SELECT incrustacion_texto
        FROM reporte_embeddings
        WHERE reporte_id = $1
          AND modelo_utilizado = $2
          AND incrustacion_texto IS NOT NULL
          AND vector_dims(incrustacion_texto) = $3`,
       [reporteId, configuracion.modelo, configuracion.dimension],
     );
     vector = normalizarEmbeddingPersistido(
       embeddingExistente.rows[0]?.incrustacion_texto,
     );
   }
   if (vector === null) {
     vector = await generar(texto, { configuracion });
     await persistirEmbedding(reporteId, vector);
   }
  const estadoOrigen = reporte.tipo_reporte === 'perdido'
    ? "r.estado = 'perdido'"
    : "r.estado IN ('encontrado', 'en_servicios')";
  const tipoOpuesto = reporte.tipo_reporte === 'perdido' ? 'encontrado' : 'perdido';
  const estadoOpuesto = tipoOpuesto === 'perdido'
    ? "r.estado = 'perdido'"
    : "r.estado IN ('encontrado', 'en_servicios')";
  const candidatos = await pool.query<{ id: number; similitud: number | string }>(
    `SELECT r.id,
       1 - (e.incrustacion_texto <=> $2::vector) AS similitud
     FROM reportes r
     JOIN reporte_embeddings e ON e.reporte_id = r.id
     WHERE r.id <> $1
        AND r.activo = TRUE AND r.visibilidad = 'activo'
       AND r.tipo_reporte = $3
       AND ${estadoOpuesto}
       AND 1 - (e.incrustacion_texto <=> $2::vector) >= $4
       AND EXISTS (
         SELECT 1 FROM reportes origen
          WHERE origen.id = $1 AND origen.activo = TRUE
            AND origen.visibilidad = 'activo'
            AND ${estadoOrigen.replaceAll('r.', 'origen.')}
       )
     ORDER BY similitud DESC, r.id ASC`,
    [reporteId, vectorPg(vector), tipoOpuesto, configuracion.umbral],
  );
  for (const candidato of candidatos.rows) {
    await guardarCandidataConTransaccion({
      origenId: reporteId,
      candidatoId: candidato.id,
      puntuacion: Number(candidato.similitud),
    });
  }
}

export async function expirarCoincidenciasPendientes(
  reporteId: number,
  acceso: AccesoQuery,
): Promise<void> {
  await acceso.query(
    `UPDATE coincidencias
     SET estado = 'expirada', fecha_actualizacion = CURRENT_TIMESTAMP
     WHERE estado = 'pendiente'
       AND (reporte_perdido_id = $1 OR reporte_encontrado_id = $1)`,
    [reporteId],
  );
}

export function programarProcesamientoReporte(
  reporteId: number,
  opciones: OpcionesProcesamientoReporte = {},
  ejecutar: typeof procesarReporte = procesarReporte,
  advertir: (mensaje: string) => void = advertirPorDefecto,
): void {
  void Promise.resolve()
    .then(() => ejecutar(reporteId, opciones))
    .catch(() => advertir(`Falló el procesamiento semántico del reporte ${reporteId}`));
}
