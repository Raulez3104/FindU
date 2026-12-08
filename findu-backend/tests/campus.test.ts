import request from 'supertest';

jest.mock('../config/database', () => ({
  query: jest.fn(),
  connect: jest.fn(),
  end: jest.fn().mockResolvedValue(undefined),
}));

import app = require('../app');
import pool = require('../config/database');
import { obtenerUbicacionesActivas, obtenerCampusActivos } from '../services/catalogService';
import { resolverAlta } from '../services/reportService';

const queryMock = pool.query as jest.Mock;

function entradaAlta(campus: string, ubicacion: Record<string, unknown>) {
  return {
    autor: { tipo: 'usuario', id: 7 },
    datos: {
      tipo_reporte: 'perdido',
      titulo: 'Mochila',
      descripcion: 'Descripción de prueba',
      contacto: 'correo@example.test',
      categoria_id: 3,
      fecha_incidente: '2026-01-01',
      campus,
      ...ubicacion,
    },
    imagenPath: 'foto.jpg',
  };
}

beforeEach(() => {
  queryMock.mockReset();
});

describe('GET /campus', () => {
  test('es público, devuelve DTO limpio y conserva variantes ordenadas', async () => {
    queryMock.mockResolvedValueOnce({
      rows: [{ campus: 'Cala Cala' }, { campus: 'Principal' }, { campus: 'principal' }],
    });

    const respuesta = await request(app).get('/campus');

    expect(respuesta.status).toBe(200);
    expect(respuesta.body).toEqual([
      { campus: 'Cala Cala' },
      { campus: 'Principal' },
      { campus: 'principal' },
    ]);
    expect(queryMock).toHaveBeenCalledWith(expect.stringContaining('SELECT campus'));
    expect(queryMock.mock.calls[0][0]).toContain('DISTINCT TRIM(campus)');
    expect(queryMock.mock.calls[0][0]).toContain('ORDER BY LOWER(campus) ASC, campus ASC');
  });

  test('devuelve [] cuando no hay campus activos', async () => {
    queryMock.mockResolvedValueOnce({ rows: [] });

    await request(app).get('/campus').expect(200, []);
  });

  test('no expone errores internos ni PII', async () => {
    queryMock.mockRejectedValueOnce(new Error('secreto interno de BD'));

    const respuesta = await request(app).get('/campus');

    expect(respuesta.status).toBe(500);
    expect(respuesta.body).toEqual({ message: 'Error del servidor' });
  });
});

describe('catálogo y alta de reportes', () => {
  test('filtra ubicaciones por TRIM(campus) con parámetro normalizado', async () => {
    queryMock.mockResolvedValueOnce({ rows: [] });

    await obtenerUbicacionesActivas('  Cala Cala  ');

    expect(queryMock).toHaveBeenCalledWith(
      expect.stringContaining('TRIM(campus) = $1'),
      ['Cala Cala'],
    );
  });

  test('usa la consulta de catálogo estable', async () => {
    queryMock.mockResolvedValueOnce({ rows: [{ campus: 'Cala Cala' }] });

    await obtenerCampusActivos();

    expect(queryMock.mock.calls[0][0]).toContain('WHERE activo = TRUE AND TRIM(campus) <> \'\'');
    expect(queryMock.mock.calls[0][0]).toContain('ORDER BY LOWER(campus) ASC, campus ASC');
  });

  test.each([
    ['id', { ubicacion_id: 12 }, 'TRIM(campus) = $2'],
    ['otro', { ubicacion_otro: 'Patio central' }, 'TRIM(campus) = $1'],
  ])('valida campus activo en la rama %s', async (_forma, ubicacion, predicado) => {
    queryMock
      .mockResolvedValueOnce({ rows: [{ id: 7 }] })
      .mockResolvedValueOnce({ rows: [{ id: 3 }] })
      .mockResolvedValueOnce({ rows: [{ id: 12 }] });

    await resolverAlta(entradaAlta(' Cala Cala ', ubicacion));

    const llamadaUbicacion = queryMock.mock.calls[2];
    expect(llamadaUbicacion[0]).toContain(predicado);
    expect(llamadaUbicacion[1]).toContain('Cala Cala');
  });

  test('la rama ubicacion_otro rechaza campus sin ubicaciones activas', async () => {
    queryMock
      .mockResolvedValueOnce({ rows: [{ id: 7 }] })
      .mockResolvedValueOnce({ rows: [{ id: 3 }] })
      .mockResolvedValueOnce({ rows: [] });

    await expect(resolverAlta(entradaAlta('Inexistente', { ubicacion_otro: 'Patio' })))
      .rejects.toMatchObject({
        status: 400,
        message: 'El campus no existe o no tiene ubicaciones activas',
      });
  });
});

test('las rutas inexistentes siguen respondiendo 404', async () => {
  await request(app).get('/campus-no-existe').expect(404);
});
