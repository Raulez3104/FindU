import pool = require('../config/database');
import * as contrato from './reportContract';

export type TipoPeriodoInforme = 'semana' | 'mes' | 'anio';

export interface ParametrosInforme {
  readonly tipo: TipoPeriodoInforme;
  readonly fecha: string;
}

export interface PeriodoInformeCalculado {
  readonly tipo: TipoPeriodoInforme;
  readonly fechaReferencia: string;
  readonly fechaInicio: string;
  readonly fechaFin: string;
  readonly limiteExclusivo: string;
  readonly zonaHoraria: 'America/La_Paz';
}

export interface InformePeriodoDto {
  readonly periodo: PeriodoInformeCalculado;
  readonly totales: { readonly total: number; readonly activos: number; readonly inactivos: number };
  readonly porEstado: Record<string, number>;
  readonly seriesFechas: readonly { readonly fecha: string; readonly count: number }[];
  readonly seriesUbicaciones: readonly { readonly campus: string; readonly ubicacion: string; readonly count: number }[];
}

const ZONA_HORARIA = 'America/La_Paz' as const;

function errorParametro(mensaje: string): never {
  throw Object.assign(new Error(mensaje), { status: 400 });
}

function fechaCivilValida(fecha: unknown): fecha is string {
  if (typeof fecha !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(fecha)) return false;
  const [anio, mes, dia] = fecha.split('-').map(Number);
  if (anio < 1000 || anio > 9999 || mes < 1 || mes > 12 || dia < 1) return false;
  const bisiesto = anio % 4 === 0 && (anio % 100 !== 0 || anio % 400 === 0);
  const dias = [31, bisiesto ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  return dia <= dias[mes - 1];
}

export function validarParametrosInforme(tipo: unknown, fecha: unknown): ParametrosInforme {
  if (tipo !== 'semana' && tipo !== 'mes' && tipo !== 'anio') {
    return errorParametro('tipo debe ser semana, mes o anio');
  }
  if (!fechaCivilValida(fecha)) {
    return errorParametro('fecha debe ser una fecha civil válida YYYY-MM-DD entre los años 1000 y 9999');
  }
  return { tipo, fecha };
}

function fechaDesdeMilisegundos(milisegundos: number): string {
  const fecha = new Date(milisegundos);
  if (Number.isNaN(fecha.getTime())) errorParametro('No fue posible calcular el periodo');
  return `${String(fecha.getUTCFullYear()).padStart(4, '0')}-${String(fecha.getUTCMonth() + 1).padStart(2, '0')}-${String(fecha.getUTCDate()).padStart(2, '0')}`;
}

function inicioMes(anio: number, mes: number, dia: number): number {
  const instante = Date.UTC(anio, mes - 1, dia);
  if (Number.isNaN(instante)) errorParametro('No fue posible calcular el periodo');
  const comprobacion = new Date(instante);
  if (
    comprobacion.getUTCFullYear() !== anio ||
    comprobacion.getUTCMonth() !== mes - 1 ||
    comprobacion.getUTCDate() !== dia
  ) {
    errorParametro('No fue posible calcular el periodo');
  }
  return instante;
}

export function calcularPeriodoInforme(tipo: TipoPeriodoInforme, fecha: string): PeriodoInformeCalculado {
  validarParametrosInforme(tipo, fecha);
  const [anio, mes, dia] = fecha.split('-').map(Number);
  const referencia = inicioMes(anio, mes, dia);
  let inicio = referencia;
  let fin: number;
  if (tipo === 'anio') {
    inicio = inicioMes(anio, 1, 1);
    fin = inicioMes(anio + 1, 1, 1);
  } else if (tipo === 'mes') {
    inicio = inicioMes(anio, mes, 1);
    fin = inicioMes(mes === 12 ? anio + 1 : anio, mes === 12 ? 1 : mes + 1, 1);
  } else {
    const diaSemana = new Date(referencia).getUTCDay();
    const diasDesdeLunes = (diaSemana + 6) % 7;
    inicio = referencia - diasDesdeLunes * 86400000;
    fin = inicio + 7 * 86400000;
  }
  const fechaInicio = fechaDesdeMilisegundos(inicio);
  const fechaFin = fechaDesdeMilisegundos(fin - 86400000);
  return {
    tipo,
    fechaReferencia: fecha,
    fechaInicio,
    fechaFin,
    limiteExclusivo: fechaDesdeMilisegundos(fin),
    zonaHoraria: ZONA_HORARIA,
  };
}

function limite(periodo: PeriodoInformeCalculado, clave: 'fechaInicio' | 'limiteExclusivo'): string {
  return `${periodo[clave]} 00:00:00`;
}

export async function obtenerInformePeriodo(parametros: ParametrosInforme): Promise<InformePeriodoDto> {
  const periodo = calcularPeriodoInforme(parametros.tipo, parametros.fecha);
  const inicio = limite(periodo, 'fechaInicio');
  const fin = limite(periodo, 'limiteExclusivo');
  const filtro = `fecha_creacion >= ($1::timestamp AT TIME ZONE '${ZONA_HORARIA}') AND fecha_creacion < ($2::timestamp AT TIME ZONE '${ZONA_HORARIA}')`;
  const [totales, estados, fechas, ubicaciones] = await Promise.all([
    pool.query(`SELECT COUNT(*) FILTER (WHERE activo = TRUE) AS activos, COUNT(*) FILTER (WHERE activo = FALSE) AS inactivos, COUNT(*) AS total FROM reportes WHERE ${filtro}`, [inicio, fin]),
    pool.query(`SELECT estado, COUNT(*) AS count FROM reportes WHERE ${filtro} GROUP BY estado`, [inicio, fin]),
    pool.query(`SELECT (fecha_creacion AT TIME ZONE '${ZONA_HORARIA}')::date::text AS fecha, COUNT(*) AS count FROM reportes WHERE ${filtro} GROUP BY (fecha_creacion AT TIME ZONE '${ZONA_HORARIA}')::date ORDER BY fecha ASC`, [inicio, fin]),
    pool.query(`SELECT r.campus, u.nombre AS ubicacion, COUNT(*) AS count FROM reportes r JOIN ubicaciones u ON r.ubicacion_id = u.id WHERE r.${filtro} GROUP BY r.campus, u.nombre ORDER BY r.campus, u.nombre`, [inicio, fin]),
  ]);
  const estadisticas = contrato.formatearEstadisticas({
    totales: totales.rows[0],
    porEstado: estados.rows,
    seriesFechas: fechas.rows,
    seriesUbicaciones: ubicaciones.rows,
  });
  return {
    periodo,
    totales: {
      total: estadisticas.total,
      activos: estadisticas.activos,
      inactivos: estadisticas.inactivos,
    },
    porEstado: estadisticas.porEstado,
    seriesFechas: estadisticas.seriesFechas,
    seriesUbicaciones: estadisticas.seriesUbicaciones,
  };
}

export function neutralizarCeldaTexto(valor: string): string {
  return /^\s*[=+\-@\t\r\n]/.test(valor) ? `'${valor}` : valor;
}
