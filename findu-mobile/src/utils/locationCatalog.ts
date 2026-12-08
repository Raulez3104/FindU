export interface UbicacionCatalogo {
  id: number;
  nombre: string;
  campus: string;
  piso: number | null;
  descripcion: string | null;
}

export interface UbicacionesClasificadas {
  aulasPorPiso: Record<number, UbicacionCatalogo[]>;
  directas: UbicacionCatalogo[];
}

const AULA_CLASIFICABLE = /^Aula\s+([1-4])\d{2}$/u;

export function clasificarUbicaciones(ubicaciones: UbicacionCatalogo[]): UbicacionesClasificadas {
  return ubicaciones.reduce<UbicacionesClasificadas>(
    (resultado, ubicacion) => {
      const coincidencia = ubicacion.nombre.trim().match(AULA_CLASIFICABLE);
      if (!coincidencia) {
        resultado.directas.push(ubicacion);
        return resultado;
      }

      const piso = Number(coincidencia[1]);
      (resultado.aulasPorPiso[piso] ??= []).push(ubicacion);
      return resultado;
    },
    { aulasPorPiso: {}, directas: [] }
  );
}
