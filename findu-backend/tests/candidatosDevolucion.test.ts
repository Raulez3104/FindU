jest.mock('../config/database', () => ({
  query: jest.fn(),
  connect: jest.fn(),
  end: jest.fn(),
}));

import pool = require('../config/database');
import { consultarCandidatosDevolucion } from '../services/servicioOperacionesReportes';

describe('candidatos de devolución integrada', () => {
  beforeEach(() => jest.clearAllMocks());

  test('devuelve 404 si el reporte encontrado no existe', async () => {
    (pool.query as jest.Mock).mockResolvedValueOnce({ rows: [] });
    await expect(consultarCandidatosDevolucion(1001, {}))
      .rejects.toMatchObject({ status: 404 });
  });

  test('devuelve 404 si reclamo_id no existe', async () => {
    (pool.query as jest.Mock)
      .mockResolvedValueOnce({ rows: [{ id: 1001, tipo_reporte: 'encontrado' }] })
      .mockResolvedValueOnce({ rows: [] });
    await expect(consultarCandidatosDevolucion(1001, { reclamo_id: 701 }))
      .rejects.toMatchObject({ status: 404 });
  });

  test('permite reclamo aprobado y aplica filtro de titular en servidor', async () => {
    (pool.query as jest.Mock)
      .mockResolvedValueOnce({ rows: [{ id: 1001, tipo_reporte: 'encontrado' }] })
      .mockResolvedValueOnce({
        rows: [{ id: 701, reporte_id: 1001, usuario_id: 3001, estado: 'aprobado' }],
      })
      .mockResolvedValueOnce({
        rows: [{
          id: 2001,
          titulo: 'Mochila azul perdida',
          estado: 'perdido',
          visibilidad: 'activo',
          activo: true,
           fecha_incidente: '2026-12-03',
           campus: 'principal',
           ubicacion: 'Biblioteca',
           imagen: '/uploads/fixture-015-image.jpg',
          usuario_id: 3001,
        }],
      });

    const resultado = await consultarCandidatosDevolucion(1001, { reclamo_id: 701 });
    expect(resultado.candidatos).toHaveLength(1);
    expect(resultado.candidatos[0]).toMatchObject({
      id: 2001,
      usuario_id: 3001,
      imagen: '/uploads/fixture-015-image.jpg',
    });
    const sql = String((pool.query as jest.Mock).mock.calls[2][0]);
    expect(sql).toContain("IN ('pendiente', 'aprobado')");
    expect((pool.query as jest.Mock).mock.calls[2][1]).toEqual([701, 1001, null, null, null, 21]);
  });

  test('normaliza imagen NULL como null en la proyección', async () => {
    (pool.query as jest.Mock)
      .mockResolvedValueOnce({ rows: [{ id: 100, tipo_reporte: 'encontrado' }] })
      .mockResolvedValueOnce({
        rows: [{
          id: 200,
          titulo: 'Objeto sin foto',
          estado: 'perdido',
          visibilidad: 'activo',
          activo: true,
          fecha_incidente: '2026-12-03',
          campus: 'principal',
          ubicacion: null,
          imagen: null,
          usuario_id: null,
        }],
      });

    const resultado = await consultarCandidatosDevolucion(100, { q: 'Objeto' });

    expect(resultado.candidatos[0]).toMatchObject({ id: 200, imagen: null });
  });
});
