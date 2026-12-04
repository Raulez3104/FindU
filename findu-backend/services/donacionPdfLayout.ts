export interface ColumnaGeometria {
  readonly texto: string;
  readonly ancho: number;
}

export interface CeldaGeometria {
  readonly x: number;
  readonly y: number;
  readonly ancho: number;
  readonly alto: number;
}

export interface GeometriaFila {
  readonly celdas: readonly CeldaGeometria[];
  readonly alto: number;
  readonly siguienteY: number;
}

const RELLENO_HORIZONTAL = 6;
const RELLENO_VERTICAL = 6;
const ALTO_MINIMO = 28;

/**
 * Calcula la fila completa antes de dibujarla. Así cada columna comparte el
 * mismo origen vertical y la siguiente fila comienza después de la celda más
 * alta, independientemente del cursor interno de PDFKit.
 */
export function calcularGeometriaFila(
  columnas: readonly ColumnaGeometria[],
  y: number,
  medirTexto: (texto: string, ancho: number) => number,
): GeometriaFila {
  const alto = Math.max(
    ALTO_MINIMO,
    ...columnas.map((columna) =>
      medirTexto(columna.texto, columna.ancho - RELLENO_HORIZONTAL * 2) +
      RELLENO_VERTICAL * 2,
    ),
  );
  let x = 0;
  const celdas = columnas.map((columna) => {
    const celda = { x, y, ancho: columna.ancho, alto };
    x += columna.ancho;
    return celda;
  });
  return { celdas, alto, siguienteY: y + alto };
}

export const DONACION_PDF_RELLENO_HORIZONTAL = RELLENO_HORIZONTAL;
export const DONACION_PDF_RELLENO_VERTICAL = RELLENO_VERTICAL;
