jest.mock('../config/database', () => ({
  connect: jest.fn(),
  query: jest.fn(),
}));

import jwt = require('jsonwebtoken');
import request = require('supertest');

import poolReal = require('../config/database');
import app = require('../app');
import {
  cargarConfiguracionChatbot,
  MODELO_CHATBOT,
} from '../config/chatbot';
import * as chatbotService from '../services/chatbotService';
import {
  buscarPosiblesCoincidencias,
  crearServicioChatbot,
  validarSolicitudChatbot,
} from '../services/chatbotService';
import * as userService from '../services/userService';

const pool = poolReal as unknown as { connect: jest.Mock; query: jest.Mock };
const SECRETO = 'secreto-chatbot-prueba';

function respuestaGemini(objeto: unknown, estado = 200) {
  return {
    ok: estado >= 200 && estado < 300,
    status: estado,
    json: jest.fn().mockResolvedValue({
      candidates: [{
        finishReason: 'STOP',
        content: { parts: [{ text: JSON.stringify(objeto) }] },
      }],
    }),
  };
}

describe('configuración y validación del chatbot', () => {
  test('usa modelo fijo y exclusivamente GEMINI_CHAT_API_KEY', () => {
    expect(MODELO_CHATBOT).toBe('gemini-3.5-flash-lite');
    expect(cargarConfiguracionChatbot({
      GEMINI_CHAT_API_KEY: ' chat ',
      GEMINI_API_KEY: 'embedding-no-debe-usarse',
    } as NodeJS.ProcessEnv)).toMatchObject({
      apiKey: 'chat',
      habilitado: true,
      modelo: 'gemini-3.5-flash-lite',
      maxOutputTokens: 256,
    });
    expect(cargarConfiguracionChatbot({
      GEMINI_API_KEY: 'embedding-no-es-fallback',
    } as NodeJS.ProcessEnv).habilitado).toBe(false);
  });

  test.each([
    [{}, 'mensaje ausente'],
    [{ mensaje: ' ' }, 'mensaje vacío'],
    [{ mensaje: 'a'.repeat(501) }, 'mensaje largo'],
    [{ mensaje: 'hola', actor: 2 }, 'campo extra'],
    [{ mensaje: 'hola', historial: [{ rol: 'system', contenido: 'x' }] }, 'rol prohibido'],
    [{ mensaje: 'hola', historial: Array.from({ length: 7 }, () => ({ rol: 'usuario', contenido: 'x' })) }, 'historial largo'],
  ])('rechaza %s (%s)', (cuerpo, _caso) => {
    expect(() => validarSolicitudChatbot(cuerpo)).toThrow(
      expect.objectContaining({ code: 'CHATBOT_MENSAJE_INVALIDO', status: 400 }),
    );
  });
});

describe('orquestación segura', () => {
  const configuracionChat = Object.freeze({
    habilitado: true,
    apiKey: 'clave-chat',
    modelo: MODELO_CHATBOT,
    maxOutputTokens: 256 as const,
  });
  const configuracionEmbedding = Object.freeze({
    habilitado: true,
    apiKey: 'clave-embedding',
    modelo: 'gemini-embedding-001' as const,
    dimension: 1536 as const,
    umbral: 0.72,
    timeoutMs: 8000,
  });

  test('orienta con una única llamada generativa y sin buscar', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(
      respuestaGemini({ accion: 'orientar', tema: 'uso_findu', respuesta: 'Puedo orientarte.' }),
    );
    const generar = jest.fn();
    const buscar = jest.fn();
    const servicio = crearServicioChatbot({
      fetchImpl,
      generar,
      buscar,
      cargarChat: () => configuracionChat,
      cargarEmbedding: () => configuracionEmbedding,
    });
    await expect(servicio({ mensaje: '¿Cómo funciona FindU?' })).resolves.toEqual({
      estado: 'orientacion',
      respuesta: 'Puedo orientarte.',
      posibles_coincidencias: [],
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
    const generationConfig = JSON.parse(fetchImpl.mock.calls[0][1].body).generationConfig;
    expect(generationConfig).toEqual({
      maxOutputTokens: 256,
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'OBJECT',
        anyOf: [
          {
            type: 'OBJECT',
            properties: {
              accion: { type: 'STRING', enum: ['orientar'] },
              tema: {
                type: 'STRING',
                enum: [
                  'uso_findu',
                  'reportar_perdido',
                  'reportar_encontrado',
                  'no_soportado',
                ],
              },
              respuesta: { type: 'STRING' },
            },
            required: ['accion', 'tema', 'respuesta'],
          },
          {
            type: 'OBJECT',
            properties: {
              accion: { type: 'STRING', enum: ['aclarar'] },
              faltante: { type: 'STRING', enum: ['tipo', 'descripcion'] },
              respuesta: { type: 'STRING' },
            },
            required: ['accion', 'faltante', 'respuesta'],
          },
          {
            type: 'OBJECT',
            properties: {
              accion: { type: 'STRING', enum: ['buscar'] },
              tipo_busqueda: { type: 'STRING', enum: ['perdido', 'encontrado'] },
              consulta: { type: 'STRING' },
            },
            required: ['accion', 'tipo_busqueda', 'consulta'],
          },
        ],
      },
    });
    expect(JSON.stringify(generationConfig.responseSchema)).not.toContain('additionalProperties');
    expect(generationConfig).not.toHaveProperty('responseJsonSchema');
    expect(generar).not.toHaveBeenCalled();
    expect(buscar).not.toHaveBeenCalled();
  });

  test('mide el flujo backend exitoso sin registrar contenido', async () => {
    const diagnosticar = jest.fn();
    const tiempos = [1000, 1000, 2789.4];
    const servicio = crearServicioChatbot({
      fetchImpl: jest.fn().mockResolvedValue(
        respuestaGemini({
          accion: 'orientar',
          tema: 'uso_findu',
          respuesta: 'SECRETO_RESPUESTA_MODELO',
        }),
      ),
      diagnosticar,
      reloj: () => tiempos.shift() ?? 2789.4,
      cargarChat: () => configuracionChat,
      cargarEmbedding: () => configuracionEmbedding,
    });

    await expect(servicio({ mensaje: 'SECRETO_PROMPT_USUARIO' })).resolves.toMatchObject({
      estado: 'orientacion',
    });
    expect(diagnosticar).toHaveBeenCalledWith({
      etapa: 'flujo',
      clase: 'exito',
      duracionBackendMs: 1789.4,
    });
    expect(JSON.stringify(diagnosticar.mock.calls)).not.toMatch(/SECRETO|prompt|respuesta/i);
  });

  test('una búsqueda válida usa embedding temporal acotado y resultados del servidor', async () => {
    const fetchImpl = jest.fn().mockResolvedValue(
      respuestaGemini({
        accion: 'buscar',
        tipo_busqueda: 'perdido',
        consulta: 'mochila azul con cuadernos',
      }),
    );
    const generar = jest.fn().mockResolvedValue([0.1]);
    const buscar = jest.fn().mockResolvedValue([{
      id: 4,
      titulo: 'Mochila',
      categoria_nombre: 'Accesorios',
      descripcion: 'Mochila azul',
      fecha_incidente: '2026-11-20',
      campus: 'Cochabamba',
      ubicacion_nombre: null,
      ubicacion_otro: 'Biblioteca',
      imagen: null,
      tipo_reporte: 'encontrado',
      estado: 'encontrado',
      puntuacion_similitud: 0.91,
      contacto: 'NO',
    }]);
    const servicio = crearServicioChatbot({
      fetchImpl,
      generar,
      buscar,
      cargarChat: () => configuracionChat,
      cargarEmbedding: () => configuracionEmbedding,
    });
    const resultado = await servicio({ mensaje: 'Perdí una mochila azul con cuadernos' });
    expect(generar).toHaveBeenCalledWith(
      'mochila azul con cuadernos',
      { configuracion: expect.objectContaining({ timeoutMs: expect.any(Number) }) },
    );
    expect(buscar).toHaveBeenCalledWith(
      'perdido',
      [0.1],
      expect.any(Number),
    );
    expect(resultado).toMatchObject({
      estado: 'resultados',
      respuesta: expect.stringContaining('posibles coincidencias'),
      posibles_coincidencias: [{ id: 4, puntuacion_similitud: 0.91 }],
    });
    expect(JSON.stringify(resultado)).not.toMatch(/contacto|correo|autor/i);
  });

  test.each([
    [{ accion: 'buscar', tipo_busqueda: 'perdido', consulta: 'muy corta' }, 'consulta insuficiente'],
    [{ accion: 'orientar', tema: 'uso_findu', respuesta: 'Confirmo que eres el dueño.' }, 'afirmación prohibida'],
    [{ accion: 'buscar', tipo_busqueda: 'perdido', consulta: 'mochila azul completa', extra: true }, 'campo extra'],
  ])('bloquea salida inválida: %s (%s)', async (salida, _caso) => {
    const generar = jest.fn();
    const servicio = crearServicioChatbot({
      fetchImpl: jest.fn().mockResolvedValue(respuestaGemini(salida)),
      generar,
      buscar: jest.fn(),
      cargarChat: () => configuracionChat,
      cargarEmbedding: () => configuracionEmbedding,
    });
    await expect(servicio({ mensaje: 'mensaje válido' })).rejects.toMatchObject({
      status: 502,
      code: 'CHATBOT_NO_DISPONIBLE',
    });
    expect(generar).not.toHaveBeenCalled();
  });

  test('traduce 429 sin reintento ni fallback', async () => {
    const fetchImpl = jest.fn().mockResolvedValue({ ok: false, status: 429, json: jest.fn() });
    const servicio = crearServicioChatbot({
      fetchImpl,
      cargarChat: () => configuracionChat,
      cargarEmbedding: () => configuracionEmbedding,
    });
    await expect(servicio({ mensaje: 'Ayúdame con FindU' })).rejects.toMatchObject({
      status: 503,
      code: 'CHATBOT_CUOTA_AGOTADA',
    });
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  test('traduce cuerpo HTTP 2xx no parseable al error seguro 502', async () => {
    const diagnosticar = jest.fn();
    const servicio = crearServicioChatbot({
      fetchImpl: jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: jest.fn().mockRejectedValue(new SyntaxError('respuesta cruda no válida')),
      }),
      diagnosticar,
      cargarChat: () => configuracionChat,
      cargarEmbedding: () => configuracionEmbedding,
    });
    await expect(servicio({ mensaje: 'Ayúdame con FindU' })).rejects.toMatchObject({
      status: 502,
      code: 'CHATBOT_NO_DISPONIBLE',
    });
    expect(diagnosticar).toHaveBeenCalledWith({
      etapa: 'generacion',
      clase: 'parse',
      statusProveedor: 200,
    });
  });

  test('extrae solo categorías allowlisted del envelope HTTP no exitoso', async () => {
    const diagnosticar = jest.fn();
    const servicio = crearServicioChatbot({
      fetchImpl: jest.fn().mockResolvedValue({
        ok: false,
        status: 400,
        json: jest.fn().mockResolvedValue({
          error: {
            status: 'INVALID_ARGUMENT',
            message: 'SECRETO_MENSAJE_LIBRE',
            details: [
              {
                '@type': 'type.googleapis.com/google.rpc.BadRequest',
                fieldViolations: [{
                  field: 'generationConfig.responseSchema.anyOf[0].additionalProperties',
                  description: 'SECRETO_DESCRIPCION',
                }],
              },
              {
                '@type': 'type.googleapis.com/google.rpc.ErrorInfo',
                reason: 'SCHEMA_INVALID',
                metadata: { prompt: 'SECRETO_METADATA' },
              },
            ],
          },
        }),
      }),
      diagnosticar,
      cargarChat: () => configuracionChat,
      cargarEmbedding: () => configuracionEmbedding,
    });
    await expect(servicio({ mensaje: 'Ayúdame con FindU' })).rejects.toMatchObject({
      status: 502,
      code: 'CHATBOT_NO_DISPONIBLE',
    });
    expect(diagnosticar).toHaveBeenCalledWith({
      etapa: 'generacion',
      clase: 'http',
      statusProveedor: 400,
      statusSimbolico: 'INVALID_ARGUMENT',
      campoProveedor: 'response_schema',
      razonProveedor: 'solicitud',
    });
    expect(JSON.stringify(diagnosticar.mock.calls)).not.toMatch(
      /SECRETO|message|description|metadata|additionalProperties/,
    );
  });

  test('ignora envelope HTTP inválido sin excepción secundaria ni fuga', async () => {
    const diagnosticar = jest.fn();
    const servicio = crearServicioChatbot({
      fetchImpl: jest.fn().mockResolvedValue({
        ok: false,
        status: 400,
        json: jest.fn().mockRejectedValue(new SyntaxError('SECRETO_BODY_INVALIDO')),
      }),
      diagnosticar,
      cargarChat: () => configuracionChat,
      cargarEmbedding: () => configuracionEmbedding,
    });
    await expect(servicio({ mensaje: 'Ayúdame con FindU' })).rejects.toMatchObject({
      status: 502,
      code: 'CHATBOT_NO_DISPONIBLE',
    });
    expect(diagnosticar).toHaveBeenCalledWith({
      etapa: 'generacion',
      clase: 'http',
      statusProveedor: 400,
    });
    expect(JSON.stringify(diagnosticar.mock.calls)).not.toContain('SECRETO_BODY_INVALIDO');
  });

  test.each([
    null,
    [],
    {},
    { candidates: {} },
    { candidates: [null] },
    { candidates: [{ finishReason: 'STOP', content: null }] },
    { candidates: [{ finishReason: 'STOP', content: { parts: {} } }] },
  ])('traduce envelope HTTP 200 incompatible a 502 seguro: %p', async (cuerpo) => {
    const servicio = crearServicioChatbot({
      fetchImpl: jest.fn().mockResolvedValue({
        ok: true,
        status: 200,
        json: jest.fn().mockResolvedValue(cuerpo),
      }),
      diagnosticar: jest.fn(),
      cargarChat: () => configuracionChat,
      cargarEmbedding: () => configuracionEmbedding,
    });

    await expect(servicio({ mensaje: 'Ayúdame con FindU' })).rejects.toMatchObject({
      status: 502,
      code: 'CHATBOT_NO_DISPONIBLE',
    });
  });

  test('aborta la generación al vencer su fase sin continuar', async () => {
    jest.useFakeTimers();
    try {
      const diagnosticar = jest.fn();
      const fetchImpl = jest.fn((_url, init?: RequestInit) => new Promise<
      Pick<Response, 'ok' | 'status' | 'json'>
      >((_, reject) => {
        init?.signal?.addEventListener('abort', () => {
          reject(Object.assign(new Error('abortado'), { name: 'AbortError' }));
        });
      }));
      const servicio = crearServicioChatbot({
        fetchImpl,
        diagnosticar,
        cargarChat: () => configuracionChat,
        cargarEmbedding: () => configuracionEmbedding,
      });

      const resultado = servicio({ mensaje: 'Ayúdame con FindU' });
      const expectativa = expect(resultado).rejects.toMatchObject({
        status: 502,
        code: 'CHATBOT_NO_DISPONIBLE',
      });
      await jest.advanceTimersByTimeAsync(6000);
      await expectativa;
      expect(fetchImpl).toHaveBeenCalledTimes(1);
      expect(diagnosticar).toHaveBeenCalledWith({
        etapa: 'generacion',
        clase: 'aborto',
      });
    } finally {
      jest.useRealTimers();
    }
  });

  test('propaga aborto de embedding y no inicia consulta', async () => {
    const diagnosticar = jest.fn();
    const generar = jest.fn().mockRejectedValue(
      Object.assign(new Error('abortado'), { name: 'AbortError' }),
    );
    const buscar = jest.fn();
    const servicio = crearServicioChatbot({
      fetchImpl: jest.fn().mockResolvedValue(respuestaGemini({
        accion: 'buscar',
        tipo_busqueda: 'perdido',
        consulta: 'mochila azul completa',
      })),
      generar,
      buscar,
      diagnosticar,
      cargarChat: () => configuracionChat,
      cargarEmbedding: () => configuracionEmbedding,
    });

    await expect(servicio({ mensaje: 'Perdí una mochila azul completa' })).rejects.toMatchObject({
      status: 502,
      code: 'CHATBOT_NO_DISPONIBLE',
    });
    expect(generar).toHaveBeenCalledWith(
      'mochila azul completa',
      { configuracion: expect.objectContaining({ timeoutMs: expect.any(Number) }) },
    );
    expect(buscar).not.toHaveBeenCalled();
    expect(diagnosticar).toHaveBeenCalledWith({
      etapa: 'embedding',
      clase: 'aborto',
    });
  });

  test('bloquea consulta cuando el presupuesto global vence después del embedding', async () => {
    const tiempos = [0, 0, 0, 15001];
    const buscar = jest.fn();
    const servicio = crearServicioChatbot({
      fetchImpl: jest.fn().mockResolvedValue(respuestaGemini({
        accion: 'buscar',
        tipo_busqueda: 'perdido',
        consulta: 'mochila azul completa',
      })),
      generar: jest.fn().mockResolvedValue([0.1]),
      buscar,
      reloj: () => tiempos.shift() ?? 15001,
      cargarChat: () => configuracionChat,
      cargarEmbedding: () => configuracionEmbedding,
    });

    await expect(servicio({ mensaje: 'Perdí una mochila azul completa' })).rejects.toMatchObject({
      status: 502,
      code: 'CHATBOT_NO_DISPONIBLE',
    });
    expect(buscar).not.toHaveBeenCalled();
  });

  test('bloquea éxito cuando el presupuesto global ya venció', async () => {
    const tiempos = [0, 0, 15001];
    const diagnosticar = jest.fn();
    const servicio = crearServicioChatbot({
      fetchImpl: jest.fn().mockResolvedValue(respuestaGemini({
        accion: 'orientar',
        tema: 'uso_findu',
        respuesta: 'Puedo orientarte.',
      })),
      diagnosticar,
      reloj: () => tiempos.shift() ?? 15001,
      cargarChat: () => configuracionChat,
      cargarEmbedding: () => configuracionEmbedding,
    });

    await expect(servicio({ mensaje: '¿Cómo funciona FindU?' })).rejects.toMatchObject({
      status: 502,
      code: 'CHATBOT_NO_DISPONIBLE',
    });
    expect(diagnosticar).not.toHaveBeenCalledWith(expect.objectContaining({ clase: 'exito' }));
  });
});

describe('consulta pgvector transaccional', () => {
  test('aplica SET LOCAL, tipo opuesto, umbral, límite, rollback y release', async () => {
    const client = {
      query: jest.fn()
        .mockResolvedValueOnce({})
        .mockResolvedValueOnce({})
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({}),
      release: jest.fn(),
    };
    pool.connect.mockResolvedValue(client);
    await expect(
      buscarPosiblesCoincidencias('perdido', [0.2], 1500, { reloj: () => 0 }),
    ).resolves.toEqual([]);
    expect(client.query.mock.calls[0][0]).toBe('BEGIN');
    expect(client.query.mock.calls[1]).toEqual(["SET LOCAL statement_timeout = '1500ms'"]);
    expect(client.query.mock.calls[2][0]).toContain('LIMIT 5');
    expect(client.query.mock.calls[2][0]).toContain('ORDER BY puntuacion_similitud DESC, r.id ASC');
    expect(client.query.mock.calls[2][1]).toEqual(expect.arrayContaining(['encontrado', 0.72]));
    expect(client.query.mock.calls.at(-1)?.[0]).toBe('ROLLBACK');
    expect(client.release).toHaveBeenCalledTimes(1);
  });

  test('expira adquisición, libera cliente tardío y no ejecuta SQL', async () => {
    jest.useFakeTimers();
    try {
      let entregarCliente!: (cliente: { query: jest.Mock; release: jest.Mock }) => void;
      const client = { query: jest.fn(), release: jest.fn() };
      const conectar = jest.fn(() => new Promise<typeof client>((resolve) => {
        entregarCliente = resolve;
      }));
      const resultado = buscarPosiblesCoincidencias(
        'perdido',
        [0.2],
        100,
        { conectar, reloj: () => Date.now() },
      );
      const expectativa = expect(resultado).rejects.toMatchObject({
        status: 502,
        code: 'CHATBOT_NO_DISPONIBLE',
      });

      await jest.advanceTimersByTimeAsync(100);
      await expectativa;
      entregarCliente(client);
      await Promise.resolve();
      await Promise.resolve();
      expect(client.query).not.toHaveBeenCalled();
      expect(client.release).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });

  test('no inicia SQL si adquiere cliente después del deadline monotónico', async () => {
    const client = { query: jest.fn(), release: jest.fn() };
    const tiempos = [0, 0, 101];

    await expect(buscarPosiblesCoincidencias(
      'perdido',
      [0.2],
      100,
      {
        conectar: jest.fn().mockResolvedValue(client),
        reloj: () => tiempos.shift() ?? 101,
      },
    )).rejects.toMatchObject({
      status: 502,
      code: 'CHATBOT_NO_DISPONIBLE',
    });
    expect(client.query).not.toHaveBeenCalled();
    expect(client.release).toHaveBeenCalledTimes(1);
  });

  test('recalcula timeout antes del SQL y bloquea éxito posterior al deadline', async () => {
    let ahora = 0;
    const client = {
      query: jest.fn(async (sql: string) => {
        if (sql === 'BEGIN') {
          ahora = 30;
          return {};
        }
        if (sql.includes('SELECT r.id')) {
          ahora = 101;
          return { rows: [] };
        }
        return {};
      }),
      release: jest.fn(),
    };

    await expect(buscarPosiblesCoincidencias(
      'perdido',
      [0.2],
      100,
      {
        conectar: jest.fn().mockResolvedValue(client),
        reloj: () => ahora,
      },
    )).rejects.toMatchObject({
      status: 502,
      code: 'CHATBOT_NO_DISPONIBLE',
    });
    expect(client.query.mock.calls[1]).toEqual(["SET LOCAL statement_timeout = '70ms'"]);
    expect(client.query).toHaveBeenCalledTimes(3);
    expect(client.release).toHaveBeenCalledTimes(1);
    expect(client.release).toHaveBeenCalledWith(expect.any(Error));
  });

  test('fallo de query ejecuta rollback y release', async () => {
    const client = {
      query: jest.fn()
        .mockResolvedValueOnce({})
        .mockResolvedValueOnce({})
        .mockRejectedValueOnce(Object.assign(new Error('fallo SQL'), { code: 'XX000' }))
        .mockResolvedValueOnce({}),
      release: jest.fn(),
    };

    await expect(buscarPosiblesCoincidencias(
      'perdido',
      [0.2],
      1500,
      {
        conectar: jest.fn().mockResolvedValue(client),
        reloj: () => 0,
      },
    )).rejects.toMatchObject({ code: 'XX000' });
    expect(client.query.mock.calls.at(-1)?.[0]).toBe('ROLLBACK');
    expect(client.release).toHaveBeenCalledTimes(1);
  });

  test('deadline durante BEGIN responde acotado, destruye cliente y no ejecuta SQL posterior', async () => {
    jest.useFakeTimers();
    try {
      let rechazarBegin!: (error: Error) => void;
      const client = {
        query: jest.fn((_sql: string) => new Promise((_, reject) => {
          rechazarBegin = reject;
        })),
        release: jest.fn(),
      };
      const resultado = buscarPosiblesCoincidencias(
        'perdido',
        [0.2],
        100,
        {
          conectar: jest.fn().mockResolvedValue(client),
          reloj: () => Date.now(),
        },
      );
      const expectativa = expect(resultado).rejects.toMatchObject({
        status: 502,
        code: 'CHATBOT_NO_DISPONIBLE',
      });

      await jest.advanceTimersByTimeAsync(100);
      await expectativa;
      expect(client.query.mock.calls.map(([sql]) => sql)).toEqual(['BEGIN']);
      expect(client.release).toHaveBeenCalledTimes(1);
      expect(client.release).toHaveBeenCalledWith(expect.any(Error));
      expect(jest.getTimerCount()).toBe(0);

      rechazarBegin(new Error('rechazo BEGIN tardío'));
      await Promise.resolve();
    } finally {
      jest.useRealTimers();
    }
  });

  test('deadline durante SET LOCAL destruye cliente y no ejecuta SELECT ni ROLLBACK', async () => {
    jest.useFakeTimers();
    try {
      let rechazarSet!: (error: Error) => void;
      const client = {
        query: jest.fn()
          .mockResolvedValueOnce({})
          .mockImplementationOnce(() => new Promise((_, reject) => {
            rechazarSet = reject;
          })),
        release: jest.fn(),
      };
      const resultado = buscarPosiblesCoincidencias(
        'perdido',
        [0.2],
        100,
        {
          conectar: jest.fn().mockResolvedValue(client),
          reloj: () => Date.now(),
        },
      );
      const expectativa = expect(resultado).rejects.toMatchObject({
        status: 502,
        code: 'CHATBOT_NO_DISPONIBLE',
      });

      await jest.advanceTimersByTimeAsync(100);
      await expectativa;
      expect(client.query).toHaveBeenCalledTimes(2);
      expect(client.query.mock.calls[0][0]).toBe('BEGIN');
      expect(client.query.mock.calls[1][0]).toContain('SET LOCAL statement_timeout');
      expect(client.release).toHaveBeenCalledTimes(1);
      expect(client.release).toHaveBeenCalledWith(expect.any(Error));
      expect(jest.getTimerCount()).toBe(0);

      rechazarSet(new Error('rechazo SET tardío'));
      await Promise.resolve();
    } finally {
      jest.useRealTimers();
    }
  });

  test('deadline durante SELECT destruye cliente y no intenta ROLLBACK tardío', async () => {
    jest.useFakeTimers();
    try {
      let rechazarSelect!: (error: Error) => void;
      const client = {
        query: jest.fn()
          .mockResolvedValueOnce({})
          .mockResolvedValueOnce({})
          .mockImplementationOnce(() => new Promise((_, reject) => {
            rechazarSelect = reject;
          })),
        release: jest.fn(),
      };
      const resultado = buscarPosiblesCoincidencias(
        'perdido',
        [0.2],
        100,
        {
          conectar: jest.fn().mockResolvedValue(client),
          reloj: () => Date.now(),
        },
      );
      const expectativa = expect(resultado).rejects.toMatchObject({
        status: 502,
        code: 'CHATBOT_NO_DISPONIBLE',
      });

      await jest.advanceTimersByTimeAsync(100);
      await expectativa;
      expect(client.query).toHaveBeenCalledTimes(3);
      expect(client.query.mock.calls[2][0]).toContain('SELECT r.id');
      expect(client.release).toHaveBeenCalledTimes(1);
      expect(client.release).toHaveBeenCalledWith(expect.any(Error));
      expect(jest.getTimerCount()).toBe(0);

      rechazarSelect(new Error('rechazo SELECT tardío'));
      await Promise.resolve();
    } finally {
      jest.useRealTimers();
    }
  });

  test('deadline durante ROLLBACK responde acotado y destruye una sola vez el cliente', async () => {
    jest.useFakeTimers();
    try {
      let rechazarRollback!: (error: Error) => void;
      const client = {
        query: jest.fn()
          .mockResolvedValueOnce({})
          .mockResolvedValueOnce({})
          .mockResolvedValueOnce({ rows: [] })
          .mockImplementationOnce(() => new Promise((_, reject) => {
            rechazarRollback = reject;
          })),
        release: jest.fn(),
      };
      const resultado = buscarPosiblesCoincidencias(
        'perdido',
        [0.2],
        100,
        {
          conectar: jest.fn().mockResolvedValue(client),
          reloj: () => Date.now(),
        },
      );
      const expectativa = expect(resultado).rejects.toMatchObject({
        status: 502,
        code: 'CHATBOT_NO_DISPONIBLE',
      });

      await jest.advanceTimersByTimeAsync(100);
      await expectativa;
      expect(client.query.mock.calls.map(([sql]) => sql)).toEqual([
        'BEGIN',
        expect.stringContaining('SET LOCAL statement_timeout'),
        expect.stringContaining('SELECT r.id'),
        'ROLLBACK',
      ]);
      expect(client.release).toHaveBeenCalledTimes(1);
      expect(client.release).toHaveBeenCalledWith(expect.any(Error));
      expect(jest.getTimerCount()).toBe(0);

      rechazarRollback(new Error('rechazo ROLLBACK tardío'));
      await Promise.resolve();
      expect(client.release).toHaveBeenCalledTimes(1);
    } finally {
      jest.useRealTimers();
    }
  });
});

describe('POST /chatbot/mensaje', () => {
  const anteriorJwt = process.env.JWT_SECRET;
  const anteriorChat = process.env.GEMINI_CHAT_API_KEY;
  const anteriorEmbedding = process.env.GEMINI_API_KEY;

  beforeAll(() => {
    process.env.JWT_SECRET = SECRETO;
  });
  afterAll(() => {
    if (anteriorJwt === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = anteriorJwt;
    if (anteriorChat === undefined) delete process.env.GEMINI_CHAT_API_KEY;
    else process.env.GEMINI_CHAT_API_KEY = anteriorChat;
    if (anteriorEmbedding === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = anteriorEmbedding;
  });
  afterEach(() => jest.restoreAllMocks());

  function token() {
    return jwt.sign({ sub: '7', ambito: 'estudiante' }, SECRETO, {
      algorithm: 'HS256',
      issuer: 'FindU',
      expiresIn: '1h',
    });
  }

  test('conserva 401 existente sin token', async () => {
    const respuesta = await request(app).post('/chatbot/mensaje').send({ mensaje: 'hola' });
    expect(respuesta.status).toBe(401);
    expect(respuesta.body).toEqual({ message: 'Autenticación requerida' });
  });

  test('rechaza cuerpo con identidad ajena antes de proveedor', async () => {
    jest.spyOn(userService, 'obtenerPorId').mockResolvedValue([{
      id: 7, nombre: 'U', correo: 'u@example.test', foto: null, activo: true,
    } as never]);
    const respuesta = await request(app)
      .post('/chatbot/mensaje')
      .set('Authorization', `Bearer ${token()}`)
      .send({ mensaje: 'hola', usuario_id: 99 });
    expect(respuesta.status).toBe(400);
    expect(respuesta.body).toEqual({
      message: expect.any(String),
      code: 'CHATBOT_MENSAJE_INVALIDO',
      posibles_coincidencias: [],
    });
  });

  test('responde 503 seguro cuando falta la clave de chat', async () => {
    delete process.env.GEMINI_CHAT_API_KEY;
    jest.spyOn(userService, 'obtenerPorId').mockResolvedValue([{
      id: 7, nombre: 'U', correo: 'u@example.test', foto: null, activo: true,
    } as never]);
    const respuesta = await request(app)
      .post('/chatbot/mensaje')
      .set('Authorization', `Bearer ${token()}`)
      .send({ mensaje: '¿Cómo reporto un objeto?' });
    expect(respuesta.status).toBe(503);
    expect(respuesta.body).toEqual({
      message: expect.any(String),
      code: 'CHATBOT_NO_CONFIGURADO',
      posibles_coincidencias: [],
    });
    expect(JSON.stringify(respuesta.body)).not.toContain('¿Cómo reporto');
  });

  test('responde el contrato 200 exacto para éxito vacío', async () => {
    jest.spyOn(userService, 'obtenerPorId').mockResolvedValue([{
      id: 7, nombre: 'U', correo: 'u@example.test', foto: null, activo: true,
    } as never]);
    jest.spyOn(chatbotService, 'procesarMensajeChatbot').mockResolvedValue({
      estado: 'sin_resultados',
      respuesta: 'No encontramos posibles coincidencias por ahora.',
      posibles_coincidencias: [],
    });
    const respuesta = await request(app)
      .post('/chatbot/mensaje')
      .set('Authorization', `Bearer ${token()}`)
      .send({ mensaje: 'Perdí una mochila azul grande' });
    expect(respuesta.status).toBe(200);
    expect(respuesta.body).toEqual({
      estado: 'sin_resultados',
      respuesta: 'No encontramos posibles coincidencias por ahora.',
      posibles_coincidencias: [],
    });
  });

  test.each([
    [502, 'CHATBOT_NO_DISPONIBLE'],
    [503, 'CHATBOT_CUOTA_AGOTADA'],
    [500, 'CHATBOT_ERROR_INTERNO'],
  ])('mantiene error seguro %i %s', async (status, code) => {
    jest.spyOn(userService, 'obtenerPorId').mockResolvedValue([{
      id: 7, nombre: 'U', correo: 'u@example.test', foto: null, activo: true,
    } as never]);
    jest.spyOn(chatbotService, 'procesarMensajeChatbot').mockRejectedValue(
      Object.assign(new Error('Mensaje seguro'), { status, code }),
    );
    const respuesta = await request(app)
      .post('/chatbot/mensaje')
      .set('Authorization', `Bearer ${token()}`)
      .send({ mensaje: 'Mensaje sensible no debe aparecer' });
    expect(respuesta.status).toBe(status);
    expect(respuesta.body).toEqual({
      message: 'Mensaje seguro',
      code,
      posibles_coincidencias: [],
    });
    expect(JSON.stringify(respuesta.body)).not.toContain('Mensaje sensible');
  });

  test('traduce JSON malformado al error propio después de autenticar', async () => {
    jest.spyOn(userService, 'obtenerPorId').mockResolvedValue([{
      id: 7, nombre: 'U', correo: 'u@example.test', foto: null, activo: true,
    } as never]);
    const respuesta = await request(app)
      .post('/chatbot/mensaje')
      .set('Authorization', `Bearer ${token()}`)
      .set('Content-Type', 'application/json')
      .send('{"mensaje":');
    expect(respuesta.status).toBe(400);
    expect(respuesta.body).toEqual({
      message: expect.any(String),
      code: 'CHATBOT_MENSAJE_INVALIDO',
      posibles_coincidencias: [],
    });
  });
});
