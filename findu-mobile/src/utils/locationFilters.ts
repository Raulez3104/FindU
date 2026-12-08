import type { Ubicacion } from '@/services/catalogService';

export function normalizarTexto(valor: string): string {
  return valor
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export function esAulaReal(nombre: string): boolean {
  if (!nombre.startsWith('Aula ')) return false;
  const sufijo = nombre.slice(5);
  if (!/^\d{3}$/.test(sufijo)) return false;
  const piso = Number(sufijo.charAt(0));
  return piso >= 1 && piso <= 4;
}

export function clasificarUbicaciones(ubicaciones: Ubicacion[]) {
  return {
    aulas: ubicaciones.filter((ubicacion) => esAulaReal(ubicacion.nombre)),
    otrasAreas: ubicaciones.filter((ubicacion) => !esAulaReal(ubicacion.nombre)),
  };
}

export function normalizarSeleccionAplicada(applied: Ubicacion[], catalog: Ubicacion[]) {
  const catalogById = new Map(catalog.map((location) => [location.id, location]));
  const { aulas } = clasificarUbicaciones(catalog);
  const selectedIds = new Set(applied.map((location) => location.id));
  const aulasCompletas = aulas.length > 0 && aulas.every((aula) => selectedIds.has(aula.id));
  const areas = applied
    .map((location) => catalogById.get(location.id))
    .filter(
      (location): location is Ubicacion => location !== undefined && !esAulaReal(location.nombre)
    );
  return {
    normalized: [
      ...(aulasCompletas ? aulas : []),
      ...new Map(areas.map((area) => [area.id, area])).values(),
    ],
    removedPartialAulas: applied.some((location) => esAulaReal(location.nombre) && !aulasCompletas),
  };
}

export function coincideUbicacion(ubicacionId: number | null | undefined, applied: Ubicacion[]) {
  return (
    applied.length === 0 ||
    (ubicacionId != null && applied.some((ubicacion) => ubicacion.id === ubicacionId))
  );
}
