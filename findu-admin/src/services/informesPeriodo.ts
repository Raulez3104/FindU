import type { TipoPeriodoInforme } from '../types/api';

export interface EstadoPeriodoInforme {
  readonly semana: string;
  readonly mes: number;
  readonly anio: string;
}

export interface RangoPeriodoInforme {
  readonly fechaInicio: string;
  readonly fechaFin: string;
}

function formatearAño(año: number): string {
  return String(año).padStart(4, '0');
}

function formatearFecha(año: number, mes: number, dia: number): string {
  return `${formatearAño(año)}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}`;
}

export function analizarFechaCivil(valor: string): { año: number; mes: number; dia: number } | null {
  const partes = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor);
  if (!partes) return null;
  const año = Number(partes[1]);
  const mes = Number(partes[2]);
  const dia = Number(partes[3]);
  if (año < 1000 || año > 9999 || mes < 1 || mes > 12) return null;
  const fecha = new Date(Date.UTC(año, mes - 1, dia));
  if (Number.isNaN(fecha.getTime()) ||
    fecha.getUTCFullYear() !== año ||
    fecha.getUTCMonth() !== mes - 1 ||
    fecha.getUTCDate() !== dia) return null;
  return { año, mes, dia };
}

export function diasEnMes(año: number, mes: number): number {
  return new Date(Date.UTC(año, mes, 0)).getUTCDate();
}

export function calcularRangoPeriodo(
  tipo: TipoPeriodoInforme,
  fecha: string,
): RangoPeriodoInforme | null {
  const civil = analizarFechaCivil(fecha);
  if (!civil) return null;
  const referencia = Date.UTC(civil.año, civil.mes - 1, civil.dia);
  if (Number.isNaN(referencia)) return null;

  if (tipo === 'mes') {
    return {
      fechaInicio: formatearFecha(civil.año, civil.mes, 1),
      fechaFin: formatearFecha(civil.año, civil.mes, diasEnMes(civil.año, civil.mes)),
    };
  }
  if (tipo === 'anio') {
    return {
      fechaInicio: formatearFecha(civil.año, 1, 1),
      fechaFin: formatearFecha(civil.año, 12, 31),
    };
  }

  const diaSemana = new Date(referencia).getUTCDay();
  const desplazamientoLunes = diaSemana === 0 ? -6 : 1 - diaSemana;
  const inicio = new Date(referencia);
  inicio.setUTCDate(inicio.getUTCDate() + desplazamientoLunes);
  const fin = new Date(inicio);
  fin.setUTCDate(fin.getUTCDate() + 6);
  return {
    fechaInicio: formatearFecha(inicio.getUTCFullYear(), inicio.getUTCMonth() + 1, inicio.getUTCDate()),
    fechaFin: formatearFecha(fin.getUTCFullYear(), fin.getUTCMonth() + 1, fin.getUTCDate()),
  };
}

export function normalizarPeriodo(
  tipo: TipoPeriodoInforme,
  estado: EstadoPeriodoInforme,
): string | null {
  if (tipo === 'semana') return analizarFechaCivil(estado.semana) ? estado.semana : null;
  const año = Number(estado.anio);
  if (!/^\d{4}$/.test(estado.anio) || año < 1000 || año > 9999) return null;
  return formatearFecha(año, tipo === 'mes' ? estado.mes : 1, 1);
}

function mostrarFecha(valor: string): string {
  const civil = analizarFechaCivil(valor);
  if (!civil) {
    const partes = /^(\d{4,5})-(\d{2})-(\d{2})$/.exec(valor);
    return partes ? `${partes[3]}/${partes[2]}/${partes[1]}` : valor;
  }
  return `${String(civil.dia).padStart(2, '0')}/${String(civil.mes).padStart(2, '0')}/${formatearAño(civil.año)}`;
}

export function etiquetaRango(rango: RangoPeriodoInforme | null): string {
  return rango
    ? `${mostrarFecha(rango.fechaInicio)} — ${mostrarFecha(rango.fechaFin)}`
    : 'Completa un año válido (1000–9999) para previsualizar el periodo';
}
