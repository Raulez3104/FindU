export const MESES = [
  'enero',
  'febrero',
  'marzo',
  'abril',
  'mayo',
  'junio',
  'julio',
  'agosto',
  'septiembre',
  'octubre',
  'noviembre',
  'diciembre',
] as const;

export const DIAS_SEMANA = ['Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb', 'Dom'] as const;

export interface PartesFecha {
  anio: number;
  mes: number;
  dia: number;
}

export interface SemanaCalendario {
  inicio: string;
  fin: string;
  dias: string[];
}

export interface ReporteCalendario {
  fecha?: string | null;
}

export function partesFecha(fecha: string): PartesFecha | null {
  const coincidencia = /^(\d{4})-(\d{2})-(\d{2})(?:[ T]\d{2}:\d{2}(?::\d{2})?)?$/.exec(
    fecha.trim()
  );
  if (!coincidencia) {
    return null;
  }

  const anio = Number(coincidencia[1]!);
  const mes = Number(coincidencia[2]!);
  const dia = Number(coincidencia[3]!);
  if (mes < 1 || mes > 12 || dia < 1 || dia > diasDelMes(anio, mes)) {
    return null;
  }

  return { anio, mes, dia };
}

/** Extrae la fecha civil del valor local que entrega el backend. No interpreta UTC. */
export function fechaPublicacionLocal(fecha: string | null | undefined): string | null {
  if (typeof fecha !== 'string') return null;
  const coincidencia = /^(\d{4}-\d{2}-\d{2})(?:[ T]\d{2}:\d{2}(?::\d{2})?)?$/.exec(fecha.trim());
  const fechaLocal = coincidencia?.[1];
  if (!fechaLocal || !partesFecha(fechaLocal)) return null;
  return fechaLocal;
}

function fechaDesdeDate(hoy: Date): string {
  return fechaISO(hoy.getFullYear(), hoy.getMonth() + 1, hoy.getDate());
}

function fechaDate(fecha: string): Date {
  const partes = partesFecha(fecha);
  return new Date(Date.UTC(partes!.anio, partes!.mes - 1, partes!.dia));
}

export function semanaDeFecha(hoy: Date = new Date()): SemanaCalendario {
  const local = fechaDesdeDate(hoy);
  const fecha = fechaDate(local);
  const lunesOffset = (fecha.getUTCDay() + 6) % 7;
  fecha.setUTCDate(fecha.getUTCDate() - lunesOffset);
  const dias = Array.from({ length: 7 }, (_, indice) => {
    const dia = new Date(fecha);
    dia.setUTCDate(fecha.getUTCDate() + indice);
    return fechaISO(dia.getUTCFullYear(), dia.getUTCMonth() + 1, dia.getUTCDate());
  });
  return { inicio: dias[0]!, fin: dias[6]!, dias };
}

export function cambiarSemana(hoy: Date, deltaSemanas: number): SemanaCalendario {
  const base = semanaDeFecha(hoy);
  const lunes = fechaDate(base.inicio);
  lunes.setUTCDate(lunes.getUTCDate() + deltaSemanas * 7);
  return semanaDeFecha(new Date(lunes.getUTCFullYear(), lunes.getUTCMonth(), lunes.getUTCDate()));
}

export function agruparReportesPorDia<T extends ReporteCalendario>(
  reportes: T[]
): Map<string, T[]> {
  const agrupados = new Map<string, T[]>();
  reportes.forEach((reporte) => {
    const fecha = fechaPublicacionLocal(reporte.fecha);
    if (!fecha) return;
    const grupo = agrupados.get(fecha) ?? [];
    grupo.push(reporte);
    agrupados.set(fecha, grupo);
  });
  return agrupados;
}

export function formatearFechaVisible(fecha: string): string {
  const partes = partesFecha(fecha);
  if (!partes) {
    return fecha;
  }
  return `${String(partes.dia).padStart(2, '0')}/${String(partes.mes).padStart(2, '0')}/${partes.anio}`;
}

export function formatearFechaHoraVisible(fecha: string): string {
  const coincidencia = /^(\d{4}-\d{2}-\d{2})(?:[ T](\d{2}:\d{2})(?::\d{2})?)?/.exec(fecha.trim());
  if (!coincidencia || !coincidencia[1]) {
    return fecha;
  }

  const fechaVisible = formatearFechaVisible(coincidencia[1]);
  return coincidencia[2] ? `${fechaVisible} ${coincidencia[2]}` : fechaVisible;
}

export function hoyCivilLaPaz(): string {
  try {
    const partes = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'America/La_Paz',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(new Date());
    const valores = Object.fromEntries(
      partes.filter(({ type }) => type !== 'literal').map(({ type, value }) => [type, value])
    );
    if (valores.year && valores.month && valores.day) {
      return `${valores.year}-${valores.month}-${valores.day}`;
    }
  } catch {
    // Usa el reloj local únicamente como fallback de compatibilidad.
  }

  const hoy = new Date();
  return fechaISO(hoy.getFullYear(), hoy.getMonth() + 1, hoy.getDate());
}

export function formatearFechaPublicacionInicio(
  fecha: string | null | undefined,
  hoyCivil: string
): string {
  const fechaLocal = fechaPublicacionLocal(fecha);
  const hoy = partesFecha(hoyCivil);
  if (!fechaLocal || !hoy) {
    return 'Fecha no disponible';
  }

  const fechaAyer = fechaDate(hoyCivil);
  fechaAyer.setUTCDate(fechaAyer.getUTCDate() - 1);
  const ayerCivil = fechaISO(
    fechaAyer.getUTCFullYear(),
    fechaAyer.getUTCMonth() + 1,
    fechaAyer.getUTCDate()
  );

  if (fechaLocal === hoyCivil) return 'Hoy';
  if (fechaLocal === ayerCivil) return 'Ayer';
  return formatearFechaVisible(fechaLocal);
}

export function fechaISO(anio: number, mes: number, dia: number): string {
  return `${anio}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

export function diasDelMes(anio: number, mes: number): number {
  return new Date(anio, mes, 0).getDate();
}

export function primerDiaSemanaLunes(anio: number, mes: number): number {
  return (new Date(anio, mes - 1, 1).getDay() + 6) % 7;
}

export function celdasDelMes(anio: number, mes: number): (number | null)[] {
  const celdas: (number | null)[] = Array(primerDiaSemanaLunes(anio, mes)).fill(null);
  for (let dia = 1; dia <= diasDelMes(anio, mes); dia += 1) {
    celdas.push(dia);
  }
  while (celdas.length % 7 !== 0) {
    celdas.push(null);
  }
  return celdas;
}
