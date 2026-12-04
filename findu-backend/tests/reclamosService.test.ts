jest.mock('../config/database', () => ({
  query: jest.fn(),
  connect: jest.fn(),
  end: jest.fn(),
}));

import poolReal = require('../config/database');
import {
  crearReclamo,
  listarReclamosAdministrativos,
  obtenerReclamoPropio,
  resolverReclamo,
} from '../services/reclamoService';

const pool = poolReal as unknown as {
  query: jest.Mock;
  connect: jest.Mock;
};

const fecha = new Date('2026-11-30T12:00:00.000Z');

function clienteConRespuestas(...respuestas: Array<{ rows?: unknown[]; rowCount?: number }>) {
  const client = {
    query: jest.fn(),
    release: jest.fn(),
  };
  client.query.mockImplementation(async () => respuestas.shift() ?? { rows: [], rowCount: 0 });
  pool.connect.mockResolvedValue(client);
  return client;
}

describe('núcleo de reclamos', () => {
  beforeEach(() => jest.clearAllMocks());

  test('crea una única fila pendiente bajo lock y devuelve proyección normalizada', async () => {
    const client = clienteConRespuestas(
      { rows: [] },
       { rows: [{ id: 4, tipo_reporte: 'encontrado', estado: 'encontrado', activo: true, visibilidad: 'activo' }] },
      { rows: [] },
      { rows: [{ cantidad: '9' }] },
      { rows: [{ id: 21, reporte_id: 4, estado: 'pendiente', fecha_creacion: fecha, fecha_actualizacion: fecha }] },
      { rows: [] },
      { rows: [] },
    );

    await expect(crearReclamo(4, 7, {})).resolves.toEqual({
      creado: true,
      reclamo: {
        id: 21,
        reporte_id: 4,
        estado: 'pendiente',
        fecha_creacion: fecha.toISOString(),
        fecha_actualizacion: fecha.toISOString(),
      },
    });
    expect(client.query.mock.calls.map((llamada) => String(llamada[0]))).toEqual(
      expect.arrayContaining([
        expect.stringContaining('FOR UPDATE'),
        expect.stringContaining('COALESCE(estado'),
        expect.stringContaining('INSERT INTO reclamos'),
      ]),
    );
  });

  test.each(['rechazado', 'cancelado'])(
    'bloquea permanentemente una fila propia %s antes de evaluar cupo',
    async (estado) => {
      const client = clienteConRespuestas(
        { rows: [] },
         { rows: [{ id: 4, tipo_reporte: 'encontrado', estado: 'encontrado', activo: true, visibilidad: 'activo' }] },
        { rows: [{ id: 21, reporte_id: 4, usuario_id: 7, estado, fecha_creacion: fecha, fecha_actualizacion: fecha }] },
      );
      await expect(crearReclamo(4, 7, {})).rejects.toMatchObject({ status: 409 });
      expect(client.query.mock.calls.some((llamada) => String(llamada[0]).includes('COUNT'))).toBe(false);
    },
  );

  test.each(['pendiente', 'aprobado'])(
    'es idempotente para reclamo propio %s sin nueva escritura',
    async (estado) => {
      const client = clienteConRespuestas(
        { rows: [] },
       { rows: [{ id: 4, tipo_reporte: 'encontrado', estado: 'encontrado', activo: true, visibilidad: 'activo' }] },
        { rows: [{ id: 21, reporte_id: 4, usuario_id: 7, estado, fecha_creacion: fecha, fecha_actualizacion: fecha }] },
      );
      await expect(crearReclamo(4, 7, undefined)).resolves.toMatchObject({
        creado: false,
        reclamo: { id: 21, estado },
      });
      expect(client.query.mock.calls.some((llamada) => String(llamada[0]).includes('INSERT INTO reclamos'))).toBe(false);
    },
  );

  test('rechaza al autor antes de consultar idempotencia, cupo o escribir', async () => {
    const client = clienteConRespuestas(
      { rows: [] },
      { rows: [{
        id: 4,
        usuario_id: 7,
        tipo_reporte: 'encontrado',
        estado: 'encontrado',
        activo: true,
        visibilidad: 'activo',
      }] },
    );

    await expect(crearReclamo(4, 7, {})).rejects.toMatchObject({
      status: 403,
      message: 'No puedes reclamar tu propio reporte',
    });
    const sql = client.query.mock.calls.map((llamada) => String(llamada[0])).join('\n');
    expect(sql).toContain('usuario_id');
    expect(sql).not.toContain('FROM reclamos');
    expect(sql).not.toContain('INSERT INTO notificaciones');
    expect(sql).not.toContain('INSERT INTO reclamos');
  });

  test('permite reclamar un reporte administrativo sin autor', async () => {
    const client = clienteConRespuestas(
      { rows: [] },
      { rows: [{
        id: 4,
        usuario_id: null,
        tipo_reporte: 'encontrado',
        estado: 'encontrado',
        activo: true,
        visibilidad: 'activo',
      }] },
      { rows: [] },
      { rows: [{ cantidad: '0' }] },
      { rows: [{ id: 22, reporte_id: 4, usuario_id: 7, estado: 'pendiente', fecha_creacion: fecha, fecha_actualizacion: fecha }] },
      { rows: [] },
      { rows: [] },
    );

    await expect(crearReclamo(4, 7, {})).resolves.toMatchObject({
      creado: true,
      reclamo: { id: 22, estado: 'pendiente' },
    });
  });

  test('bloquea cupo normalizado de 10 y legado mayor a 10', async () => {
    for (const cantidad of ['10', '12']) {
      const client = clienteConRespuestas(
        { rows: [] },
         { rows: [{ id: 4, tipo_reporte: 'encontrado', estado: 'encontrado', activo: true, visibilidad: 'activo' }] },
        { rows: [] },
        { rows: [{ cantidad }] },
        { rows: [] },
      );
      await expect(crearReclamo(4, 7, {})).rejects.toMatchObject({ status: 409 });
      expect(client.query.mock.calls.some((llamada) => String(llamada[0]).includes('INSERT INTO reclamos'))).toBe(false);
    }
  });

  test('consulta propia no expone filas ajenas y calcula el límite en servidor', async () => {
    pool.query
       .mockResolvedValueOnce({ rows: [{ id: 4, tipo_reporte: 'encontrado', estado: 'encontrado', activo: true, visibilidad: 'activo' }] })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ aprobado: false, pendientes: '10' }] });
    await expect(obtenerReclamoPropio(4, 7, {})).resolves.toEqual({
      reclamos: [],
      reclamable: false,
      motivo_no_reclamable: 'limite_pendientes',
    });
    expect(pool.query.mock.calls[1][1]).toEqual([4, 7]);
  });

  test('resuelve pendiente, conserva otros pendientes y registra auditoría', async () => {
    const client = clienteConRespuestas(
      { rows: [] },
      { rows: [{ id: 21, reporte_id: 4, usuario_id: 7, estado: 'pendiente' }] },
      { rows: [{ id: 4, titulo: 'Objeto', estado: 'en_servicios', activo: true }] },
      { rows: [{ id: 21, reporte_id: 4, usuario_id: 7, estado: 'pendiente' }] },
      { rows: [] },
      { rows: [] },
      { rows: [] },
      { rows: [{
        id: 21,
        reporte_id: 4,
        estado: 'aprobado',
        fecha_creacion: fecha,
        fecha_actualizacion: fecha,
        reporte_titulo: 'Objeto',
        reporte_estado: 'en_servicios',
        reporte_activo: true,
        reclamante_id: 7,
        reclamante_nombre: 'Persona ficticia',
      }] },
      { rows: [] },
    );
    await expect(resolverReclamo(21, 2, { estado: 'aprobado' })).resolves.toMatchObject({
      cambiado: true,
      reclamo: { id: 21, estado: 'aprobado' },
    });
    const sql = client.query.mock.calls.map((llamada) => String(llamada[0])).join('\n');
    expect(sql).toContain("accion");
    expect(sql).not.toContain("SET estado = 'rechazado'");
  });

  test('resolución no-op no escribe auditoría ni aviso', async () => {
    const client = clienteConRespuestas(
      { rows: [] },
      { rows: [{ id: 21, reporte_id: 4, usuario_id: 7, estado: 'rechazado' }] },
      { rows: [{ id: 4, titulo: 'Objeto', estado: 'en_servicios', activo: true }] },
      { rows: [{ id: 21, reporte_id: 4, usuario_id: 7, estado: 'rechazado', fecha_creacion: fecha, fecha_actualizacion: fecha }] },
      { rows: [{
        id: 21,
        reporte_id: 4,
        estado: 'rechazado',
        fecha_creacion: fecha,
        fecha_actualizacion: fecha,
        reporte_titulo: 'Objeto',
        reporte_estado: 'en_servicios',
        reporte_activo: true,
        reclamante_id: 7,
        reclamante_nombre: 'Persona ficticia',
      }] },
      { rows: [] },
    );
    await expect(resolverReclamo(21, 2, { estado: 'rechazado' })).resolves.toMatchObject({
      cambiado: false,
      reclamo: { estado: 'rechazado' },
    });
    const sql = client.query.mock.calls.map((llamada) => String(llamada[0])).join('\n');
    expect(sql).not.toContain('UPDATE reclamos');
    expect(sql).not.toContain('INSERT INTO registro_administradores');
    expect(sql).not.toContain('INSERT INTO notificaciones');
  });

  test('listado valida filtros y pagina por id descendente', async () => {
    pool.query.mockResolvedValueOnce({
      rows: [{
        id: 21,
        estado: 'pendiente',
        fecha_creacion: fecha,
        fecha_actualizacion: fecha,
        reporte_id: 4,
        reporte_titulo: 'Objeto',
        reporte_estado: 'en_servicios',
        reporte_activo: true,
        reclamante_id: 7,
        reclamante_nombre: 'Persona ficticia',
        hay_siguiente: false,
      }],
    });
    await expect(listarReclamosAdministrativos({ estado: 'pendiente', limite: '1' })).resolves.toMatchObject({
      reclamos: [{ id: 21, reclamante: { id: 7, nombre: 'Persona ficticia' } }],
      siguiente_cursor: null,
    });
    expect(String(pool.query.mock.calls[0][0])).toContain('ORDER BY r.id DESC');
    await expect(listarReclamosAdministrativos({ limite: '0' })).rejects.toMatchObject({ status: 400 });
    await expect(listarReclamosAdministrativos({ extra: 'x' })).rejects.toMatchObject({ status: 400 });
  });
});
