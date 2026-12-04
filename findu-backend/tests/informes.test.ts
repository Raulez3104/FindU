jest.mock('../config/database', () => ({ query: jest.fn() }));

import {
  calcularPeriodoInforme,
  neutralizarCeldaTexto,
  validarParametrosInforme,
} from '../services/informesService';
import {
  generarExcelInformePeriodo,
  generarPdfInformePeriodo,
} from '../services/informesExportService';
import ExcelJS = require('exceljs');

describe('informesService', () => {
  test('calcula semana Bolivia que cruza año y extremos civiles', () => {
    expect(calcularPeriodoInforme('semana', '2025-12-31')).toMatchObject({
      fechaInicio: '2025-12-29',
      fechaFin: '2026-01-04',
      limiteExclusivo: '2026-01-05',
      zonaHoraria: 'America/La_Paz',
    });
    expect(calcularPeriodoInforme('semana', '1000-01-01').fechaInicio).toBe('0999-12-30');
    expect(calcularPeriodoInforme('semana', '9999-12-31').limiteExclusivo).toBe('10000-01-03');
  });

  test('valida fechas civiles y periodos extremos', () => {
    expect(() => validarParametrosInforme('mes', '2025-02-29')).toThrow('fecha');
    expect(() => validarParametrosInforme('otro', '2025-01-01')).toThrow('tipo');
    expect(validarParametrosInforme('mes', '2024-02-29')).toEqual({
      tipo: 'mes',
      fecha: '2024-02-29',
    });
    expect(calcularPeriodoInforme('anio', '9999-12-31').limiteExclusivo).toBe('10000-01-01');
  });

  test('neutraliza texto peligroso como texto y conserva Unicode normal', () => {
    expect(neutralizarCeldaTexto(' =SUM(1,1)')).toBe("' =SUM(1,1)");
    expect(neutralizarCeldaTexto('\n=SUM(1,1)')).toBe("'\n=SUM(1,1)");
    expect(neutralizarCeldaTexto('Campus Ñandú')).toBe('Campus Ñandú');
  });

  test('genera PDF y XLSX auténticos con tipos y neutralización', async () => {
    const informe = {
      periodo: calcularPeriodoInforme('mes', '2025-02-01'),
      totales: { total: 1, activos: 1, inactivos: 0 },
      porEstado: { Perdido: 1, Encontrado: 0, 'En servicios': 0, Devuelto: 0, Donado: 0 },
      seriesFechas: [{ fecha: '2025-02-01', count: 1 }],
      seriesUbicaciones: [{ campus: ' =SUM(1,1)', ubicacion: 'Ñandú', count: 1 }],
    };
    const pdf = await generarPdfInformePeriodo(informe);
    expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
    const excel = await generarExcelInformePeriodo(informe);
    expect(excel.subarray(0, 2).toString()).toBe('PK');
    const workbook = new ExcelJS.Workbook();
    await workbook.xlsx.load(excel as unknown as Parameters<typeof workbook.xlsx.load>[0]);
    const ubicaciones = workbook.getWorksheet('Series por ubicacion');
    expect(ubicaciones?.getCell('A2').value).toBe("' =SUM(1,1)");
    expect(ubicaciones?.getCell('C2').value).toBe(1);
    expect(ubicaciones?.getCell('A2').type).toBe(3);
  });
});
