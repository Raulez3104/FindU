import 'dotenv/config';

import { randomInt, randomUUID } from 'crypto';
import jwt = require('jsonwebtoken');
import request = require('supertest');
import type { Response as SuperAgentResponse } from 'superagent';
import pool = require('../config/database');
import app = require('../app');
import { conTransaccionPrueba } from './helpers/dbTransaccion';

function analizarBinario(res: SuperAgentResponse, callback: (error: Error | null, body?: Buffer) => void) {
  const partes: Buffer[] = [];
  res.on('data', (parte: Buffer | string) => partes.push(Buffer.isBuffer(parte) ? parte : Buffer.from(parte)));
  res.on('end', () => callback(null, Buffer.concat(partes)));
  res.on('error', (error: Error) => callback(error));
}

const JWT_SECRET_ANTERIOR = process.env.JWT_SECRET;
const JWT_EXPIRACION_ANTERIOR = process.env.JWT_EXPIRACION_HORAS;

beforeAll(() => {
  process.env.JWT_SECRET = 'secreto-focal-informes-017';
  process.env.JWT_EXPIRACION_HORAS = '24';
});

afterAll(async () => {
  if (JWT_SECRET_ANTERIOR === undefined) delete process.env.JWT_SECRET;
  else process.env.JWT_SECRET = JWT_SECRET_ANTERIOR;
  if (JWT_EXPIRACION_ANTERIOR === undefined) delete process.env.JWT_EXPIRACION_HORAS;
  else process.env.JWT_EXPIRACION_HORAS = JWT_EXPIRACION_ANTERIOR;
  await pool.end();
});

async function conInformeFixture(
  comprobar: (token: string) => Promise<void>,
  rol: 'superadmin' | 'admin' | 'personal_servicios' = 'admin',
): Promise<void> {
  await conTransaccionPrueba(async (client) => {
    const marca = `i17-${randomUUID()}`;
    const id = () => randomInt(1000000000, 2000000000);
    const adminId = id();
    const categoriaId = id();
    const ubicacionId = id();
    await client.query(
      'INSERT INTO administradores (id, nombre, correo, contrasena, rol, activo) VALUES ($1, $2, $3, $4, $5, TRUE)',
      [adminId, marca, `${marca}@example.invalid`, 'hash-no-usado', rol],
    );
    await client.query(
      'INSERT INTO categorias (id, nombre, activo) VALUES ($1, $2, TRUE)',
      [categoriaId, `${marca}-categoria`],
    );
    await client.query(
      'INSERT INTO ubicaciones (id, nombre, campus, activo) VALUES ($1, $2, $3, TRUE)',
      [ubicacionId, `${marca}-ubicacion`, `${marca}-campus`],
    );
    await client.query(
      `INSERT INTO reportes (
        id, usuario_id, administrador_id, categoria_id, campus, ubicacion_id,
        titulo, descripcion, contacto, tipo_reporte, estado, activo, fecha_incidente, fecha_creacion
      ) VALUES ($1, NULL, $2, $3, $4, $5, $6, $7, $8, 'encontrado', 'en_servicios', TRUE, '2025-12-31', '2025-12-31 23:30:00-04')`,
      [id(), adminId, categoriaId, `${marca}-campus`, ubicacionId, `${marca}-reporte`, 'dato de prueba', 'sin-contacto'],
    );
    const token = jwt.sign(
      { sub: String(adminId), ambito: 'administrador' },
      process.env.JWT_SECRET!,
      { issuer: 'FindU', algorithm: 'HS256' },
    );
    await comprobar(token);
  });
}

test('responde agregados y exportaciones con control administrativo y sin PII', async () => {
  await conInformeFixture(async (token) => {
    const json = await request(app)
      .get('/administradores/reportes/informes?tipo=semana&fecha=2025-12-31')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(json.body.totales.total).toBe(1);
    expect(json.body.totales.activos).toBe(1);
    expect(json.body.periodo.fechaInicio).toBe('2025-12-29');
    expect(json.text).not.toMatch(/dato de prueba|sin-contacto|reporte/);

    const pdf = await request(app)
      .get('/administradores/reportes/informes/pdf?tipo=semana&fecha=2025-12-31')
      .set('Authorization', `Bearer ${token}`)
      .buffer(true)
      .parse(analizarBinario)
      .expect(200);
    expect(pdf.headers['content-type']).toMatch(/application\/pdf/);
    expect(pdf.headers['cache-control']).toBe('no-store');
    expect(pdf.body.subarray(0, 5).toString()).toBe('%PDF-');

    const excel = await request(app)
      .get('/administradores/reportes/informes/excel?tipo=semana&fecha=2025-12-31')
      .set('Authorization', `Bearer ${token}`)
      .buffer(true)
      .parse(analizarBinario)
      .expect(200);
    expect(excel.headers['content-type']).toMatch(/spreadsheetml/);
    expect(excel.body.subarray(0, 2).toString()).toBe('PK');
  });
});

test('rechaza acceso ausente, estudiante simulado y parámetros inválidos', async () => {
  await request(app).get('/administradores/reportes/informes').expect(401);
  const estudiante = jwt.sign(
    { sub: '1', ambito: 'estudiante' },
    process.env.JWT_SECRET!,
    { issuer: 'FindU', algorithm: 'HS256' },
  );
  await request(app)
    .get('/administradores/reportes/informes?tipo=mes&fecha=2025-02-29')
    .set('Authorization', `Bearer ${estudiante}`)
    .expect(403);
  await conInformeFixture(async (token) => {
    await request(app)
      .get('/administradores/reportes/informes?tipo=mes&fecha=2025-02-29')
      .set('Authorization', `Bearer ${token}`)
      .expect(400);
  });
});

test('permite lectura a los tres roles administrativos', async () => {
  for (const rol of ['superadmin', 'admin', 'personal_servicios'] as const) {
    await conInformeFixture(async (token) => {
      await request(app)
        .get('/administradores/reportes/informes?tipo=mes&fecha=2025-12-31')
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
    }, rol);
  }
});
