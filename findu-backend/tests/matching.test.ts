jest.mock('../config/database', () => ({
  query: jest.fn(),
  connect: jest.fn(),
}));

import poolReal = require('../config/database');
import {
  expirarCoincidenciasPendientes,
  procesarReporte,
} from '../services/matchingService';
import { cargarConfiguracionAi } from '../config/ai';

const pool = poolReal as unknown as { query: jest.Mock; connect: jest.Mock };

describe('matching semántico', () => {
  beforeEach(() => jest.clearAllMocks());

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
          { id: 3, tipo_reporte: 'perdido', estado: 'perdido', activo: true },
          { id: 8, tipo_reporte: 'encontrado', estado: 'encontrado', activo: true },
        ],
      })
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
    expect(client.query.mock.calls[2][0]).toContain("WHERE coincidencias.estado = 'pendiente'");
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
