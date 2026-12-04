import pool = require('../config/database');
import { validarPeriodoDonacion } from './donacionService';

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

const MARGEN_INFERIOR = 58;
const CARACTERES_CONTROL = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g;

function textoSeguro(valor: unknown): string {
  return String(valor ?? '').replace(CARACTERES_CONTROL, ' ').trim();
}

function fechaTexto(valor: unknown): string {
  if (valor instanceof Date) return valor.toISOString().slice(0, 10);
  return String(valor);
}

function agregarTexto(doc: PDFKit.PDFDocument, texto: string, opciones?: PDFKit.Mixins.TextOptions) {
  if (doc.y > doc.page.height - MARGEN_INFERIOR) doc.addPage();
  doc.text(texto, opciones);
}

export async function generarPdfDonaciones(
  desde: unknown,
  hasta: unknown,
): Promise<Buffer> {
  const periodo = validarPeriodoDonacion(desde, hasta);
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
      WHERE p.fecha_entrega BETWEEN $1::date AND $2::date
      ORDER BY p.fecha_entrega DESC, p.id DESC, r.id ASC`,
    [periodo.desde, periodo.hasta],
  );

  const documentos = new Map<number, { proceso: FilaPdf; objetos: FilaPdf[] }>();
  for (const fila of resultado.rows) {
    const proceso = documentos.get(Number(fila.proceso_id));
    if (proceso) proceso.objetos.push(fila);
    else documentos.set(Number(fila.proceso_id), { proceso: fila, objetos: [fila] });
  }

  // Carga perezosa: mantiene el arranque CommonJS y evita cargar el árbol ESM
  // de fontkit en procesos que no solicitan exportación PDF.
  const PDFDocument = require('pdfkit') as typeof import('pdfkit');
  const doc = new PDFDocument({ bufferPages: true, margin: 48 });
  const partes: Buffer[] = [];
  return new Promise<Buffer>((resolve, reject) => {
    doc.on('data', (parte: Buffer) => partes.push(parte));
    doc.on('error', reject);
    doc.on('end', () => resolve(Buffer.concat(partes)));
    doc.fontSize(18).text('Donaciones por proceso', { align: 'center' });
    doc.moveDown(0.5);
    doc.fontSize(10).text(`Periodo: ${periodo.desde} a ${periodo.hasta}`);
    doc.moveDown();

    if (documentos.size === 0) {
      agregarTexto(doc, 'Sin registros de donación en el periodo.');
    } else {
      for (const { proceso, objetos } of documentos.values()) {
        agregarTexto(
          doc,
          `Proceso #${Number(proceso.proceso_id)} — ${fechaTexto(proceso.fecha_entrega)}`,
          { continued: false },
        );
        doc.fontSize(10);
        agregarTexto(doc, `Destinatario: ${textoSeguro(proceso.destinatario)}`);
        agregarTexto(doc, `Responsable: ${textoSeguro(proceso.responsable_nombre)}`);
        agregarTexto(doc, `Objetos: ${objetos.length}`);
        for (const objeto of objetos) {
          const ubicacion = [objeto.ubicacion, objeto.campus]
            .filter(Boolean)
            .map(textoSeguro)
            .join(' / ') || 'Sin ubicación';
          agregarTexto(
            doc,
            `#${Number(objeto.reporte_id)} — ${textoSeguro(objeto.titulo)} | ` +
              `${textoSeguro(objeto.categoria) || 'Sin categoría'} | ${ubicacion} | ` +
              `${fechaTexto(objeto.fecha_incidente)}`,
            { indent: 12 },
          );
        }
        doc.moveDown(0.7);
      }
    }

    const rango = doc.bufferedPageRange();
    for (let indice = 0; indice < rango.count; indice += 1) {
      doc.switchToPage(rango.start + indice);
      doc.fontSize(8).text(`Página ${indice + 1} de ${rango.count}`, 48, doc.page.height - 35, {
        align: 'center',
        width: doc.page.width - 96,
      });
    }
    doc.end();
  });
}
