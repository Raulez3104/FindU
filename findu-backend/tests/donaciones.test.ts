jest.mock('../config/database', () => ({
  connect: jest.fn(),
  query: jest.fn(),
}));

jest.mock('pdfkit', () => {
  class PDFDocumentFake {
    readonly page = { height: 842, width: 595 };
    y = 48;
    private readonly handlers = new Map<string, (valor?: unknown) => void>();

    on(evento: string, manejador: (valor?: unknown) => void) {
      this.handlers.set(evento, manejador);
      return this;
    }

    fontSize() { return this; }
    text() { this.y += 12; return this; }
    moveDown() { this.y += 12; return this; }
    addPage() { this.y = 48; return this; }
    switchToPage() { return this; }
    bufferedPageRange() { return { start: 0, count: 1 }; }
    end() {
      this.handlers.get('data')?.(Buffer.from('%PDF-test'));
      this.handlers.get('end')?.();
    }
  }
  return PDFDocumentFake;
});

import pool = require('../config/database');
import {
  crearProcesoDonacion,
  normalizarPayloadDonacion,
  validarPeriodoDonacion,
} from '../services/donacionService';
import {
  generarPdfProcesoDonacion,
  generarPdfTodosProcesosDonacion,
} from '../services/donacionPdfService';
import { calcularGeometriaFila } from '../services/donacionPdfLayout';

const poolMock = pool as unknown as {
  connect: jest.Mock;
  query: jest.Mock;
};

describe('donaciones por proceso', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  test('normaliza destinatario e IDs y rechaza campos arbitrarios', () => {
    expect(
      normalizarPayloadDonacion({
        destinatario: '  Fundación Verde  ',
        fecha_entrega: '2026-12-04',
        reporte_ids: [9, 3],
        idempotencia_clave: 'clave-016',
      }),
    ).toEqual({
      destinatario: 'Fundación Verde',
      fecha_entrega: '2026-12-04',
      reporte_ids: [3, 9],
      idempotencia_clave: 'clave-016',
    });

    expect(() =>
      normalizarPayloadDonacion({
        destinatario: 'Destino',
        fecha_entrega: '2026-12-04',
        reporte_ids: [1],
        idempotencia_clave: 'clave',
        administrador_id: 99,
      }),
    ).toThrow();
  });

  test.each([
    ['2026-02-30', '2026-03-01'],
    ['2026-12-05', '2026-12-04'],
    [undefined, '2026-12-04'],
  ])('rechaza periodo inválido %s/%s', (desde, hasta) => {
    expect(() => validarPeriodoDonacion(desde, hasta)).toThrow();
  });

  test('valida con rollback todo-o-nada cuando un reporte deja de ser elegible', async () => {
    const client = {
      query: jest
        .fn()
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({
          rows: [
            {
              id: 3,
              tipo_reporte: 'encontrado',
              estado: 'en_servicios',
              activo: true,
              visibilidad: 'activo',
              reclamo_aprobado: false,
            },
            {
              id: 9,
              tipo_reporte: 'encontrado',
              estado: 'donado',
              activo: true,
              visibilidad: 'activo',
              reclamo_aprobado: false,
            },
          ],
        })
        .mockResolvedValueOnce({ rows: [] })
        .mockResolvedValueOnce({ rows: [] }),
      release: jest.fn(),
    };
    poolMock.connect.mockResolvedValue(client);

    const fallo = await crearProcesoDonacion(
      { id: 7 },
      {
        destinatario: 'Fundación Verde',
        fecha_entrega: '2026-12-04',
        reporte_ids: [9, 3],
        idempotencia_clave: 'clave-016',
      },
    ).catch((error: unknown) => error as { status?: number; message?: string });
    expect(fallo).toMatchObject({ status: 409 });
    expect((fallo as { message: string }).message).toContain('#9');
    expect(client.query).toHaveBeenCalledWith('BEGIN');
    expect(client.query).toHaveBeenLastCalledWith('ROLLBACK');
    expect(client.release).toHaveBeenCalled();
    expect(
      client.query.mock.calls.some(([sql]: [string]) =>
        sql.includes('UPDATE reportes SET estado'),
      ),
    ).toBe(false);
  });

  test('PDF general vacío no recibe filtros y devuelve documento válido', async () => {
    poolMock.query.mockResolvedValue({ rows: [] });
    const pdf = await generarPdfTodosProcesosDonacion();
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(pdf.toString('latin1')).not.toContain('DNI');
    expect(poolMock.query).toHaveBeenCalledTimes(1);
    expect(String(poolMock.query.mock.calls[0][0])).not.toContain('WHERE p.fecha_entrega');
  });

  test('PDF individual inexistente informa 404', async () => {
    poolMock.query.mockResolvedValue({ rows: [] });
    await expect(generarPdfProcesoDonacion(987654321)).rejects.toMatchObject({
      status: 404,
    });
  });

  test('calcula una geometría de fila alineada y sin solapamiento', () => {
    const geometria = calcularGeometriaFila(
      [
        { texto: '#1', ancho: 42 },
        { texto: 'Título largo que ocupa dos líneas', ancho: 150 },
        { texto: 'Categoría', ancho: 82 },
      ],
      300,
      (texto, ancho) => (texto.length > 15 ? 36 : Math.min(24, ancho)),
    );

    expect(new Set(geometria.celdas.map((celda) => celda.y)).size).toBe(1);
    expect(geometria.alto).toBeGreaterThanOrEqual(48);
    expect(geometria.siguienteY).toBe(300 + geometria.alto);
  });
});
