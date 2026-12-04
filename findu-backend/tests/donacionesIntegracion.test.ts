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
  // La fixture expresa la recepción con estado "encontrado"; el trigger
  // asignar_estado_inicial_reporte() de schema.sql la normaliza a
  // "en_servicios" al tener administrador_id, que es el estado elegible.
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
  const estadoInicial = await client.query<{ estado: string }>(
    'SELECT estado FROM reportes WHERE id = $1',
    [id],
  );
  expect(estadoInicial.rows[0].estado).toBe('en_servicios');
  return id;
}

async function prepararUsuario(
  client: { query: typeof pool.query },
  etiqueta: string,
) {
  const id = randomInt(1000000000, 2000000000);
  await client.query(
    'INSERT INTO usuarios (id, nombre, correo) VALUES ($1, $2, $3)',
    [id, `Fixture ${etiqueta}`, `fixture-016-${id}@example.invalid`],
  );
  return id;
}

async function prepararReportePerdido(
  client: { query: typeof pool.query },
  usuarioId: number,
  categoriaId: number,
  titulo: string,
) {
  const id = randomInt(1000000000, 2000000000);
  await client.query(
    `INSERT INTO reportes (
       id, usuario_id, administrador_id, categoria_id, campus, ubicacion_id, ubicacion_otro,
       titulo, descripcion, contacto, tipo_reporte, estado, activo, visibilidad,
       fecha_incidente
     ) VALUES ($1, $2, NULL, $3, 'principal', NULL, 'Fixture ubicación perdida',
               $4, 'Fixture perdido para coincidencia', 'fixture-016@example.invalid',
               'perdido', 'perdido', TRUE, 'activo', '2026-01-01')`,
    [id, usuarioId, categoriaId, titulo],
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
          WHERE activo = TRUE AND rol IN ('admin', 'personal_servicios', 'superadmin')
          ORDER BY CASE rol WHEN 'admin' THEN 1 WHEN 'superadmin' THEN 2 ELSE 3 END, id ASC`,
      );
      const admin = cuentas.rows.find((fila) => fila.rol === 'admin');
      const servicios = cuentas.rows.find((fila) => fila.rol === 'personal_servicios');
      const superadmin = cuentas.rows.find((fila) => fila.rol === 'superadmin');
      expect(admin).toBeDefined();
      expect(servicios).toBeDefined();
      expect(superadmin).toBeDefined();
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
      await request(app)
        .get('/administradores/donaciones')
        .set('Authorization', `Bearer ${token(superadmin!.id, 'superadmin')}`)
        .expect(403);
      await request(app)
        .get('/administradores/donaciones')
        .expect(401);
      await request(app)
        .get('/administradores/donaciones')
        .set(
          'Authorization',
          `Bearer ${jwt.sign(
            { sub: '1', ambito: 'estudiante' },
            cargarConfiguracionJwt().secret,
            { algorithm: 'HS256', issuer: 'FindU', expiresIn: '1h' },
          )}`,
        )
        .expect(403);
      await request(app)
        .get('/administradores/donaciones/elegibles')
        .set('Authorization', `Bearer ${token(admin!.id, 'admin')}`)
        .expect(200);
      await request(app)
        .get('/administradores/donaciones/0')
        .set('Authorization', `Bearer ${token(admin!.id, 'admin')}`)
        .expect(404);
      const procesoInexistente = await client.query<{ id: number }>(
        'SELECT COALESCE(MAX(id), 0) + 1000 AS id FROM procesos_donacion',
      );
      await request(app)
        .get(`/administradores/donaciones/${procesoInexistente.rows[0].id}/pdf`)
        .set('Authorization', `Bearer ${token(admin!.id, 'admin')}`)
        .expect(404);
      await request(app)
        .get('/administradores/donaciones/pdf?desde=2026-02-30&hasta=2026-12-04')
        .set('Authorization', `Bearer ${token(admin!.id, 'admin')}`)
        .expect(400);
      await request(app)
        .get('/administradores/donaciones/pdf?desde=2026-12-01&hasta=2026-12-31')
        .set('Authorization', `Bearer ${token(admin!.id, 'admin')}`)
        .expect(400);
      await request(app)
        .get('/administradores/donaciones/pdf')
        .set('Authorization', `Bearer ${token(admin!.id, 'admin')}`)
        .expect(200)
        .expect('Content-Type', /application\/pdf/)
        .expect('Content-Disposition', 'attachment; filename="donaciones-todos-los-procesos.pdf"')
        .expect('Cache-Control', 'no-store')
        .expect('X-Content-Type-Options', 'nosniff');
      await request(app)
        .post('/administradores/donaciones')
        .set('Authorization', `Bearer ${token(admin!.id, 'admin')}`)
        .send({ destinatario: 'incompleto' })
        .expect(400);
    });
  });

  test('expone detalle y POST HTTP con reintento idempotente y PDF real del proceso', async () => {
    await conTransaccionPrueba(async (client) => {
      const admin = await client.query<{ id: number }>(
        `SELECT id FROM administradores
          WHERE rol = 'admin' AND activo = TRUE
          ORDER BY id ASC LIMIT 1`,
      );
      const categoria = await client.query<{ id: number }>(
        'SELECT id FROM categorias WHERE activo = TRUE ORDER BY id ASC LIMIT 1',
      );
      expect(admin.rows[0]).toBeDefined();
      expect(categoria.rows[0]).toBeDefined();
      const reporte = await prepararReporte(
        client,
        admin.rows[0].id,
        categoria.rows[0].id,
        null,
        `fixture-016-http-${randomUUID()}`,
      );
      const token = jwt.sign(
        { sub: String(admin.rows[0].id), ambito: 'administrador', rol: 'admin' },
        cargarConfiguracionJwt().secret,
        { algorithm: 'HS256', issuer: 'FindU', expiresIn: '1h' },
      );
      const payload = {
        destinatario: 'Institución HTTP',
        fecha_entrega: '2026-12-04',
        reporte_ids: [reporte],
        idempotencia_clave: `fixture-http-${randomUUID()}`,
      };

      const creado = await request(app)
        .post('/administradores/donaciones')
        .set('Authorization', `Bearer ${token}`)
        .send(payload)
        .expect(200);
      expect(creado.body).toMatchObject({
        cambiado: true,
        proceso: { destinatario: payload.destinatario, cantidad_objetos: 1 },
      });
      const procesoId = Number(creado.body.proceso.id);

      const detalle = await request(app)
        .get(`/administradores/donaciones/${procesoId}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200);
      expect(detalle.body.objetos).toEqual([
        expect.objectContaining({ id: reporte, imagen: null }),
      ]);

      const repetido = await request(app)
        .post('/administradores/donaciones')
        .set('Authorization', `Bearer ${token}`)
        .send(payload)
        .expect(200);
      expect(repetido.body).toMatchObject({
        cambiado: false,
        proceso: { id: procesoId },
      });

      await request(app)
        .post('/administradores/donaciones')
        .set('Authorization', `Bearer ${token}`)
        .send({ ...payload, destinatario: 'Otro destino' })
        .expect(409);

      const detalleInexistente = await client.query<{ id: number }>(
        'SELECT COALESCE(MAX(id), 0) + 1000 AS id FROM procesos_donacion',
      );
      await request(app)
        .get(`/administradores/donaciones/${detalleInexistente.rows[0].id}`)
        .set('Authorization', `Bearer ${token}`)
        .expect(404);

      const pdf = await request(app)
        .get('/administradores/donaciones/pdf')
        .set('Authorization', `Bearer ${token}`)
        .expect(200)
        .expect('Content-Type', /application\/pdf/)
        .expect('Content-Disposition', 'attachment; filename="donaciones-todos-los-procesos.pdf"')
        .expect('Cache-Control', 'no-store')
        .expect('X-Content-Type-Options', 'nosniff');
      expect(Buffer.isBuffer(pdf.body)).toBe(true);
      expect(pdf.body.subarray(0, 5).toString()).toBe('%PDF-');

      const pdfIndividual = await request(app)
        .get(`/administradores/donaciones/${procesoId}/pdf`)
        .set('Authorization', `Bearer ${token}`)
        .expect(200)
        .expect('Content-Type', /application\/pdf/)
        .expect('Content-Disposition', `attachment; filename="donacion-proceso-${procesoId}.pdf"`)
        .expect('Cache-Control', 'no-store')
        .expect('X-Content-Type-Options', 'nosniff');
      expect(Buffer.isBuffer(pdfIndividual.body)).toBe(true);
      expect(pdfIndividual.body.subarray(0, 5).toString()).toBe('%PDF-');
    });
  });

  test('rechaza IDs inexistentes, reclamos aprobados y reportes archivados sin mutar la selección', async () => {
    await conTransaccionPrueba(async (client) => {
      const admin = await client.query<{ id: number }>(
        `SELECT id FROM administradores WHERE rol = 'admin' AND activo = TRUE ORDER BY id ASC LIMIT 1`,
      );
      const categoria = await client.query<{ id: number }>(
        'SELECT id FROM categorias WHERE activo = TRUE ORDER BY id ASC LIMIT 1',
      );
      const base = await prepararReporte(
        client,
        admin.rows[0].id,
        categoria.rows[0].id,
        null,
        `fixture-016-missing-${randomUUID()}`,
      );
      const faltante = await client.query<{ id: number }>(
        'SELECT COALESCE(MAX(id), 0) + 1000 AS id FROM reportes',
      );
      await expect(
        crearProcesoDonacion(
          { id: admin.rows[0].id },
          {
            destinatario: 'Destino',
            fecha_entrega: '2026-12-04',
            reporte_ids: [base, Number(faltante.rows[0].id)],
            idempotencia_clave: `missing-${randomUUID()}`,
          },
        ),
      ).rejects.toMatchObject({
        status: 404,
        message: expect.stringContaining(`#${faltante.rows[0].id}`),
      });
      expect(
        (await client.query('SELECT estado FROM reportes WHERE id = $1', [base])).rows[0].estado,
      ).toBe('en_servicios');

      const usuario = await prepararUsuario(client, 'claim');
      const conReclamo = await prepararReporte(
        client,
        admin.rows[0].id,
        categoria.rows[0].id,
        null,
        `fixture-016-approved-${randomUUID()}`,
      );
      await client.query(
        `INSERT INTO reclamos (id, reporte_id, usuario_id, estado)
         VALUES ($1, $2, $3, 'aprobado')`,
        [randomInt(1000000000, 2000000000), conReclamo, usuario],
      );
      await expect(
        crearProcesoDonacion(
          { id: admin.rows[0].id },
          {
            destinatario: 'Destino',
            fecha_entrega: '2026-12-04',
            reporte_ids: [conReclamo],
            idempotencia_clave: `approved-${randomUUID()}`,
          },
        ),
      ).rejects.toMatchObject({
        status: 409,
        message: expect.stringContaining(`#${conReclamo}`),
      });
      expect(
        (await client.query('SELECT estado FROM reclamos WHERE reporte_id = $1', [conReclamo])).rows[0].estado,
      ).toBe('aprobado');

      for (const visibilidad of ['archivado', 'desactivado']) {
        const report = await prepararReporte(
          client,
          admin.rows[0].id,
          categoria.rows[0].id,
          null,
          `fixture-016-${visibilidad}-${randomUUID()}`,
        );
        await client.query(
          `UPDATE reportes
               SET activo = FALSE, visibilidad = $2::text,
                  visibilidad_previa_archivo = CASE WHEN $2::text = 'archivado' THEN 'activo'::text ELSE NULL::text END
            WHERE id = $1`,
          [report, visibilidad],
        );
        await expect(
          crearProcesoDonacion(
            { id: admin.rows[0].id },
            {
              destinatario: 'Destino',
              fecha_entrega: '2026-12-04',
              reporte_ids: [report],
              idempotencia_clave: `${visibilidad}-${randomUUID()}`,
            },
          ),
        ).rejects.toMatchObject({
          status: 409,
          message: expect.stringContaining(`#${report}`),
        });
      }
    });
  });

  test('rechaza reclamos pendientes una vez, expira coincidencias y conserva auditoría y no seleccionados', async () => {
    await conTransaccionPrueba(async (client) => {
      const admin = await client.query<{ id: number }>(
        `SELECT id FROM administradores WHERE rol = 'admin' AND activo = TRUE ORDER BY id ASC LIMIT 1`,
      );
      const categoria = await client.query<{ id: number }>(
        'SELECT id FROM categorias WHERE activo = TRUE ORDER BY id ASC LIMIT 1',
      );
      const usuario = await prepararUsuario(client, 'pendiente');
      const seleccionado = await prepararReporte(
        client,
        admin.rows[0].id,
        categoria.rows[0].id,
        null,
        `fixture-016-pending-${randomUUID()}`,
      );
      const noSeleccionado = await prepararReporte(
        client,
        admin.rows[0].id,
        categoria.rows[0].id,
        null,
        `fixture-016-no-seleccionado-${randomUUID()}`,
      );
      const perdido = await prepararReportePerdido(
        client,
        usuario,
        categoria.rows[0].id,
        `fixture-016-perdido-${randomUUID()}`,
      );
      const reclamoId = randomInt(1000000000, 2000000000);
      const coincidenciaId = randomInt(1000000000, 2000000000);
      await client.query(
        `INSERT INTO reclamos (id, reporte_id, usuario_id, estado)
         VALUES ($1, $2, $3, 'pendiente')`,
        [reclamoId, seleccionado, usuario],
      );
      await client.query(
        `INSERT INTO coincidencias
           (id, reporte_perdido_id, reporte_encontrado_id, puntuacion_similitud, tipo_similitud, estado)
         VALUES ($1, $2, $3, 0.8000, 'texto', 'pendiente')`,
        [coincidenciaId, perdido, seleccionado],
      );
      const clave = `pending-${randomUUID()}`;
      const payload = {
        destinatario: 'Institución pendiente',
        fecha_entrega: '2026-12-04',
        reporte_ids: [seleccionado],
        idempotencia_clave: clave,
      };
      const antes = await client.query(
        'SELECT estado, visibilidad, activo FROM reportes WHERE id = $1',
        [noSeleccionado],
      );
      await crearProcesoDonacion({ id: admin.rows[0].id }, payload);
      await crearProcesoDonacion({ id: admin.rows[0].id }, payload);

      expect(
        (await client.query('SELECT estado FROM reclamos WHERE id = $1', [reclamoId])).rows[0].estado,
      ).toBe('rechazado');
      expect(
        (await client.query(
          'SELECT COUNT(*)::integer AS cantidad FROM notificaciones WHERE usuario_id = $1 AND reporte_relacionado_id = $2',
          [usuario, seleccionado],
        )).rows[0].cantidad,
      ).toBe(1);
      expect(
        (await client.query('SELECT estado FROM coincidencias WHERE id = $1', [coincidenciaId])).rows[0].estado,
      ).toBe('expirada');
      expect(
        (await client.query(
          `SELECT COUNT(*)::integer AS cantidad
             FROM historial
            WHERE reporte_id = $1 AND accion = 'donacion'
              AND realizado_por = $2 AND valor_anterior = 'en_servicios' AND valor_nuevo = 'donado'`,
          [seleccionado, admin.rows[0].id],
        )).rows[0].cantidad,
      ).toBe(1);
      const registro = await client.query<{ id_destino: number; detalles: { proceso_id: number } }>(
        `SELECT id_destino, detalles
           FROM registro_administradores
          WHERE tabla_destino = 'reportes'
            AND id_destino = $1 AND accion = 'donacion_reporte'`,
        [seleccionado],
      );
      expect(registro.rows).toHaveLength(1);
      expect(Number(registro.rows[0].id_destino)).toBe(seleccionado);
      expect(registro.rows[0].detalles.proceso_id).toBeGreaterThan(0);
      expect(
        (await client.query(
          'SELECT estado, visibilidad, activo FROM reportes WHERE id = $1',
          [noSeleccionado],
        )).rows[0],
      ).toEqual(antes.rows[0]);
    });
  });
});
