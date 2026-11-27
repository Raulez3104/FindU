export const MODELO_EMBEDDING = 'gemini-embedding-001';
export const DIMENSION_EMBEDDING = 1536;

export interface ConfiguracionAi {
  readonly habilitado: boolean;
  readonly apiKey: string | null;
  readonly modelo: typeof MODELO_EMBEDDING;
  readonly dimension: typeof DIMENSION_EMBEDDING;
  readonly umbral: number;
  readonly timeoutMs: number;
}

function leerNumero(
  nombre: 'AI_SIMILARITY_THRESHOLD' | 'AI_TIMEOUT_MS',
  valor: string | undefined,
  defecto: number,
): number {
  if (valor === undefined || valor.trim() === '') return defecto;
  const numero = Number(valor);
  if (!Number.isFinite(numero)) throw new Error(`${nombre} debe ser numérico`);
  return numero;
}

export function cargarConfiguracionAi(
  entorno: NodeJS.ProcessEnv = process.env,
): Readonly<ConfiguracionAi> {
  const apiKey = entorno.GEMINI_API_KEY?.trim() || null;
  const umbral = leerNumero(
    'AI_SIMILARITY_THRESHOLD',
    entorno.AI_SIMILARITY_THRESHOLD,
    0.72,
  );
  if (umbral < -1 || umbral > 1) {
    throw new Error('AI_SIMILARITY_THRESHOLD debe estar entre -1 y 1');
  }
  const timeoutMs = leerNumero('AI_TIMEOUT_MS', entorno.AI_TIMEOUT_MS, 8000);
  if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > 8000) {
    throw new Error('AI_TIMEOUT_MS debe ser un entero entre 1 y 8000');
  }
  return Object.freeze({
    habilitado: apiKey !== null,
    apiKey,
    modelo: MODELO_EMBEDDING,
    dimension: DIMENSION_EMBEDDING,
    umbral,
    timeoutMs,
  });
}
