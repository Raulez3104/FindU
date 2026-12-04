jest.mock('../config/database', () => ({
  query: jest.fn(),
  connect: jest.fn(),
  end: jest.fn(),
}));

import {
  ejecutarDevolucionIntegrada,
  normalizarIdentidadDevolucion,
  validarFormaDevolucionIntegrada,
} from '../services/servicioOperacionesReportes';
import pool = require('../config/database');

describe('contrato de devolución integrada', () => {
  test('exige A10 y exactamente una contraparte o la excepción', () => {
    expect(() => validarFormaDevolucionIntegrada({
      nombre_receptor: 'Persona ficticia',
      referencia_comprobante: 'Comprobante ficticio',
    })).toThrow();

    expect(validarFormaDevolucionIntegrada({
      nombre_receptor: 'Persona ficticia',
      referencia_comprobante: 'Comprobante ficticio',
      reporte_perdido_id: 953,
    })).toMatchObject({ reporte_perdido_id: 953 });

    expect(validarFormaDevolucionIntegrada({
      nombre_receptor: 'Persona ficticia',
      referencia_comprobante: 'Comprobante ficticio',
      sin_contraparte: true,
      motivo_sin_contraparte: 'Retiro presencial sin reporte perdido',
    })).toMatchObject({ sin_contraparte: true });

    expect(() => validarFormaDevolucionIntegrada({
      nombre_receptor: 'Persona ficticia',
      referencia_comprobante: 'Comprobante ficticio',
      reporte_perdido_id: 953,
      sin_contraparte: true,
      motivo_sin_contraparte: 'no válido',
    })).toThrow();
  });

  test('rechaza usuario_id A10 inexistente antes de mutar y revierte', async () => {
    const query = jest.fn()
      .mockResolvedValueOnce({ rows: [] })
      .mockResolvedValueOnce({
        rows: [{
          id: 952,
          usuario_id: null,
          tipo_reporte: 'encontrado',
          estado: 'en_servicios',
          activo: true,
          visibilidad: 'activo',
        }],
      })
      .mockResolvedValueOnce({ rows: [] });
    const client = { query, release: jest.fn() };
    (pool.connect as jest.Mock).mockResolvedValueOnce(client);

    await expect(ejecutarDevolucionIntegrada({
      id: 952,
      actor: { id: 1, nombre: 'Admin', correo: 'admin@example.invalid', rol: 'admin' },
      payload: {
        nombre_receptor: 'Persona ficticia',
        referencia_comprobante: 'Comprobante ficticio',
        usuario_id: 999999,
        sin_contraparte: true,
        motivo_sin_contraparte: 'Retiro presencial',
      },
    })).rejects.toMatchObject({ status: 400 });

    expect(query.mock.calls.some(([sql]) => /UPDATE reportes|INSERT INTO registro_administradores/.test(String(sql)))).toBe(false);
    expect(query.mock.calls.at(-1)?.[0]).toBe('ROLLBACK');
  });

  test('compara identidad persistida por campos, no por orden JSONB', () => {
    const primero = normalizarIdentidadDevolucion({
      nombre_receptor: 'Persona',
      referencia_comprobante: 'Ref',
      observacion: undefined,
      usuario_id: undefined,
      reclamo_id: null,
      sin_contraparte: true,
      motivo_sin_contraparte: 'Motivo',
    });
    const segundo = normalizarIdentidadDevolucion({
      motivo_sin_contraparte: 'Motivo',
      sin_contraparte: true,
      reclamo_id: undefined,
      usuario_id: null,
      observacion: null,
      referencia_comprobante: 'Ref',
      nombre_receptor: 'Persona',
    });
    expect(primero).toEqual(segundo);
    expect(normalizarIdentidadDevolucion({
      ...segundo,
      nombre_receptor: 'Otra persona',
    })).not.toEqual(primero);
  });
});
