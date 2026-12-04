import 'dotenv/config';

import { randomInt, randomUUID } from 'crypto';

import jwt = require('jsonwebtoken');
import request = require('supertest');
import pool = require('../config/database');
import app = require('../app');
import { cargarConfiguracionJwt } from '../config/jwt';
import { crearProcesoDonacion } from '../services/donacionService';
import { conTransaccionPrueba } from './helpers/dbTransaccion';

async function prepararReporte(
  client: { query: typeof pool.query },
  administradorId: number,
  categoriaId: number,
  ubicacion: { id: number; campus: string } | null,
  titulo: string,
) {
  const id = randomInt(1000000000, 2000000000);
  await client.query(
    `INSERT INTO reportes (
       id, usuario_id, administrador_id, categoria_id, campus, ubicacion_id, ubicacion_otro,
       titulo, descripcion, contacto, tipo_reporte, estado, activo, visibilidad,
       fecha_incidente
     ) VALUES ($1, NULL, $2, $3, $4, $5, $6, $7, $8, $9, 'encontrado',
               'encontrado', TRUE, 'activo', '2026-01-01')`,
    [
      id,
      administradorId,
      categoriaId,
      ubicacion?.campus ?? 'principal',
      ubicacion?.id ?? null,
      ubicacion ? null : 'Fixture ubicación donación',
      titulo,
      'Fixture transaccional de donación',
      'fixture-016@example.invalid',
    ],
  );
  return id;
}

describe('donaciones por proceso en PostgreSQL con rollback', () => {
  beforeAll(() => {
    process.env.JWT_SECRET = 'secreto-focal-016';
    process.env.JWT_EXPIRACION_HORAS = '24';
  });

  afterAll(() => pool.end());

  test('confirma un proceso, conserva activo, hace idempotencia y revierte conflicto', async () => {
    await conTransaccionPrueba(async (client) => {
      const admin = await client.query<{ id: number }>(
        `SELECT id FROM administradores
          WHERE rol = 'admin' AND activo = TRUE
          ORDER BY id ASC LIMIT 1`,
      );
      const categoria = await client.query<{ id: number }>(
        'SELECT id FROM categorias WHERE activo = TRUE ORDER BY id ASC LIMIT 1',
      );
      const ubicacion: { rows: [{ id: number; campus: string }] | [] } = { rows: [] };
      expect(admin.rows).not.toHaveLength(0);
      expect(categoria.rows).not.toHaveLength(0);

      const reporte = await prepararReporte(
        client,
        admin.rows[0].id,
        categoria.rows[0].id,
        null,
        `fixture-016-${randomUUID()}`,
      );
      const clave = `fixture-016-${randomUUID()}`;
      const primero = await crearProcesoDonacion(
        { id: admin.rows[0].id },
        {
          destinatario: 'Institución de prueba',
          fecha_entrega: '2026-12-04',
          reporte_ids: [reporte],
          idempotencia_clave: clave,
        },
      );
      expect(primero.cambiado).toBe(true);

      const segundo = await crearProcesoDonacion(
        { id: admin.rows[0].id },
        {
          destinatario: 'Institución de prueba',
          fecha_entrega: '2026-12-04',
          reporte_ids: [reporte],
          idempotencia_clave: clave,
        },
      );
      expect(segundo).toMatchObject({ cambiado: false });

      const persistido = await client.query(
        'SELECT estado, activo, visibilidad FROM reportes WHERE id = $1',
        [reporte],
      );
      expect(persistido.rows[0]).toEqual({
        estado: 'donado',
        activo: true,
        visibilidad: 'activo',
      });
      const auditorias = await client.query(
        `SELECT COUNT(*)::integer AS cantidad
           FROM registro_administradores
          WHERE tabla_destino = 'reportes'
            AND id_destino = $1
            AND accion = 'donacion_reporte'`,
        [reporte],
      );
      expect(Number(auditorias.rows[0].cantidad)).toBe(1);

      const reporteElegible = await prepararReporte(
        client,
        admin.rows[0].id,
        categoria.rows[0].id,
        null,
        `fixture-016-${randomUUID()}`,
      );
      const reporteConflictivo = await prepararReporte(
        client,
        admin.rows[0].id,
        categoria.rows[0].id,
        null,
        `fixture-016-${randomUUID()}`,
      );
      await client.query(
        `UPDATE reportes SET estado = 'devuelto'
          WHERE id = $1`,
        [reporteConflictivo],
      );
      await expect(
        crearProcesoDonacion(
          { id: admin.rows[0].id },
          {
            destinatario: 'Institución de prueba',
            fecha_entrega: '2026-12-04',
            reporte_ids: [reporteElegible, reporteConflictivo],
            idempotencia_clave: `fixture-016-${randomUUID()}`,
          },
        ),
      ).rejects.toMatchObject({ status: 409 });
      const sinCambio = await client.query(
        'SELECT estado FROM reportes WHERE id = $1',
        [reporteElegible],
      );
      expect(sinCambio.rows[0].estado).toBe('en_servicios');
    });
  });

  test('protege las rutas de donación para el rol admin', async () => {
    await conTransaccionPrueba(async (client) => {
      const cuentas = await client.query<{ id: number; rol: string }>(
        `SELECT id, rol FROM administradores
          WHERE activo = TRUE AND rol IN ('admin', 'personal_servicios')
          ORDER BY CASE rol WHEN 'admin' THEN 1 ELSE 2 END, id ASC`,
      );
      const admin = cuentas.rows.find((fila) => fila.rol === 'admin');
      const servicios = cuentas.rows.find((fila) => fila.rol === 'personal_servicios');
      expect(admin).toBeDefined();
      expect(servicios).toBeDefined();
      const token = (id: number, rol: string) =>
        jwt.sign(
          { sub: String(id), ambito: 'administrador', rol },
          cargarConfiguracionJwt().secret,
          { algorithm: 'HS256', issuer: 'FindU', expiresIn: '1h' },
        );

      await request(app)
        .get('/administradores/donaciones')
        .set('Authorization', `Bearer ${token(admin!.id, 'admin')}`)
        .expect(200);
      await request(app)
        .get('/administradores/donaciones')
        .set('Authorization', `Bearer ${token(servicios!.id, 'personal_servicios')}`)
        .expect(403);
    });
  });
});
