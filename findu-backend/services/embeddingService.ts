import pool = require('../config/database');
import {
  cargarConfiguracionAi,
  DIMENSION_EMBEDDING,
  MODELO_EMBEDDING,
  type ConfiguracionAi,
} from '../config/ai';

interface CamposTextoEmbedding {
  readonly titulo: unknown;
  readonly categoria: unknown;
  readonly descripcion: unknown;
}

type FetchCompatible = (
  input: string | URL | Request,
  init?: RequestInit,
) => Promise<Pick<Response, 'ok' | 'status' | 'json'>>;

interface DependenciasGemini {
  readonly configuracion?: Readonly<ConfiguracionAi>;
  readonly fetchImpl?: FetchCompatible;
}

function normalizarTexto(valor: unknown): string {
  if (typeof valor !== 'string') return '';
  return valor.normalize('NFKC').trim().replace(/\s+/gu, ' ');
}

export function construirTextoEmbedding(campos: CamposTextoEmbedding): string | null {
  const titulo = normalizarTexto(campos.titulo);
  const categoria = normalizarTexto(campos.categoria);
  const descripcion = normalizarTexto(campos.descripcion);
  if (!titulo || !categoria || !descripcion) return null;
  return `Objeto: ${titulo}\nCategoría declarada: ${categoria}\nDescripción: ${descripcion}`;
}

export function validarVector(valor: unknown): number[] {
  if (
    !Array.isArray(valor) ||
    valor.length !== DIMENSION_EMBEDDING ||
    !valor.every((numero) => typeof numero === 'number' && Number.isFinite(numero))
  ) {
    throw new Error('Respuesta de embedding inválida');
  }
  return valor;
}

export function normalizarEmbeddingPersistido(valor: unknown): number[] | null {
  if (Array.isArray(valor)) {
    try {
      return validarVector(valor);
    } catch (_error) {
      return null;
    }
  }
  if (typeof valor !== 'string') return null;
  const contenido = valor.trim().replace(/^\[/u, '').replace(/\]$/u, '');
  if (!contenido) return null;
  const valores = contenido.split(',').map(Number);
  try {
    return validarVector(valores);
  } catch (_error) {
    return null;
  }
}

export async function generarEmbedding(
  texto: string,
  {
    configuracion = cargarConfiguracionAi(),
    fetchImpl = fetch,
  }: DependenciasGemini = {},
): Promise<number[]> {
  if (!configuracion.habilitado || !configuracion.apiKey) {
    throw new Error('Generación de embedding no habilitada');
  }
  const controlador = new AbortController();
  const temporizador = setTimeout(() => controlador.abort(), configuracion.timeoutMs);
  try {
    const respuesta = await fetchImpl(
      `https://generativelanguage.googleapis.com/v1beta/models/${MODELO_EMBEDDING}:embedContent`,
      {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': configuracion.apiKey,
        },
        body: JSON.stringify({
          model: `models/${MODELO_EMBEDDING}`,
          content: { parts: [{ text: texto }] },
          outputDimensionality: DIMENSION_EMBEDDING,
        }),
        signal: controlador.signal,
      },
    );
    if (!respuesta.ok) throw new Error(`Gemini respondió HTTP ${respuesta.status}`);
    const cuerpo = (await respuesta.json()) as { embedding?: { values?: unknown } };
    return validarVector(cuerpo.embedding?.values);
  } finally {
    clearTimeout(temporizador);
  }
}

function vectorPg(vector: readonly number[]): string {
  validarVector(vector);
  return `[${vector.join(',')}]`;
}

export async function persistirEmbedding(
  reporteId: number,
  vector: readonly number[],
  acceso: { query(texto: string, valores?: unknown[]): Promise<unknown> } = pool,
): Promise<void> {
  await acceso.query(
    `INSERT INTO reporte_embeddings
       (reporte_id, incrustacion_texto, modelo_utilizado)
     VALUES ($1, $2::vector, $3)
     ON CONFLICT (reporte_id) DO UPDATE
       SET incrustacion_texto = EXCLUDED.incrustacion_texto,
           modelo_utilizado = EXCLUDED.modelo_utilizado,
           fecha_actualizacion = CURRENT_TIMESTAMP`,
    [reporteId, vectorPg(vector), MODELO_EMBEDDING],
  );
}
