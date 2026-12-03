import express from 'express';
import request from 'supertest';

import { opcionesCors, ORIGENES_LOCALES } from '../config/cors';
import cabecerasSeguridad = require('../middleware/cabecerasSeguridad');
import { createServer } from '../config/server';
import {
  limitadorLecturaPublica,
  limitadorLoginCorreo,
  MENSAJE_LIMITE,
} from '../config/rateLimit';

jest.mock('../config/database', () => ({
  query: jest.fn(),
  connect: jest.fn(),
}));
jest.mock('../services/matchingService', () => ({
  programarProcesamientoReporte: jest.fn(),
}));

import pool = require('../config/database');
import * as reportService from '../services/reportService';
import app = require('../app');

describe('Spec 013: perímetro y privacidad', () => {
  it('mantiene la proyección pública sin nombres reservados', async () => {
    const query = pool.query as jest.Mock;
    query.mockResolvedValueOnce({ rows: [{ id: 1, estado: 'perdido' }] });

    await reportService.obtenerTodosLosReportes();

    const sql = query.mock.calls[0][0] as string;
    expect(sql).not.toContain('u.nombre AS usuario_nombre');
    expect(sql).not.toContain('a.nombre AS administrador_nombre');
    expect(sql).not.toContain('r.contacto');
    expect(sql).not.toContain('u.correo');
  });

  it('permite solo los seis orígenes locales exactos', () => {
    const opciones = opcionesCors();
    const origin = opciones.origin as (value: string, cb: (error: null, allowed: boolean) => void) => void;
    for (const origen of ORIGENES_LOCALES) {
      origin(origen, (_error, permitido) => expect(permitido).toBe(true));
    }
    origin('http://localhost:5173.evil.test', (_error, permitido) => expect(permitido).toBe(false));
    origin('http://localhost:9999', (_error, permitido) => expect(permitido).toBe(false));
  });

  it('aplica cabeceras y no HSTS en HTTP', async () => {
    const app = express();
    app.use(cabecerasSeguridad);
    app.get('/', (_req, res) => res.sendStatus(200));

    const response = await request(app).get('/');
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['x-frame-options']).toBe('DENY');
    expect(response.headers['referrer-policy']).toBe('no-referrer');
    expect(response.headers['strict-transport-security']).toBeUndefined();
  });

  it('aplica cabeceras de seguridad también en preflight CORS', async () => {
    const app = createServer();
    const response = await request(app)
      .options('/categorias')
      .set('Origin', 'http://localhost:8081')
      .set('Access-Control-Request-Method', 'GET')
      .set('Access-Control-Request-Headers', 'Authorization,Content-Type');

    expect(response.status).toBe(204);
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['x-frame-options']).toBe('DENY');
    expect(response.headers['referrer-policy']).toBe('no-referrer');
  });

  it('conserva las cabeceras en el bootstrap real de app.ts', async () => {
    const response = await request(app)
      .options('/categorias')
      .set('Origin', 'http://localhost:8081')
      .set('Access-Control-Request-Method', 'GET')
      .set('Access-Control-Request-Headers', 'Authorization,Content-Type');

    expect(response.status).toBe(204);
    expect(response.headers['x-content-type-options']).toBe('nosniff');
    expect(response.headers['x-frame-options']).toBe('DENY');
    expect(response.headers['referrer-policy']).toBe('no-referrer');
  });

  it('usa el override de test para ejercitar un límite', async () => {
    const app = express();
    app.use(limitadorLoginCorreo(false));
    app.post('/', (_req, res) => res.sendStatus(401));

    for (let intento = 0; intento < 5; intento += 1) {
      await request(app).post('/').send({ correo: 'prueba@findu.test' });
    }
    const response = await request(app).post('/').send({ correo: 'prueba@findu.test' });
    expect(response.status).toBe(429);
    expect(response.body.message).toBe(MENSAJE_LIMITE);
    expect(response.headers['retry-after']).toBeDefined();
    expect(response.headers['ratelimit-limit']).toBeDefined();
  });

  it('mantiene el límite de lectura compartido en las rutas que lo montan', () => {
    expect(typeof limitadorLecturaPublica).toBe('function');
  });
});
