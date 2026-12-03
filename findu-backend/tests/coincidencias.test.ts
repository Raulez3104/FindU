jest.mock('../config/database', () => ({ query: jest.fn() }));

import type { NextFunction, Request, Response } from 'express';
import jwt = require('jsonwebtoken');
import request = require('supertest');
import poolReal = require('../config/database');
import app = require('../app');
import { crearAutenticadorMixto } from '../middleware/authMiddleware';
import {
  obtenerCoincidencias,
  obtenerPorId,
  obtenerPorIdAdministrativo,
  obtenerReportesPorUsuario,
} from '../services/reportService';

const pool = poolReal as unknown as { query: jest.Mock };
const SECRETO_HTTP = 'secreto-coincidencias-http-prueba';

function token(ambito: 'estudiante' | 'administrador', id: number) {
  return jwt.sign({ sub: String(id), ambito }, SECRETO_HTTP, {
    algorithm: 'HS256',
    issuer: 'FindU',
    expiresIn: '1h',
  });
}

function configurarDbHttp({
  usuarioId = 7,
  propietarioId = 7,
  reporteExiste = true,
  rol = 'admin',
  coincidencias = [],
}: {
  usuarioId?: number;
  propietarioId?: number;
  reporteExiste?: boolean;
  rol?: string;
  coincidencias?: readonly Record<string, unknown>[];
} = {}) {
  pool.query.mockImplementation(async (sqlEntrada: unknown) => {
    const sql = String(sqlEntrada);
    if (/FROM usuarios WHERE id = \$1/.test(sql)) {
      return {
        rows: [{ id: usuarioId, nombre: 'Usuario', correo: 'u@example.test', foto: null, activo: true }],
      };
    }
    if (/FROM administradores/.test(sql) && /WHERE id = \$1/.test(sql)) {
      return {
        rows: [{ id: usuarioId, nombre: 'Admin', correo: 'a@example.test', rol, activo: true }],
      };
    }
    if (/SELECT id, usuario_id FROM reportes/.test(sql)) {
      return { rows: reporteExiste ? [{ id: 1, usuario_id: propietarioId }] : [] };
    }
    if (/FROM coincidencias c/.test(sql)) return { rows: coincidencias };
    throw new Error(`Consulta HTTP no preparada: ${sql}`);
  });
}

function respuesta() {
  const res = {
    status: jest.fn(),
    json: jest.fn(),
  };
  res.status.mockReturnValue(res);
  return res as unknown as Response & { status: jest.Mock; json: jest.Mock };
}

describe('autenticación mixta', () => {
  const configuracion = () => ({ secret: 'x', expiracionHoras: 24, emisor: 'FindU' as const });

  test.each([
    ['estudiante', { id: 7, nombre: 'U', correo: 'u@test', foto: null, activo: true }],
    ['administrador', { id: 9, nombre: 'A', correo: 'a@test', rol: 'admin', activo: true }],
  ])('acepta ámbito %s y adjunta actor', async (ambito, fila) => {
    const req = {
      headers: { authorization: 'Bearer token' },
      rawHeaders: ['authorization', 'Bearer token'],
    } as unknown as Request;
    const res = respuesta();
    const next = jest.fn() as NextFunction;
    const middleware = crearAutenticadorMixto({
      obtenerConfiguracionJwt: configuracion,
      verificarJwt: () => ({ sub: String(fila.id), ambito }),
      obtenerUsuarioPorId: jest.fn().mockResolvedValue(fila),
      obtenerAdministradorPorId: jest.fn().mockResolvedValue(fila),
    });
    await middleware(req, res, next);
    expect(next).toHaveBeenCalled();
    expect(req.actor).toEqual(expect.objectContaining({ id: fila.id, ambito }));
  });

  test('responde 401 sin token', async () => {
    const req = { headers: {}, rawHeaders: [] } as unknown as Request;
    const res = respuesta();
    await crearAutenticadorMixto({ obtenerConfiguracionJwt: configuracion })(
      req,
      res,
      jest.fn(),
    );
    expect(res.status).toHaveBeenCalledWith(401);
  });
});

describe('GET /reportes/:id/coincidencias', () => {
  const secretoAnterior = process.env.JWT_SECRET;
  let errorSpy: jest.SpyInstance;

  beforeAll(() => {
    process.env.JWT_SECRET = SECRETO_HTTP;
  });

  afterAll(() => {
    if (secretoAnterior === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = secretoAnterior;
  });

  beforeEach(() => {
    jest.clearAllMocks();
    errorSpy = jest.spyOn(console, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => errorSpy.mockRestore());

  test('responde 401 sin token antes de consultar la base', async () => {
    const respuesta = await request(app).get('/reportes/1/coincidencias');
    expect(respuesta.status).toBe(401);
    expect(pool.query).not.toHaveBeenCalled();
  });

  test('responde 403 al estudiante que no es dueño', async () => {
    configurarDbHttp({ usuarioId: 7, propietarioId: 8 });
    const respuesta = await request(app)
      .get('/reportes/1/coincidencias')
      .set('Authorization', `Bearer ${token('estudiante', 7)}`);
    expect(respuesta.status).toBe(403);
  });

  test('responde 403 al rol administrativo sin lectura', async () => {
    configurarDbHttp({ usuarioId: 9, rol: 'rol_no_autorizado' });
    const respuesta = await request(app)
      .get('/reportes/1/coincidencias')
      .set('Authorization', `Bearer ${token('administrador', 9)}`);
    expect(respuesta.status).toBe(403);
    expect(
      pool.query.mock.calls.some(([sql]) => /SELECT id, usuario_id FROM reportes/.test(String(sql))),
    ).toBe(false);
  });

  test('responde 404 para ID inválido después de autenticar', async () => {
    configurarDbHttp();
    const respuesta = await request(app)
      .get('/reportes/abc/coincidencias')
      .set('Authorization', `Bearer ${token('estudiante', 7)}`);
    expect(respuesta.status).toBe(404);
  });

  test('responde 404 para reporte inexistente', async () => {
    configurarDbHttp({ reporteExiste: false });
    const respuesta = await request(app)
      .get('/reportes/999/coincidencias')
      .set('Authorization', `Bearer ${token('estudiante', 7)}`);
    expect(respuesta.status).toBe(404);
  });

  test('responde 200 con arreglo vacío y aviso', async () => {
    configurarDbHttp();
    const respuesta = await request(app)
      .get('/reportes/1/coincidencias')
      .set('Authorization', `Bearer ${token('estudiante', 7)}`);
    expect(respuesta.status).toBe(200);
    expect(respuesta.body).toEqual({
      reporte_id: 1,
      aviso: expect.stringContaining('posibles coincidencias'),
      coincidencias: [],
    });
  });

  test('responde resultados seguros en el orden entregado por la consulta', async () => {
    configurarDbHttp({
      coincidencias: [
        {
          id: 5,
          puntuacion_similitud: '0.9500',
          tipo_similitud: 'texto',
          estado: 'pendiente',
          reporte_relacionado: { id: 2, titulo: 'Objeto A' },
        },
        {
          id: 6,
          puntuacion_similitud: '0.9000',
          tipo_similitud: 'texto',
          estado: 'pendiente',
          reporte_relacionado: { id: 3, titulo: 'Objeto B' },
        },
      ],
    });
    const respuesta = await request(app)
      .get('/reportes/1/coincidencias')
      .set('Authorization', `Bearer ${token('estudiante', 7)}`);
    expect(respuesta.status).toBe(200);
    expect(respuesta.body.coincidencias.map((fila: { id: number }) => fila.id)).toEqual([5, 6]);
    expect(respuesta.body.coincidencias[0]).toHaveProperty('reporte_relacionado');
    expect(JSON.stringify(respuesta.body)).not.toMatch(/contacto|correo/);
  });
});

describe('proyecciones y coincidencias', () => {
  beforeEach(() => jest.clearAllMocks());

  test('la proyección pública omite contacto y usuario_correo', async () => {
    pool.query.mockResolvedValueOnce({ rows: [{ id: 1, titulo: 'Objeto', estado: 'perdido' }] });
    const reporte = await obtenerPorId(1);
    expect(reporte).not.toHaveProperty('contacto');
    expect(reporte).not.toHaveProperty('usuario_correo');
    expect(pool.query.mock.calls[0][0]).not.toMatch(/u\.correo AS usuario_correo|r\.contacto/);
  });

  test('dueño y administrador conservan contacto y correo autorizado', async () => {
    pool.query
      .mockResolvedValueOnce({ rows: [{ id: 1, contacto: 'propio', usuario_correo: 'u@test', estado: 'perdido' }] })
      .mockResolvedValueOnce({ rows: [{ id: 1, contacto: 'admin', usuario_correo: 'u@test', estado: 'perdido' }] });
    expect((await obtenerReportesPorUsuario('7', 7))[0]).toHaveProperty('contacto', 'propio');
    expect(await obtenerPorIdAdministrativo(1)).toHaveProperty('contacto', 'admin');
  });

  test('consulta solo pendientes activas y proyecta reporte_relacionado sin PII', async () => {
    pool.query
      .mockResolvedValueOnce({ rows: [{ id: 1, usuario_id: 7 }] })
      .mockResolvedValueOnce({
        rows: [{
          id: 4, puntuacion_similitud: '0.9000', tipo_similitud: 'texto', estado: 'pendiente',
          reporte_relacionado: { id: 2, titulo: 'Objeto' },
        }],
      });
    const respuesta = await obtenerCoincidencias(1, { id: 7, ambito: 'estudiante' });
    expect(respuesta.coincidencias[0]).toHaveProperty('reporte_relacionado');
    expect(JSON.stringify(respuesta)).not.toMatch(/contacto|correo/);
    const sql = pool.query.mock.calls[1][0] as string;
    expect(sql).toContain("c.estado = 'pendiente'");
    expect(sql).toContain('ORDER BY c.puntuacion_similitud DESC, c.id ASC');
    expect(sql).not.toMatch(
      /usuario_nombre|administrador_nombre|usuario_correo|contacto/,
    );
  });
});
