jest.mock('../config/database', () => ({
  query: jest.fn(),
  connect: jest.fn(),
}));

import poolReal = require('../config/database');
import {
  expirarCoincidenciasPendientes,
  guardarCoincidenciaSegura,
  procesarReporte,
  programarProcesamientoReporte,
} from '../services/matchingService';
import { cargarConfiguracionAi } from '../config/ai';

const pool = poolReal as unknown as { query: jest.Mock; connect: jest.Mock };

describe('matching semántico', () => {
  beforeEach(() => jest.clearAllMocks());

  test('la costura guarda una pareja nueva y su aviso sin administrar la transacción', async () => {
    const client = { query: jest.fn() };
    client.query
      .mockResolvedValueOnce({
        rows: [
          { id: 3, usuario_id: 17, tipo_reporte: 'perdido', estado: 'perdido', activo: true },
          { id: 8, usuario_id: 18, tipo_reporte: 'encontrado', estado: 'encontrado', activo: true },
        ],
      })
      .mockResolvedValueOnce({ rows: [{ id: 44 }] })
      .mockResolvedValueOnce({ rows: [{ id: 70 }] });

    const insertadas = await guardarCoincidenciaSegura(client as never, {
      origenId: 8,
      candidatoId: 3,
      puntuacion: 0.91,
    });

    expect(insertadas).toBe(1);
    expect(client.query.mock.calls.map(([sql]) => String(sql)))
      .not.toEqual(expect.arrayContaining(['BEGIN', 'COMMIT', 'ROLLBACK']));
    expect(client.query.mock.calls[1][1]).toEqual([3, 8, 0.91]);
    expect(client.query.mock.calls[2][1]).toEqual([
      17,
      'Posible coincidencia disponible',
      'Hay una posible coincidencia relacionada con uno de tus reportes. Revísala en FindU.',
      8,
      44,
    ]);
  });

  test('la costura devuelve cero en conflicto, actualiza solo pendiente y no duplica aviso', async () => {
    const client = { query: jest.fn() };
    client.query
      .mockResolvedValueOnce({
        rows: [
          { id: 3, usuario_id: 17, tipo_reporte: 'perdido', estado: 'perdido', activo: true },
          { id: 8, usuario_id: 18, tipo_reporte: 'encontrado', estado: 'encontrado', activo: true },
        ],
      })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rowCount: 1, rows: [] });

    const insertadas = await guardarCoincidenciaSegura(client as never, {
      origenId: 8,
      candidatoId: 3,
      puntuacion: 0.91,
    });

    expect(insertadas).toBe(0);
    expect(client.query.mock.calls[2][0]).toContain("AND estado = 'pendiente'");
    expect(client.query.mock.calls.some(([sql]) => /INSERT INTO notificaciones/.test(String(sql))))
      .toBe(false);
  });

  test('omite de forma controlada un reporte cuya categoría no tiene etiqueta legible', async () => {
    const advertir = jest.fn();
    pool.query.mockResolvedValueOnce({
      rows: [{ id: 4, titulo: 'Llaves', descripcion: 'Dos llaves', categoria_nombre: null }],
    });
    const generar = jest.fn();
    await procesarReporte(4, {
      generar,
      advertir,
      configuracion: cargarConfiguracionAi({ GEMINI_API_KEY: 'prueba' }),
    });
    expect(generar).not.toHaveBeenCalled();
    expect(advertir).toHaveBeenCalledWith(expect.stringContaining('categoría'));
  });

  test('genera, persiste y normaliza pares sin filtros duros de campus o categoría', async () => {
    const client = { query: jest.fn(), release: jest.fn() };
    pool.query
      .mockResolvedValueOnce({
        rows: [{
          id: 8, titulo: 'Mochila', descripcion: 'Negra', categoria_nombre: 'Bolsos',
          tipo_reporte: 'encontrado',
        }],
      })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ id: 3, similitud: 0.91 }] });
    pool.connect.mockResolvedValue(client);
    client.query
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({
        rows: [
          { id: 3, usuario_id: 17, tipo_reporte: 'perdido', estado: 'perdido', activo: true },
          { id: 8, tipo_reporte: 'encontrado', estado: 'encontrado', activo: true },
        ],
      })
      .mockResolvedValueOnce({ rows: [{ id: 44 }] })
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({});

    await procesarReporte(8, {
      generar: jest.fn().mockResolvedValue(Array(1536).fill(0.2)),
      configuracion: cargarConfiguracionAi({ GEMINI_API_KEY: 'prueba' }),
    });

    const consultaCandidatos = pool.query.mock.calls[2][0] as string;
    expect(consultaCandidatos).toContain("<=>");
    expect(consultaCandidatos).not.toMatch(/campus\s*=/i);
    expect(consultaCandidatos).not.toMatch(/categoria_id\s*=/i);
    expect(client.query.mock.calls[2][1]).toEqual([3, 8, 0.91]);
    expect(client.query.mock.calls[2][0]).toContain('DO NOTHING');
    expect(client.query.mock.calls[3][1]).toEqual([
      17,
      'Posible coincidencia disponible',
      'Hay una posible coincidencia relacionada con uno de tus reportes. Revísala en FindU.',
      8,
      44,
    ]);
    expect(pool.query.mock.calls[1][0]).toContain('INSERT INTO reporte_embeddings');
  });

  test('reactivación reutiliza un embedding compatible y no llama al proveedor', async () => {
    const vector = `[${Array(1536).fill(0.2).join(',')}]`;
    pool.query
      .mockResolvedValueOnce({
        rows: [{
          id: 8, titulo: 'Mochila', descripcion: 'Negra', categoria_nombre: 'Bolsos',
          tipo_reporte: 'encontrado', activo: true, visibilidad: 'activo',
        }],
      })
      .mockResolvedValueOnce({
        rows: [{ incrustacion_texto: vector }],
      })
      .mockResolvedValueOnce({ rows: [] });
    const generar = jest.fn();

    await procesarReporte(8, {
      generar,
      reutilizarEmbeddingExistente: true,
      configuracion: cargarConfiguracionAi({ GEMINI_API_KEY: 'prueba' }),
    });

    expect(generar).not.toHaveBeenCalled();
    expect(pool.query.mock.calls[1][0]).toContain('vector_dims');
    expect(pool.query.mock.calls[1][1]).toEqual([8, 'gemini-embedding-001', 1536]);
    expect(pool.query.mock.calls.some(([sql]) => /INSERT INTO reporte_embeddings/i.test(String(sql))))
      .toBe(false);
  });

  test('reactivación genera y persiste solo cuando falta un embedding compatible', async () => {
    pool.query
      .mockResolvedValueOnce({
        rows: [{
          id: 8, titulo: 'Mochila', descripcion: 'Negra', categoria_nombre: 'Bolsos',
          tipo_reporte: 'encontrado', activo: true, visibilidad: 'activo',
        }],
      })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({ rows: [] });
    const generar = jest.fn().mockResolvedValue(Array(1536).fill(0.2));

    await procesarReporte(8, {
      generar,
      reutilizarEmbeddingExistente: true,
      configuracion: cargarConfiguracionAi({ GEMINI_API_KEY: 'prueba' }),
    });

    expect(generar).toHaveBeenCalledTimes(1);
    expect(pool.query.mock.calls[2][0]).toContain('INSERT INTO reporte_embeddings');
  });

  test('el procesamiento post-commit propaga la opción exclusiva de reactivación', async () => {
    const ejecutar = jest.fn().mockResolvedValue(undefined);
    programarProcesamientoReporte(
      8,
      { reutilizarEmbeddingExistente: true },
      ejecutar,
      jest.fn(),
    );
    await new Promise<void>((resolve) => setImmediate(resolve));

    expect(ejecutar).toHaveBeenCalledWith(8, {
      reutilizarEmbeddingExistente: true,
    });
  });

  test('reprocesa solo una pareja pendiente sin crear otro aviso', async () => {
    const client = { query: jest.fn(), release: jest.fn() };
    pool.query
      .mockResolvedValueOnce({
        rows: [{
          id: 8, titulo: 'Mochila', descripcion: 'Negra', categoria_nombre: 'Bolsos',
          tipo_reporte: 'encontrado',
        }],
      })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ id: 3, similitud: 0.91 }] });
    pool.connect.mockResolvedValue(client);
    client.query
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({
        rows: [
          { id: 3, usuario_id: 17, tipo_reporte: 'perdido', estado: 'perdido', activo: true },
          { id: 8, usuario_id: 18, tipo_reporte: 'encontrado', estado: 'encontrado', activo: true },
        ],
      })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rowCount: 1, rows: [] })
      .mockResolvedValueOnce({});

    await procesarReporte(8, {
      generar: jest.fn().mockResolvedValue(Array(1536).fill(0.2)),
      configuracion: cargarConfiguracionAi({ GEMINI_API_KEY: 'prueba' }),
    });

    expect(client.query.mock.calls[3][0]).toContain("AND estado = 'pendiente'");
    expect(client.query.mock.calls.some(([sql]) => /INSERT INTO notificaciones/.test(String(sql))))
      .toBe(false);
  });

  test('expira únicamente coincidencias pendientes dentro del acceso recibido', async () => {
    const acceso = { query: jest.fn().mockResolvedValue({ rowCount: 2 }) };
    await expirarCoincidenciasPendientes(9, acceso);
    expect(acceso.query).toHaveBeenCalledWith(expect.stringContaining("estado = 'pendiente'"), [9]);
    expect(acceso.query.mock.calls[0][0]).toContain("SET estado = 'expirada'");
  });

  test('si los reportes bloqueados ya son inelegibles revierte sin insertar coincidencia', async () => {
    const client = { query: jest.fn(), release: jest.fn() };
    pool.query
      .mockResolvedValueOnce({
        rows: [{
          id: 8, titulo: 'Mochila', descripcion: 'Negra', categoria_nombre: 'Bolsos',
          tipo_reporte: 'encontrado',
        }],
      })
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({ rows: [{ id: 3, similitud: 0.91 }] });
    pool.connect.mockResolvedValue(client);
    client.query
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({
        rows: [
          { id: 3, tipo_reporte: 'perdido', estado: 'devuelto', activo: true },
          { id: 8, tipo_reporte: 'encontrado', estado: 'encontrado', activo: true },
        ],
      })
      .mockResolvedValueOnce({});

    await procesarReporte(8, {
      generar: jest.fn().mockResolvedValue(Array(1536).fill(0.2)),
      configuracion: cargarConfiguracionAi({ GEMINI_API_KEY: 'prueba' }),
    });

    expect(client.query).toHaveBeenCalledWith('ROLLBACK');
    expect(
      client.query.mock.calls.some(([sql]) => /INSERT INTO coincidencias/.test(String(sql))),
    ).toBe(false);
  });
});
