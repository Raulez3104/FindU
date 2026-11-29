jest.mock('../config/database', () => ({
  query: jest.fn(),
  connect: jest.fn(),
  end: jest.fn(),
}));

jest.mock('../middleware/authMiddleware', () => {
  const actual = jest.requireActual('../middleware/authMiddleware');
  return {
    ...actual,
    autenticar: (req: any, res: any, next: any) => {
      if (req.headers.authorization !== 'Bearer estudiante') {
        return res.status(401).json({ message: 'Autenticación requerida' });
      }
      req.usuario = {
        id: 7,
        nombre: 'Estudiante',
        correo: 'estudiante@example.invalid',
        foto: null,
      };
      return next();
    },
  };
});

import request = require('supertest');
import app = require('../app');
import poolReal = require('../config/database');

const pool = poolReal as unknown as { query: jest.Mock };

describe('contrato HTTP de notificaciones estudiantiles', () => {
  beforeEach(() => jest.clearAllMocks());

  test('rechaza sesión ausente antes de consultar', async () => {
    const respuesta = await request(app).get('/notificaciones');
    expect(respuesta.status).toBe(401);
    expect(pool.query).not.toHaveBeenCalled();
  });

  test('GET devuelve la proyección paginada propia', async () => {
    pool.query.mockResolvedValueOnce({
      rows: [{
        id: 2,
        titulo: 'Aviso',
        mensaje: 'Mensaje',
        tipo: 'sistema',
        reporte_relacionado_id: null,
        leido: false,
        fecha_creacion: new Date('2026-11-28T10:20:30.123Z'),
      }],
    });
    const respuesta = await request(app)
      .get('/notificaciones?limite=1')
      .set('Authorization', 'Bearer estudiante');

    expect(respuesta.status).toBe(200);
    expect(respuesta.body).toEqual({
      notificaciones: [{
        id: 2,
        titulo: 'Aviso',
        mensaje: 'Mensaje',
        tipo: 'sistema',
        reporte_relacionado_id: null,
        leido: false,
        fecha_creacion: '2026-11-28T10:20:30.123Z',
      }],
      siguiente_cursor: null,
    });
    expect(pool.query.mock.calls[0][1][0]).toBe(7);
  });

  test.each([
    '/notificaciones?limite=0',
    '/notificaciones?cursor_fecha=2026-11-28T10%3A20%3A30.123Z',
    '/notificaciones?cursor_fecha=2026-11-28T10%3A20%3A30Z&cursor_id=1',
  ])('GET inválido responde 400: %s', async (ruta) => {
    const respuesta = await request(app)
      .get(ruta)
      .set('Authorization', 'Bearer estudiante');
    expect(respuesta.status).toBe(400);
    expect(respuesta.body).toEqual({
      message: 'Parámetros de notificaciones inválidos',
    });
  });

  test.each([
    { etiqueta: 'sin cuerpo', enviar: (solicitud: request.Test) => solicitud },
    { etiqueta: '{}', enviar: (solicitud: request.Test) => solicitud.send({}) },
  ])('PATCH acepta $etiqueta y responde idempotente', async ({ enviar }) => {
    pool.query.mockResolvedValueOnce({ rows: [{ id: 3, leido: true }] });
    const solicitud = request(app)
      .patch('/notificaciones/3/leida')
      .set('Authorization', 'Bearer estudiante');
    const respuesta = await enviar(solicitud);
    expect(respuesta.status).toBe(200);
    expect(respuesta.body).toEqual({ id: 3, leido: true });
  });

  test.each([
    { cuerpo: 'null', tipo: 'application/json' },
    { cuerpo: [], tipo: 'application/json' },
    { cuerpo: { extra: true }, tipo: 'application/json' },
  ])('PATCH rechaza cuerpo inválido $cuerpo', async ({ cuerpo, tipo }) => {
    const respuesta = await request(app)
      .patch('/notificaciones/3/leida')
      .set('Authorization', 'Bearer estudiante')
      .set('Content-Type', tipo)
      .send(cuerpo);
    expect(respuesta.status).toBe(400);
    expect(respuesta.body).toEqual({
      message: 'Parámetros de notificaciones inválidos',
    });
  });

  test.each(['/notificaciones/abc/leida', '/notificaciones/0/leida'])(
    'PATCH oculta ID inválido con 404: %s',
    async (ruta) => {
      const respuesta = await request(app)
        .patch(ruta)
        .set('Authorization', 'Bearer estudiante');
      expect(respuesta.status).toBe(404);
      expect(respuesta.body).toEqual({ message: 'Notificación no encontrada' });
    },
  );

  test('PATCH oculta aviso ajeno o inexistente con 404', async () => {
    pool.query.mockResolvedValueOnce({ rows: [] });
    const respuesta = await request(app)
      .patch('/notificaciones/3/leida')
      .set('Authorization', 'Bearer estudiante');
    expect(respuesta.status).toBe(404);
    expect(respuesta.body).toEqual({ message: 'Notificación no encontrada' });
  });
});
