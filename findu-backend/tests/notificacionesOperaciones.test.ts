import pool = require('../config/database');
import { ejecutarOperacionReporte } from '../services/servicioOperacionesReportes';
import { cambiarEstadoReporte } from '../services/reportService';
import type { FilaReporte, PerfilAdministrador } from '../types/modelos';

jest.mock('../config/database', () => ({
  connect: jest.fn(),
  query: jest.fn(),
}));

const actor: PerfilAdministrador = {
  id: 7,
  nombre: 'Operador ficticio',
  correo: 'operador@example.invalid',
  rol: 'admin',
};

function reporte(usuarioId: number | null): FilaReporte {
  return {
    id: 20,
    usuario_id: usuarioId,
    administrador_id: usuarioId === null ? 7 : null,
    tipo_autor: usuarioId === null ? 'admin' : 'usuario',
    usuario_nombre: null,
    usuario_correo: null,
    administrador_nombre: null,
    tipo_reporte: 'encontrado',
    estado: 'encontrado',
    activo: true,
    titulo: 'Objeto ficticio',
    descripcion: 'Descripción ficticia',
    contacto: 'Contacto ficticio',
    categoria_id: 1,
    categoria_nombre: null,
    fecha_incidente: '2026-11-01',
    fecha: '2026-11-01 12:00',
    campus: 'principal',
    ubicacion_id: 1,
    ubicacion_nombre: null,
    ubicacion_otro: null,
    imagen: null,
  };
}

describe('notificaciones atómicas de operaciones de reportes', () => {
  beforeEach(() => jest.clearAllMocks());

  test('recepción efectiva de reporte estudiantil inserta aviso antes de commit', async () => {
    const query = jest.fn()
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({ rows: [reporte(9)] })
      .mockResolvedValueOnce({ rowCount: 1 })
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({});
    (pool.connect as jest.Mock).mockResolvedValueOnce({ query, release: jest.fn() });

    await expect(ejecutarOperacionReporte({
      id: 20,
      operacion: 'recepcion',
      actor,
    })).resolves.toMatchObject({ cambiado: true, estado: 'En servicios' });

    const sentencias = query.mock.calls.map(([sql]) => String(sql));
    const aviso = sentencias.findIndex((sql) => /INSERT INTO notificaciones/.test(sql));
    const commit = sentencias.indexOf('COMMIT');
    expect(aviso).toBeGreaterThan(0);
    expect(aviso).toBeLessThan(commit);
    expect(query.mock.calls[aviso][1]).toEqual([
      9,
      'Actualización de tu reporte',
      'Tu reporte cambió a En servicios.',
      20,
    ]);
  });

  test('reporte administrativo no crea aviso', async () => {
    const query = jest.fn()
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({ rows: [reporte(null)] })
      .mockResolvedValueOnce({ rowCount: 1 })
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({});
    (pool.connect as jest.Mock).mockResolvedValueOnce({ query, release: jest.fn() });

    await ejecutarOperacionReporte({ id: 20, operacion: 'recepcion', actor });

    expect(query.mock.calls.some(([sql]) => /INSERT INTO notificaciones/.test(String(sql))))
      .toBe(false);
  });

  test('fallo del aviso revierte la transición primaria', async () => {
    const errorAviso = new Error('fallo de aviso simulado');
    const query = jest.fn()
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({ rows: [reporte(9)] })
      .mockResolvedValueOnce({ rowCount: 1 })
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({})
      .mockRejectedValueOnce(errorAviso)
      .mockResolvedValueOnce({});
    (pool.connect as jest.Mock).mockResolvedValueOnce({ query, release: jest.fn() });

    await expect(ejecutarOperacionReporte({
      id: 20,
      operacion: 'recepcion',
      actor,
    })).rejects.toBe(errorAviso);

    expect(query).toHaveBeenLastCalledWith('ROLLBACK');
  });

  test.each([
    {
      operacion: 'devolucion' as const,
      estadoFinal: 'Devuelto',
      payload: {
        nombre_receptor: 'Receptor ficticio',
        referencia_comprobante: 'REF-TEST',
      },
    },
    {
      operacion: 'donacion' as const,
      estadoFinal: 'Donado',
      payload: undefined,
    },
  ])('$operacion efectiva crea aviso para el autor estudiante', async ({
    operacion,
    estadoFinal,
    payload,
  }) => {
    const fila = { ...reporte(9), estado: 'en_servicios' as const };
    const query = jest.fn(async (sql: string, _valores?: unknown[]) => {
      if (/SELECT id, usuario_id,.+FROM reportes/s.test(sql)) return { rows: [fila] };
      if (/UPDATE reportes/.test(sql)) return { rowCount: 1, rows: [] };
      return { rows: [] };
    });
    (pool.connect as jest.Mock).mockResolvedValueOnce({ query, release: jest.fn() });

    await expect(ejecutarOperacionReporte({
      id: 20,
      operacion,
      actor,
      payload,
    })).resolves.toMatchObject({ cambiado: true, estado: estadoFinal });

    const llamadaAviso = query.mock.calls.find(([sql]) =>
      /INSERT INTO notificaciones/.test(String(sql)),
    );
    expect(llamadaAviso?.[1]?.[2]).toBe(`Tu reporte cambió a ${estadoFinal}.`);
  });

  test('cierre efectivo del perdido crea aviso vinculado al reporte mutado', async () => {
    const perdido = {
      ...reporte(9),
      id: 20,
      tipo_reporte: 'perdido' as const,
      estado: 'perdido' as const,
    };
    const encontrado = {
      ...reporte(null),
      id: 21,
      estado: 'devuelto' as const,
    };
    const query = jest.fn(async (sql: string, _valores?: unknown[]) => {
      if (/WHERE id = ANY/.test(sql)) return { rows: [perdido, encontrado] };
      if (/accion = 'cierre_reporte'/.test(sql) && /id_destino = \$1/.test(sql)) {
        return { rows: [] };
      }
      if (/accion = 'devolucion_reporte'/.test(sql)) {
        return {
          rows: [{
            id: 55,
            detalles: {
              nombre_receptor: 'Receptor ficticio',
              referencia_comprobante: 'REF-TEST',
            },
          }],
        };
      }
      if (/UPDATE reportes/.test(sql)) return { rowCount: 1, rows: [] };
      return { rows: [] };
    });
    (pool.connect as jest.Mock).mockResolvedValueOnce({ query, release: jest.fn() });

    await expect(ejecutarOperacionReporte({
      id: 20,
      operacion: 'cierre',
      actor,
      payload: { reporte_encontrado_id: 21 },
    })).resolves.toMatchObject({ cambiado: true, estado: 'Devuelto' });

    const llamadaAviso = query.mock.calls.find(([sql]) =>
      /INSERT INTO notificaciones/.test(String(sql)),
    );
    expect(llamadaAviso?.[1]).toEqual([
      9,
      'Actualización de tu reporte',
      'Tu reporte cambió a Devuelto.',
      20,
    ]);
  });

  test('cambiarEstadoReporte legado permanece sin hook de notificaciones', async () => {
    (pool.query as jest.Mock).mockResolvedValueOnce({
      rows: [{ id: 7, rol: 'personal_servicios' }],
    });
    const query = jest.fn()
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({
        rows: [{ id: 20, tipo_reporte: 'encontrado', estado: 'encontrado' }],
      })
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({});
    (pool.connect as jest.Mock).mockResolvedValueOnce({ query, release: jest.fn() });

    await cambiarEstadoReporte({
      reporteId: 20,
      estado: 'en_servicios',
      administradorId: 7,
    });

    expect(query.mock.calls.some(([sql]) => /notificaciones/.test(String(sql)))).toBe(false);
  });
});
