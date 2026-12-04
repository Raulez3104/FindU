import ExcelJS = require('exceljs');
import { calcularGeometriaFila } from './donacionPdfLayout';
import type { InformePeriodoDto } from './informesService';
import { neutralizarCeldaTexto } from './informesService';

function cargaPdfKit(): typeof import('pdfkit') {
  const rutaPdfkit = require.resolve('pdfkit').replace(
    /pdfkit\.js$/,
    'pdfkit.standalone.js',
  );
  return require(rutaPdfkit) as typeof import('pdfkit');
}

function textoPdf(valor: string): string {
  return valor.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ');
}

export async function generarPdfInformePeriodo(informe: InformePeriodoDto): Promise<Buffer> {
  const PDFDocument = cargaPdfKit();
  const documento = new PDFDocument({ size: 'A4', margin: 42, bufferPages: true });
  const partes: Buffer[] = [];
  documento.on('data', (parte: Buffer) => partes.push(parte));
  const terminado = new Promise<Buffer>((resolve, reject) => {
    documento.on('end', () => resolve(Buffer.concat(partes)));
    documento.on('error', reject);
  });
  documento.fontSize(18).fillColor('#0B0C0E').text('FindU · UNIFRANZ', { continued: false });
  documento.fontSize(12).text('Informe administrativo por periodo');
  documento.fontSize(10).fillColor('#5E6472')
    .text(`Periodo: ${informe.periodo.tipo} | ${informe.periodo.fechaInicio} a ${informe.periodo.fechaFin}`)
    .text(`Emisión: ${new Intl.DateTimeFormat('es-BO', { timeZone: 'America/La_Paz', dateStyle: 'medium', timeStyle: 'short' }).format(new Date())} (America/La_Paz)`)
    .text(`Cohorte: reportes creados por fecha_creacion; estado y visibilidad actuales.`);
  if (informe.totales.total === 0) {
    documento.text('Estado del periodo: Sin datos');
  }
  documento.moveDown();
  documento.fillColor('#0B0C0E').fontSize(13).text('Resumen');
  documento.fontSize(10)
    .text(`Total: ${informe.totales.total}`)
    .text(`Activos: ${informe.totales.activos}`)
    .text(`Inactivos: ${informe.totales.inactivos}`)
    .text(`Estados: ${Object.entries(informe.porEstado).map(([estado, cantidad]) => `${estado}: ${cantidad}`).join(' | ')}`);
  const dibujarTabla = (titulo: string, cabeceras: string[], filas: string[][]) => {
    documento.moveDown().fontSize(12).text(titulo);
    const ancho = 510 / cabeceras.length;
    let y = documento.y + 6;
    const dibujarFila = (valores: string[], encabezado: boolean) => {
      if (!encabezado && y > 740) {
        documento.addPage();
        y = 54;
        dibujarFila(cabeceras, true);
      }
      const geometria = calcularGeometriaFila(
        valores.map((texto) => ({ texto: textoPdf(texto), ancho })),
        y,
        (texto, maxAncho) => documento.heightOfString(texto, { width: maxAncho }),
      );
      geometria.celdas.forEach((celda, indice) => {
        documento.rect(42 + celda.x, celda.y, celda.ancho, celda.alto)
          .fillAndStroke(encabezado ? '#FFF0E8' : '#FFFFFF', '#E9ECEF');
        documento.fillColor('#0B0C0E').fontSize(encabezado ? 9 : 8)
          .text(textoPdf(valores[indice]), 42 + celda.x + 6, celda.y + 6, { width: celda.ancho - 12 });
      });
      y = geometria.siguienteY;
    };
    dibujarFila(cabeceras, true);
    filas.forEach((fila) => dibujarFila(fila, false));
    documento.y = y;
  };
  dibujarTabla('Series por fecha', ['Fecha', 'Conteo'], informe.seriesFechas.map((fila) => [fila.fecha, String(fila.count)]));
  dibujarTabla('Series por ubicación', ['Campus', 'Ubicación', 'Conteo'], informe.seriesUbicaciones.map((fila) => [fila.campus, fila.ubicacion, String(fila.count)]));
  const paginas = documento.bufferedPageRange();
  for (let indice = paginas.start; indice < paginas.start + paginas.count; indice += 1) {
    documento.switchToPage(indice);
    documento.fontSize(8).fillColor('#5E6472')
      .text(`Página ${indice - paginas.start + 1} de ${paginas.count}`, 42, 790);
  }
  documento.end();
  return terminado;
}

export async function generarExcelInformePeriodo(informe: InformePeriodoDto): Promise<Buffer> {
  const workbook = new ExcelJS.Workbook();
  const resumen = workbook.addWorksheet('Resumen');
  resumen.addRow(['Informe administrativo por periodo']);
  resumen.addRow(['Tipo', informe.periodo.tipo]);
  resumen.addRow(['Fecha de referencia', informe.periodo.fechaReferencia]);
  resumen.addRow(['Desde', informe.periodo.fechaInicio]);
  resumen.addRow(['Hasta', informe.periodo.fechaFin]);
  resumen.addRow(['Estado del periodo', informe.totales.total === 0 ? 'Sin datos' : 'Con datos']);
  resumen.addRow([]);
  resumen.addRow(['Métrica', 'Conteo']);
  resumen.addRow(['Total', informe.totales.total]);
  resumen.addRow(['Activos', informe.totales.activos]);
  resumen.addRow(['Inactivos', informe.totales.inactivos]);
  resumen.addRow([]);
  resumen.addRow(['Estado', 'Conteo']);
  Object.entries(informe.porEstado).forEach(([estado, count]) => resumen.addRow([estado, count]));
  const fechas = workbook.addWorksheet('Series por fecha');
  fechas.addRow(['Fecha', 'Conteo']);
  informe.seriesFechas.forEach((fila) => fechas.addRow([fila.fecha, fila.count]));
  const ubicaciones = workbook.addWorksheet('Series por ubicacion');
  ubicaciones.addRow(['Campus', 'Ubicación', 'Conteo']);
  informe.seriesUbicaciones.forEach((fila) => ubicaciones.addRow([
    neutralizarCeldaTexto(fila.campus),
    neutralizarCeldaTexto(fila.ubicacion),
    fila.count,
  ]));
  [resumen, fechas, ubicaciones].forEach((hoja) => {
    hoja.views = [{ state: 'frozen', ySplit: 1 }];
    hoja.autoFilter = { from: 'A1', to: `${String.fromCharCode(64 + Math.max(2, hoja.columnCount))}1` };
    hoja.columns.forEach((columna) => { columna.width = 24; });
  });
  return Buffer.from(await workbook.xlsx.writeBuffer());
}
