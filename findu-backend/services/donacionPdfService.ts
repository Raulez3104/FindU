import pool = require('../config/database');
import {
  calcularGeometriaFila,
  DONACION_PDF_RELLENO_HORIZONTAL,
} from './donacionPdfLayout';

interface FilaPdf {
  readonly proceso_id: number | string;
  readonly fecha_entrega: string | Date;
  readonly destinatario: string;
  readonly responsable_nombre: string;
  readonly reporte_id: number | string;
  readonly titulo: string;
  readonly categoria: string | null;
  readonly ubicacion: string | null;
  readonly campus: string | null;
  readonly fecha_incidente: string | Date;
}

interface ProcesoPdf {
  readonly proceso: FilaPdf;
  objetos: FilaPdf[];
}

const MARGEN = 48;
const MARGEN_INFERIOR = 58;
const ANCHO_TABLA = 499;
const COLOR_NARANJA = '#FF4B00';
const COLOR_TINTA = '#0B0C0E';
const COLOR_SUAVE = '#FFF0E8';
const CARACTERES_CONTROL = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g;
const COLUMNAS = [
  { titulo: '#', ancho: 42 },
  { titulo: 'Título', ancho: 150 },
  { titulo: 'Categoría', ancho: 82 },
  { titulo: 'Ubicación / campus', ancho: 145 },
  { titulo: 'Fecha incidente', ancho: 80 },
] as const;

function errorConEstado(mensaje: string, status: number) {
  return Object.assign(new Error(mensaje), { status });
}

function textoSeguro(valor: unknown): string {
  return String(valor ?? '').replace(CARACTERES_CONTROL, ' ').trim();
}

function fechaCivil(valor: unknown): string {
  if (typeof valor === 'string') return valor.slice(0, 10);
  if (valor instanceof Date) {
    const año = valor.getFullYear();
    const mes = String(valor.getMonth() + 1).padStart(2, '0');
    const dia = String(valor.getDate()).padStart(2, '0');
    return `${año}-${mes}-${dia}`;
  }
  return textoSeguro(valor);
}

function fechaEmision(): string {
  return new Intl.DateTimeFormat('es-BO', {
    dateStyle: 'short',
    timeStyle: 'short',
    timeZone: 'America/La_Paz',
  }).format(new Date());
}

function ubicacionTexto(fila: FilaPdf): string {
  return [fila.ubicacion, fila.campus]
    .filter(Boolean)
    .map(textoSeguro)
    .join(' / ') || 'Sin ubicación';
}

async function consultarFilasProceso(procesoId?: number): Promise<FilaPdf[]> {
  const filtro = procesoId === undefined ? '' : 'WHERE p.id = $1';
  const parametros = procesoId === undefined ? [] : [procesoId];
  const resultado = await pool.query<FilaPdf>(
    `SELECT p.id AS proceso_id, p.fecha_entrega, p.destinatario,
            a.nombre AS responsable_nombre,
            r.id AS reporte_id, r.titulo, c.nombre AS categoria,
            COALESCE(u.nombre, r.ubicacion_otro) AS ubicacion,
            r.campus, r.fecha_incidente
       FROM procesos_donacion p
       JOIN administradores a ON a.id = p.administrador_id
       JOIN proceso_donacion_reportes pdr ON pdr.proceso_id = p.id
       JOIN reportes r ON r.id = pdr.reporte_id
       LEFT JOIN categorias c ON c.id = r.categoria_id
       LEFT JOIN ubicaciones u ON u.id = r.ubicacion_id AND u.campus = r.campus
       ${filtro}
      ORDER BY p.fecha_entrega DESC, p.id DESC, r.id ASC`,
    parametros,
  );
  return resultado.rows;
}

function agruparProcesos(filas: readonly FilaPdf[]): ProcesoPdf[] {
  const procesos = new Map<number, ProcesoPdf>();
  for (const fila of filas) {
    const id = Number(fila.proceso_id);
    const existente = procesos.get(id);
    if (existente) {
      existente.objetos = [...existente.objetos, fila];
    } else {
      procesos.set(id, { proceso: fila, objetos: [fila] });
    }
  }
  return [...procesos.values()];
}

function cargaPdfKit() {
  // pdfkit@0.21.0 carga fontkit ESM desde su entrada Node; el bundle
  // standalone conserva CommonJS para el backend y Jest sin cambiar el runtime.
  const rutaPdfkit = require.resolve('pdfkit').replace(
    /pdfkit\.js$/,
    'pdfkit.standalone.js',
  );
  return require(rutaPdfkit) as typeof import('pdfkit');
}

function agregarMarcaYTitulo(
  doc: PDFKit.PDFDocument,
  titulo: string,
  subtitulo: string,
  cantidadProcesos: number,
  cantidadObjetos: number,
) {
  doc.font('Helvetica').fontSize(11).fillColor(COLOR_NARANJA).text('FindU · UNIFRANZ');
  doc.moveDown(0.35);
  doc.font('Helvetica-Bold').fontSize(19).fillColor(COLOR_TINTA).text(titulo);
  doc.moveDown(0.25);
  doc.font('Helvetica').fontSize(10).fillColor(COLOR_TINTA).text(subtitulo);
  doc.moveDown(0.25);
  doc.fontSize(9).fillColor('#5E6472').text(
    `Emisión: ${fechaEmision()} · Procesos: ${cantidadProcesos} · Objetos: ${cantidadObjetos}`,
  );
  doc.moveDown(1);
}

function valoresObjeto(objeto: FilaPdf): string[] {
  return [
    `#${Number(objeto.reporte_id)}`,
    textoSeguro(objeto.titulo),
    textoSeguro(objeto.categoria) || 'Sin categoría',
    ubicacionTexto(objeto),
    fechaCivil(objeto.fecha_incidente),
  ];
}

function medirFila(doc: PDFKit.PDFDocument, valores: readonly string[]) {
  return calcularGeometriaFila(
    valores.map((texto, indice) => ({ texto, ancho: COLUMNAS[indice].ancho })),
    0,
    (texto, ancho) => doc.heightOfString(texto, { width: ancho, lineGap: 1 }),
  );
}

function dibujarCabeceraTabla(doc: PDFKit.PDFDocument, y: number): number {
  let x = MARGEN;
  const alto = 30;
  doc.save();
  doc.fillColor(COLOR_SUAVE).rect(MARGEN, y, ANCHO_TABLA, alto).fill();
  doc.strokeColor('#E9ECEF').rect(MARGEN, y, ANCHO_TABLA, alto).stroke();
  doc.restore();
  doc.font('Helvetica-Bold').fontSize(10).fillColor(COLOR_TINTA);
  for (const columna of COLUMNAS) {
    doc.text(columna.titulo, x + 6, y + 8, {
      width: columna.ancho - 12,
      height: alto - 12,
      lineBreak: true,
      align: columna.titulo === '#' ? 'center' : 'left',
    });
    x += columna.ancho;
  }
  doc.y = y + alto;
  return doc.y;
}

function dibujarFilaTabla(
  doc: PDFKit.PDFDocument,
  valores: readonly string[],
  y: number,
): number {
  const geometria = calcularGeometriaFila(
    valores.map((texto, indice) => ({ texto, ancho: COLUMNAS[indice].ancho })),
    y,
    (texto, ancho) => doc.heightOfString(texto, { width: ancho, lineGap: 1 }),
  );
  let x = MARGEN;
  doc.font('Helvetica').fontSize(10).fillColor(COLOR_TINTA);
  doc.save();
  doc.fillColor('#FFFFFF').rect(MARGEN, y, ANCHO_TABLA, geometria.alto).fill();
  doc.strokeColor('#E9ECEF').rect(MARGEN, y, ANCHO_TABLA, geometria.alto).stroke();
  doc.restore();
  for (const [indice, valor] of valores.entries()) {
    doc.text(valor, x + DONACION_PDF_RELLENO_HORIZONTAL, y + DONACION_PDF_RELLENO_HORIZONTAL, {
      width: COLUMNAS[indice].ancho - 12,
      height: geometria.alto - 12,
      lineGap: 1,
      align: indice === 0 || indice === 4 ? 'center' : 'left',
    });
    if (indice > 0) {
      doc
        .moveTo(x, y)
        .lineTo(x, geometria.siguienteY)
        .strokeColor('#E9ECEF')
        .stroke();
    }
    x += COLUMNAS[indice].ancho;
  }
  doc.y = geometria.siguienteY;
  return geometria.siguienteY;
}

function espacioParaFila(doc: PDFKit.PDFDocument, alturaMinima: number): boolean {
  if (doc.y + alturaMinima <= doc.page.height - MARGEN_INFERIOR) return false;
  doc.addPage();
  return true;
}

function agregarProceso(
  doc: PDFKit.PDFDocument,
  proceso: ProcesoPdf,
  procesosTotales: number,
): void {
  const primerObjeto = proceso.objetos[0];
  const valoresPrimerObjeto = primerObjeto ? valoresObjeto(primerObjeto) : [];
  doc.font('Helvetica-Bold').fontSize(12);
  const altoTitulo = doc.heightOfString(`Proceso #${Number(proceso.proceso.proceso_id)}`, {
    width: ANCHO_TABLA,
  });
  doc.font('Helvetica').fontSize(10);
  const altoEntrega = doc.heightOfString(
    `Fecha de entrega: ${fechaCivil(proceso.proceso.fecha_entrega)} · Destinatario: ${textoSeguro(proceso.proceso.destinatario)}`,
    { width: ANCHO_TABLA, lineGap: 1 },
  );
  const altoResponsable = doc.heightOfString(
    `Responsable: ${textoSeguro(proceso.proceso.responsable_nombre)} · Objetos: ${proceso.objetos.length}`,
    { width: ANCHO_TABLA, lineGap: 1 },
  );
  const altoPrimeraFila = valoresPrimerObjeto.length
    ? medirFila(doc, valoresPrimerObjeto).alto
    : 28;
  const altoCabeceraProceso = altoTitulo + altoEntrega + altoResponsable + 28 + 30 + altoPrimeraFila;
  if (espacioParaFila(doc, altoCabeceraProceso)) {
    doc.y = MARGEN;
  }
  let y = doc.y;
  doc.font('Helvetica-Bold').fontSize(12).fillColor(COLOR_TINTA).text(
    `Proceso #${Number(proceso.proceso.proceso_id)}`,
    MARGEN,
    y,
    { width: ANCHO_TABLA, height: altoTitulo },
  );
  y += altoTitulo + 4;
  doc.font('Helvetica').fontSize(10).fillColor(COLOR_TINTA).text(
    `Fecha de entrega: ${fechaCivil(proceso.proceso.fecha_entrega)} · ` +
      `Destinatario: ${textoSeguro(proceso.proceso.destinatario)}`,
    MARGEN,
    y,
    { width: ANCHO_TABLA, height: altoEntrega, lineGap: 1 },
  );
  y += altoEntrega + 4;
  doc.text(
    `Responsable: ${textoSeguro(proceso.proceso.responsable_nombre)} · Objetos: ${proceso.objetos.length}`,
    MARGEN,
    y,
    { width: ANCHO_TABLA, height: altoResponsable, lineGap: 1 },
  );
  y += altoResponsable + 12;
  doc.moveTo(MARGEN, y).lineTo(MARGEN + ANCHO_TABLA, y).strokeColor(COLOR_NARANJA).stroke();
  y += 10;
  y = dibujarCabeceraTabla(doc, y);
  for (const objeto of proceso.objetos) {
    const valores = valoresObjeto(objeto);
    const altura = medirFila(doc, valores).alto;
    if (doc.y + altura > doc.page.height - MARGEN_INFERIOR) {
      doc.addPage();
      y = dibujarCabeceraTabla(doc, MARGEN);
    } else {
      y = doc.y;
    }
    y = dibujarFilaTabla(doc, valores, y);
  }
  doc.y = y + 16;
  if (procesosTotales > 1) doc.moveDown(0.1);
}

function agregarPies(doc: PDFKit.PDFDocument): void {
  const rango = doc.bufferedPageRange();
  for (let indice = 0; indice < rango.count; indice += 1) {
    doc.switchToPage(rango.start + indice);
    doc.font('Helvetica').fontSize(8).fillColor('#5E6472').text(
      `Página ${indice + 1} de ${rango.count}`,
      MARGEN,
      doc.page.height - 35,
      { align: 'center', width: doc.page.width - MARGEN * 2 },
    );
  }
}

function crearPdf(procesos: readonly ProcesoPdf[], titulo: string, subtitulo: string): Promise<Buffer> {
  const PDFDocument = cargaPdfKit();
  const doc = new PDFDocument({
    bufferPages: true,
    margin: MARGEN,
    size: 'LETTER',
  });
  const partes: Buffer[] = [];
  return new Promise<Buffer>((resolve, reject) => {
    doc.on('data', (parte: Buffer) => partes.push(parte));
    doc.on('error', reject);
    doc.on('end', () => resolve(Buffer.concat(partes)));
    const cantidadObjetos = procesos.reduce((total, proceso) => total + proceso.objetos.length, 0);
    agregarMarcaYTitulo(doc, titulo, subtitulo, procesos.length, cantidadObjetos);
    if (procesos.length === 0) {
      doc.font('Helvetica').fontSize(11).fillColor(COLOR_TINTA).text('Sin procesos de donación registrados.');
    } else {
      for (const proceso of procesos) agregarProceso(doc, proceso, procesos.length);
    }
    agregarPies(doc);
    doc.end();
  });
}

export async function generarPdfTodosProcesosDonacion(): Promise<Buffer> {
  const procesos = agruparProcesos(await consultarFilasProceso());
  return crearPdf(procesos, 'Reporte de donaciones', 'Historial completo de procesos');
}

export async function generarPdfProcesoDonacion(id: number): Promise<Buffer> {
  const procesos = agruparProcesos(await consultarFilasProceso(id));
  if (procesos.length === 0) throw errorConEstado('Proceso no encontrado', 404);
  return crearPdf(procesos, 'Detalle de donación', `Proceso #${id}`);
}
