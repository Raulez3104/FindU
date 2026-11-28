jest.mock('../config/database', () => ({ query: jest.fn() }));

import poolReal = require('../config/database');
import { cargarConfiguracionAi } from '../config/ai';
import {
  construirTextoEmbedding,
  generarEmbedding,
  persistirEmbedding,
} from '../services/embeddingService';

const pool = poolReal as unknown as { query: jest.Mock };

describe('configuración IA', () => {
  test('queda deshabilitada sin clave y fija modelo y dimensión', () => {
    expect(cargarConfiguracionAi({})).toEqual({
      habilitado: false,
      apiKey: null,
      modelo: 'gemini-embedding-001',
      dimension: 1536,
      umbral: 0.72,
      timeoutMs: 8000,
    });
  });

  test.each(['0', '-1', '8001', '1.5', 'abc'])('rechaza timeout inválido %s', (valor) => {
    expect(() => cargarConfiguracionAi({ GEMINI_API_KEY: 'x', AI_TIMEOUT_MS: valor })).toThrow(
      'AI_TIMEOUT_MS',
    );
  });

  test('rechaza umbral fuera del rango de similitud', () => {
    expect(() =>
      cargarConfiguracionAi({ GEMINI_API_KEY: 'x', AI_SIMILARITY_THRESHOLD: '1.01' }),
    ).toThrow('AI_SIMILARITY_THRESHOLD');
  });
});

describe('embedding textual único', () => {
  test('normaliza NFKC y espacios de título, categoría y descripción', () => {
    expect(
      construirTextoEmbedding({
        titulo: '  Cafe\u0301   negro ',
        categoria: '\t Accesorios\n personales ',
        descripcion: ' Encontrado\u00a0 junto   al aula ',
      }),
    ).toBe(
      'Objeto: Café negro\nCategoría declarada: Accesorios personales\nDescripción: Encontrado junto al aula',
    );
  });

  test('no construye texto si la categoría no es legible', () => {
    expect(
      construirTextoEmbedding({ titulo: 'Llaves', categoria: ' \t ', descripcion: 'Dos llaves' }),
    ).toBeNull();
  });

  test('envía la clave solo por header y valida exactamente 1536 finitos', async () => {
    const vector = Array.from({ length: 1536 }, (_, indice) => indice / 1536);
    const fetchMock = jest.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ embedding: { values: vector } }),
    });
    await expect(
      generarEmbedding('Objeto: prueba', {
        configuracion: cargarConfiguracionAi({ GEMINI_API_KEY: 'secreto', AI_TIMEOUT_MS: '8000' }),
        fetchImpl: fetchMock,
      }),
    ).resolves.toEqual(vector);
    const [url, opciones] = fetchMock.mock.calls[0];
    expect(url).not.toContain('secreto');
    expect(opciones.headers['x-goog-api-key']).toBe('secreto');
    expect(opciones.body).toContain('"outputDimensionality":1536');
  });

  test('rechaza vectores de dimensión incorrecta o no finitos', async () => {
    const configuracion = cargarConfiguracionAi({ GEMINI_API_KEY: 'x' });
    for (const values of [[1, 2], [...Array(1535).fill(0), Number.NaN]]) {
      const fetchImpl = jest.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ embedding: { values } }),
      });
      await expect(generarEmbedding('texto', { configuracion, fetchImpl })).rejects.toThrow(
        'embedding',
      );
    }
  });

  test('aborta fetch al vencer el timeout configurado', async () => {
    jest.useFakeTimers();
    try {
      const fetchImpl = jest.fn((_url, init?: RequestInit) => new Promise<
      Pick<Response, 'ok' | 'status' | 'json'>
      >((_, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(Object.assign(new Error('abortado'), { name: 'AbortError' }));
        });
      }));
      const resultado = generarEmbedding('texto', {
        configuracion: cargarConfiguracionAi({
          GEMINI_API_KEY: 'x',
          AI_TIMEOUT_MS: '1234',
        }),
        fetchImpl,
      });
      const expectativa = expect(resultado).rejects.toMatchObject({ name: 'AbortError' });

      await jest.advanceTimersByTimeAsync(1234);
      await expectativa;
      expect(fetchImpl).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  test('hace upsert idempotente usando modelo_utilizado', async () => {
    pool.query.mockResolvedValueOnce({ rowCount: 1, rows: [] });
    await persistirEmbedding(7, Array(1536).fill(0.1));
    expect(pool.query).toHaveBeenCalledWith(
      expect.stringContaining('modelo_utilizado'),
      [7, expect.stringMatching(/^\[/), 'gemini-embedding-001'],
    );
    expect(pool.query.mock.calls[0][0]).toContain('ON CONFLICT (reporte_id)');
  });
});
