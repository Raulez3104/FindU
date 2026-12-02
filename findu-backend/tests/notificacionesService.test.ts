jest.mock('../config/database', () => ({
  query: jest.fn(),
}));

import poolReal = require('../config/database');
import {
  crearNotificacionCambioEstado,
  crearNotificacionCoincidencia,
  crearNotificacionReclamo,
  listarNotificaciones,
  marcarNotificacionLeida,
} from '../services/notificationService';

const pool = poolReal as unknown as { query: jest.Mock };

describe('servicio de notificaciones internas', () => {
  beforeEach(() => jest.clearAllMocks());

  test('crea el aviso de coincidencia sin incluir PII', async () => {
    const acceso = { query: jest.fn().mockResolvedValue({ rows: [{ id: 5 }] }) };

    await crearNotificacionCoincidencia(acceso, {
      usuarioId: 11,
      reporteEncontradoId: 22,
      coincidenciaId: 33,
    });

    expect(acceso.query).toHaveBeenCalledWith(
      expect.stringContaining('INSERT INTO notificaciones'),
      [
        11,
        'Posible coincidencia disponible',
        'Hay una posible coincidencia relacionada con uno de tus reportes. Revísala en FindU.',
        22,
        33,
      ],
    );
  });

  test('crea el aviso de cambio con etiqueta presentada y fallback seguro', async () => {
    const acceso = { query: jest.fn().mockResolvedValue({ rows: [{ id: 6 }] }) };

    await crearNotificacionCambioEstado(acceso, {
      usuarioId: 12,
      reporteId: 23,
      estado: 'Devuelto',
    });
    await crearNotificacionCambioEstado(acceso, {
      usuarioId: 12,
      reporteId: 23,
      estado: null,
    });

    expect(acceso.query.mock.calls[0][1]).toEqual([
      12,
      'Actualización de tu reporte',
      'Tu reporte cambió a Devuelto.',
      23,
    ]);
    expect(acceso.query.mock.calls[1][1][2]).toBe('Tu reporte fue actualizado.');
  });

  test.each([
    ['registrado', 'Reclamo registrado', 'Apersónate en Servicios Estudiantiles con comprobantes de propiedad para continuar con tu reclamo.'],
    ['aprobado', 'Actualización de tu reclamo', 'Tu reclamo fue aprobado por Servicios Estudiantiles.'],
    ['rechazado', 'Actualización de tu reclamo', 'Tu reclamo fue rechazado.'],
    ['auto_rechazado', 'Actualización de tu reclamo', 'Tu reclamo fue rechazado porque el objeto fue devuelto o donado.'],
    ['auto_cancelado', 'Actualización de tu reclamo', 'Tu reclamo fue cancelado porque el reporte fue archivado.'],
  ] as const)('crea aviso de reclamo %s sin confirmar propiedad', async (
    resultado,
    titulo,
    mensaje,
  ) => {
    const acceso = { query: jest.fn().mockResolvedValue({ rows: [] }) };
    await crearNotificacionReclamo(acceso, {
      usuarioId: 12,
      reporteId: 23,
      resultado,
    });
    expect(acceso.query).toHaveBeenCalledWith(
      expect.stringContaining("'reclamo'"),
      [12, titulo, mensaje, 23],
    );
    expect(String(acceso.query.mock.calls[0][0])).toContain('coincidencia_id, leido');
    expect(String(acceso.query.mock.calls[0][0])).toContain('NULL, FALSE');
  });

  test('lista con la misma expresión normalizada para proyección, cursor y orden', async () => {
    pool.query.mockResolvedValueOnce({
      rows: [{
        id: 9,
        titulo: 'Aviso',
        mensaje: 'Mensaje',
        tipo: 'sistema',
        reporte_relacionado_id: null,
        leido: false,
        fecha_creacion: new Date('2026-11-28T10:20:30.123Z'),
      }],
    });

    const resultado = await listarNotificaciones(3, {
      limite: '10',
      cursor_fecha: '2026-11-28T10:20:30.123Z',
      cursor_id: '10',
    });

    const sql = pool.query.mock.calls[0][0] as string;
    expect(sql.match(/date_trunc\('milliseconds', COALESCE\(fecha_creacion, TIMESTAMPTZ 'epoch'\)\)/g))
      .toHaveLength(3);
    expect(pool.query.mock.calls[0][1]).toEqual([
      3,
      11,
      '2026-11-28T10:20:30.123Z',
      10,
    ]);
    expect(resultado.notificaciones).toHaveLength(1);
    expect(resultado.siguiente_cursor).toBeNull();
  });

  test.each([
    { limite: '0' },
    { limite: '51' },
    { limite: '1.5' },
    { cursor_fecha: '2026-11-28T10:20:30Z', cursor_id: '1' },
    { cursor_fecha: '2026-11-28T10:20:30.123Z' },
    { cursor_id: '1' },
    { cursor_fecha: '2026-11-28T10:20:30.123Z', cursor_id: '0' },
  ])('rechaza parámetros inválidos: %j', async (parametros) => {
    await expect(listarNotificaciones(3, parametros)).rejects.toMatchObject({
      status: 400,
      message: 'Parámetros de notificaciones inválidos',
    });
    expect(pool.query).not.toHaveBeenCalled();
  });

  test('marca solo la notificación propia y es idempotente', async () => {
    pool.query.mockResolvedValueOnce({ rows: [{ id: 8, leido: true }] });
    await expect(marcarNotificacionLeida(4, '8', {})).resolves.toEqual({
      id: 8,
      leido: true,
    });
    expect(pool.query.mock.calls[0][1]).toEqual([8, 4]);
  });

  test.each([null, [], { extra: true }])('rechaza cuerpo PATCH inválido: %j', async (cuerpo) => {
    await expect(marcarNotificacionLeida(4, '8', cuerpo)).rejects.toMatchObject({
      status: 400,
      message: 'Parámetros de notificaciones inválidos',
    });
  });

  test.each(['0', '-1', 'abc', '2147483648'])('oculta ID inválido como 404: %s', async (id) => {
    await expect(marcarNotificacionLeida(4, id, {})).rejects.toMatchObject({
      status: 404,
      message: 'Notificación no encontrada',
    });
  });

  test('oculta notificación inexistente o ajena como 404', async () => {
    pool.query.mockResolvedValueOnce({ rows: [] });
    await expect(marcarNotificacionLeida(4, '8', undefined)).rejects.toMatchObject({
      status: 404,
      message: 'Notificación no encontrada',
    });
  });
});
