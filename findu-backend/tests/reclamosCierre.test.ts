jest.mock('../config/database', () => ({
  query: jest.fn(),
  connect: jest.fn(),
  end: jest.fn(),
}));

import pool = require('../config/database');
import { cerrarReclamosPendientes } from '../services/reclamoService';
import { ejecutarOperacionReporte } from '../services/servicioOperacionesReportes';
import { ejecutarDevolucionIntegrada } from '../services/servicioOperacionesReportes';
import type { FilaReporte, PerfilAdministrador } from '../types/modelos';

const actor: PerfilAdministrador = {
  id: 7,
  nombre: 'Operador ficticio',
  correo: 'operador@example.invalid',
  rol: 'admin',
};

function reporte(estado: FilaReporte['estado'] = 'en_servicios'): FilaReporte {
  return {
    id: 20,
    usuario_id: null,
    administrador_id: 7,
    tipo_autor: 'admin',
    usuario_nombre: null,
    usuario_correo: null,
    administrador_nombre: 'Operador ficticio',
    tipo_reporte: 'encontrado',
    estado,
    activo: true,
    titulo: 'Objeto ficticio',
    descripcion: 'Descripción ficticia',
    contacto: 'Contacto ficticio',
    categoria_id: 1,
    categoria_nombre: 'Categoría ficticia',
    fecha_incidente: '2026-11-01',
    fecha: '2026-11-01 12:00',
    campus: 'principal',
    ubicacion_id: 1,
    ubicacion_nombre: 'Ubicación ficticia',
    ubicacion_otro: null,
    imagen: null,
  };
}

describe('cierre atómico de reclamos pendientes', () => {
  beforeEach(() => jest.clearAllMocks());

  test.each([
    {
      estado: 'rechazado' as const,
      mensaje: 'Tu reclamo fue rechazado porque el objeto fue devuelto o donado.',
    },
    {
      estado: 'cancelado' as const,
      mensaje: 'Tu reclamo fue cancelado porque el reporte fue archivado.',
    },
  ])('cambia solo pendientes normalizados a $estado, avisa afectados y audita una vez', async ({
    estado,
    mensaje,
  }) => {
    const acceso = {
      query: jest.fn()
        .mockResolvedValueOnce({
          rows: [
            { id: 31, usuario_id: 8 },
            { id: 32, usuario_id: 9 },
          ],
          rowCount: 2,
        })
        .mockResolvedValue({ rows: [], rowCount: 1 }),
    };

    await expect(cerrarReclamosPendientes(acceso, {
      reporteId: 20,
      administradorId: 7,
      estado,
    })).resolves.toBe(2);

    const sentencias = acceso.query.mock.calls.map(([sql]) => String(sql));
    expect(sentencias[0]).toContain("COALESCE(estado, 'pendiente') = 'pendiente'");
    expect(sentencias[0]).toContain('RETURNING id, usuario_id');
    expect(acceso.query.mock.calls[0][1]).toEqual([estado, 20]);
    expect(sentencias.filter((sql) => /INSERT INTO notificaciones/.test(sql))).toHaveLength(2);
    expect(acceso.query.mock.calls[1][1]).toEqual([
      8,
      'Actualización de tu reclamo',
      mensaje,
      20,
    ]);
    expect(acceso.query.mock.calls[2][1]).toEqual([
      9,
      'Actualización de tu reclamo',
      mensaje,
      20,
    ]);
    expect(sentencias.filter((sql) => /INSERT INTO registro_administradores/.test(sql)))
      .toHaveLength(1);
    expect(acceso.query.mock.calls[3][1]).toEqual([
      7,
      20,
      JSON.stringify({ estado_destino: estado, cantidad: 2 }),
    ]);
  });

  test('sin pendientes afectados no inserta avisos ni auditoría', async () => {
    const acceso = {
      query: jest.fn().mockResolvedValueOnce({ rows: [], rowCount: 0 }),
    };
    await expect(cerrarReclamosPendientes(acceso, {
      reporteId: 20,
      administradorId: 7,
      estado: 'rechazado',
    })).resolves.toBe(0);
    expect(acceso.query).toHaveBeenCalledTimes(1);
  });

  test.each([
    ['donacion' as const, undefined, 'rechazado'],
    ['archivo' as const, undefined, 'cancelado'],
  ])('%s efectiva ejecuta el cierre de reclamos en el mismo cliente antes del commit', async (
    operacion,
    payload,
    estadoDestino,
  ) => {
    const query = jest.fn(async (sql: string, _valores?: unknown[]) => {
      if (/SELECT id, usuario_id,.+FROM reportes/s.test(sql)) {
        return { rows: [reporte()] };
      }
      if (/UPDATE reportes/.test(sql)) return { rows: [], rowCount: 1 };
      if (/UPDATE reclamos/.test(sql)) {
        return { rows: [{ id: 31, usuario_id: 8 }], rowCount: 1 };
      }
      return { rows: [], rowCount: 1 };
    });
    (pool.connect as jest.Mock).mockResolvedValueOnce({
      query,
      release: jest.fn(),
    });

    await expect(ejecutarOperacionReporte({
      id: 20,
      operacion,
      actor,
      payload,
    })).resolves.toMatchObject({ cambiado: true });

    const sentencias = query.mock.calls.map(([sql]) => String(sql));
    const cierre = sentencias.findIndex((sql) => /UPDATE reclamos/.test(sql));
    const commit = sentencias.indexOf('COMMIT');
    expect(cierre).toBeGreaterThan(0);
    expect(cierre).toBeLessThan(commit);
    expect(query.mock.calls[cierre][1]).toEqual([estadoDestino, 20]);
  });

  test('devolución integrada aprueba/cierra pendientes y mantiene locks antes del commit', async () => {
    const query = jest.fn(async (sql: string) => {
      if (sql === 'BEGIN' || sql === 'COMMIT' || sql === 'ROLLBACK') {
        return { rows: [], rowCount: 1 };
      }
      if (/FROM reportes/.test(sql) && /FOR UPDATE/.test(sql)) {
        return { rows: [reporte()] };
      }
      if (/FROM reclamos/.test(sql) && /FOR UPDATE/.test(sql)) {
        return { rows: [{ id: 31, reporte_id: 20, usuario_id: 8, estado: 'pendiente' }] };
      }
      if (/FROM coincidencias/.test(sql) && /FOR UPDATE/.test(sql)) {
        return { rows: [] };
      }
      if (/UPDATE reclamos/.test(sql)) {
        return { rows: [{ id: 31, usuario_id: 8 }], rowCount: 1 };
      }
      return { rows: [], rowCount: 1 };
    });
    (pool.connect as jest.Mock).mockResolvedValueOnce({
      query,
      release: jest.fn(),
    });

    await expect(ejecutarDevolucionIntegrada({
      id: 20,
      actor,
      payload: {
        nombre_receptor: 'Receptor ficticio',
        referencia_comprobante: 'REF-FICTICIA',
        sin_contraparte: true,
        motivo_sin_contraparte: 'Retiro presencial',
      },
    })).resolves.toMatchObject({ cambiado: true });

    const sentencias = query.mock.calls.map(([sql]) => String(sql));
    const locks = sentencias
      .filter((sql) => /FROM (reportes|reclamos|coincidencias)/.test(sql) && /FOR UPDATE/.test(sql))
      .map((sql) => /FROM (reportes|reclamos|coincidencias)/.exec(sql)?.[1]);
    expect(locks).toEqual(['reportes', 'reclamos', 'coincidencias']);
    expect(sentencias.indexOf('COMMIT')).toBeGreaterThan(sentencias.findIndex((sql) => /UPDATE reclamos/.test(sql)));
  });
});
