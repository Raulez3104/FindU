import React, { useMemo, useRef, useState } from 'react';
import SelectorPeriodoInforme from './SelectorPeriodoInforme';
import {
  analizarFechaCivil,
  calcularRangoPeriodo,
  diasEnMes,
  etiquetaRango,
  normalizarPeriodo,
} from '../services/informesPeriodo';
import type { EstadoPeriodoInforme, RangoPeriodoInforme } from '../services/informesPeriodo';
import type { InformePeriodo, TipoPeriodoInforme } from '../types/api';
import {
  descargarInformeExcel,
  descargarInformePdf,
  obtenerInformePeriodo,
} from '../services/informesService';

interface InformesViewProps {
  readonly token: string;
}

interface PeriodoAplicado {
  readonly tipo: TipoPeriodoInforme;
  readonly fecha: string;
  readonly rango: RangoPeriodoInforme;
}

function fechaHoyLaPaz(): string {
  const partes = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/La_Paz',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(new Date());
  const valores = Object.fromEntries(partes.map((parte) => [parte.type, parte.value]));
  return `${valores.year}-${valores.month}-${valores.day}`;
}

function descargarBlob(blob: Blob, nombre: string): void {
  const url = URL.createObjectURL(blob);
  const enlace = document.createElement('a');
  enlace.href = url;
  enlace.download = nombre;
  enlace.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 0);
}

const InformesView: React.FC<InformesViewProps> = ({ token }) => {
  const inicial = useMemo(() => {
    const fecha = fechaHoyLaPaz();
    const civil = analizarFechaCivil(fecha);
    return {
      fecha,
      mes: civil?.mes ?? 1,
      anio: civil ? String(civil.año) : '',
    };
  }, []);
  const [tipo, setTipo] = useState<TipoPeriodoInforme>('mes');
  const [estado, setEstado] = useState<EstadoPeriodoInforme>({
    semana: inicial.fecha,
    mes: inicial.mes,
    anio: inicial.anio,
  });
  const [informe, setInforme] = useState<InformePeriodo | null>(null);
  const [aplicado, setAplicado] = useState<PeriodoAplicado | null>(null);
  const [cargando, setCargando] = useState(false);
  const [exportando, setExportando] = useState<'pdf' | 'xlsx' | null>(null);
  const [error, setError] = useState<string | null>(null);
  const cambioRef = useRef(0);

  const fechaBorrador = normalizarPeriodo(tipo, estado);
  const rangoBorrador = useMemo(
    () => (fechaBorrador ? calcularRangoPeriodo(tipo, fechaBorrador) : null),
    [fechaBorrador, tipo],
  );
  const errorBorrador = fechaBorrador && rangoBorrador
    ? null
    : tipo === 'semana'
      ? 'Elige un día válido para consultar.'
      : 'Escribe un año válido entre 1000 y 9999.';
  const hayCambiosPendientes = Boolean(
    informe && aplicado && rangoBorrador &&
    (rangoBorrador.fechaInicio !== aplicado.rango.fechaInicio ||
      rangoBorrador.fechaFin !== aplicado.rango.fechaFin),
  );

  const actualizarSemana = (mes: number, anio: string) => {
    const semana = analizarFechaCivil(estado.semana);
    const añoNumero = /^\d{4}$/.test(anio) ? Number(anio) : semana?.año;
    if (!semana || !añoNumero || añoNumero < 1000 || añoNumero > 9999) return;
    const dia = Math.min(semana.dia, diasEnMes(añoNumero, mes));
    setEstado((actual) => ({ ...actual, semana: `${String(añoNumero).padStart(4, '0')}-${String(mes).padStart(2, '0')}-${String(dia).padStart(2, '0')}` }));
  };

  const cambiarEstado = (cambio: Partial<EstadoPeriodoInforme>) => {
    cambioRef.current += 1;
    setEstado((actual) => ({ ...actual, ...cambio }));
    setError(null);
  };

  const cambiarTipo = (nuevoTipo: TipoPeriodoInforme) => {
    cambioRef.current += 1;
    setTipo(nuevoTipo);
    setError(null);
  };

  const cambiarMes = (mes: number) => {
    cambiarEstado({ mes });
    actualizarSemana(mes, estado.anio);
  };

  const cambiarAnio = (anio: string) => {
    cambiarEstado({ anio });
    actualizarSemana(estado.mes, anio);
  };

  const cambiarSemana = (semana: string) => {
    const civil = analizarFechaCivil(semana);
    cambiarEstado({
      semana,
      ...(civil ? { mes: civil.mes, anio: String(civil.año) } : {}),
    });
  };

  const consultar = async () => {
    if (!fechaBorrador || !rangoBorrador) {
      setError(errorBorrador);
      return;
    }
    const version = cambioRef.current;
    const tipoConsultado = tipo;
    const fechaConsultada = fechaBorrador;
    const rangoConsultado = rangoBorrador;
    setCargando(true);
    setError(null);
    try {
      const resultado = await obtenerInformePeriodo(tipoConsultado, fechaConsultada, token);
      if (version !== cambioRef.current) return;
      setInforme(resultado);
      setAplicado({ tipo: tipoConsultado, fecha: fechaConsultada, rango: rangoConsultado });
    } catch (fallo) {
      if (version !== cambioRef.current) return;
      setError(fallo instanceof Error ? fallo.message : 'No fue posible consultar el informe');
    } finally {
      setCargando(false);
    }
  };

  const exportar = async (formato: 'pdf' | 'xlsx') => {
    if (!aplicado || !informe || cargando) return;
    setExportando(formato);
    setError(null);
    try {
      const blob = formato === 'pdf'
        ? await descargarInformePdf(aplicado.tipo, aplicado.fecha, token)
        : await descargarInformeExcel(aplicado.tipo, aplicado.fecha, token);
      descargarBlob(blob, `informe-${aplicado.tipo}-${aplicado.fecha}.${formato}`);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : 'No fue posible descargar el informe');
    } finally {
      setExportando(null);
    }
  };

  const filasEstado = Object.entries(informe?.porEstado ?? {});
  return (
    <main className="space-y-6 bg-page p-4 text-text-main sm:p-6 lg:p-8">
      <header>
        <p className="text-sm font-bold uppercase tracking-wide text-brand">FindU · UNIFRANZ</p>
        <h1 className="mt-1 text-3xl font-extrabold text-text-main">Informes administrativos</h1>
        <p className="mt-2 max-w-3xl text-text-muted">
          Consulta reportes creados por <strong>fecha_creacion</strong>. Los estados y la visibilidad son actuales;
          Inactivos agrupa archivados y desactivados.
        </p>
      </header>
      <section className="rounded-panel border border-border-ui bg-paper p-4 shadow-sm sm:p-6" aria-label="Controles del informe">
        <div className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] md:items-end">
          <label className="text-sm font-semibold text-text-main">
            Periodicidad
            <select
              className="mt-1 min-h-11 w-full rounded-xl border border-text-muted/60 bg-paper px-3 text-text-main focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand"
              value={tipo}
              disabled={cargando || exportando !== null}
              onChange={(evento) => cambiarTipo(evento.target.value as TipoPeriodoInforme)}
            >
              <option value="semana">Semanal</option>
              <option value="mes">Mensual</option>
              <option value="anio">Anual</option>
            </select>
          </label>
          <SelectorPeriodoInforme
            tipo={tipo}
            estado={estado}
            disabled={cargando || exportando !== null}
            onSemanaChange={cambiarSemana}
            onMesChange={cambiarMes}
            onAnioChange={cambiarAnio}
          />
          <button
            type="button"
            onClick={consultar}
            disabled={cargando || exportando !== null || Boolean(errorBorrador)}
            className="min-h-11 rounded-full bg-brand px-5 font-bold text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:opacity-50"
          >
            {cargando ? 'Consultando…' : 'Consultar informe'}
          </button>
        </div>
        <div className="mt-4 space-y-1 text-sm">
          <p className="text-text-main"><strong>Periodo seleccionado:</strong> {etiquetaRango(rangoBorrador)}</p>
          <p className="text-text-muted">Zona horaria: America/La_Paz.</p>
          {errorBorrador && <p className="text-danger" role="alert">{errorBorrador}</p>}
          {hayCambiosPendientes && <p className="font-semibold text-state-warning" role="status">Cambios pendientes. Pulsa Consultar para actualizar</p>}
        </div>
      </section>
      {error && <div role="alert" className="rounded-xl border border-danger/30 bg-red-50 p-4 text-danger">{error}</div>}
      {!informe && !cargando && !error && <p className="rounded-xl border border-border-ui bg-paper p-6 text-text-muted">Consulta un periodo para ver sus agregados.</p>}
      {informe && (
        <section className="space-y-6" aria-live="polite">
          <div className="rounded-xl border border-border-ui bg-paper p-4 text-sm text-text-muted">
            <p><strong className="text-text-main">Mostrando reportes creados del {etiquetaRango(aplicado?.rango ?? null)}</strong></p>
            <p className="mt-1">Los resultados usan el estado actual de cada reporte.</p>
            {hayCambiosPendientes && <p className="mt-1 font-semibold text-state-warning">Se exportarán los resultados mostrados, no los cambios pendientes.</p>}
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            {[
              ['Total', informe.totales.total],
              ['Activos', informe.totales.activos],
              ['Inactivos', informe.totales.inactivos],
            ].map(([etiqueta, valor]) => (
              <article key={String(etiqueta)} className="rounded-card border border-border-ui bg-paper p-5">
                <p className="text-sm font-semibold text-text-muted">{etiqueta}</p>
                <p className="mt-2 text-3xl font-extrabold text-text-main">{valor}</p>
              </article>
            ))}
          </div>
          <div className="grid gap-6 lg:grid-cols-2">
            <Tabla titulo="Por estado" encabezados={['Estado', 'Conteo']} filas={filasEstado.map(([estadoActual, count]) => [estadoActual, String(count)])} />
            <Tabla titulo="Series por fecha" encabezados={['Fecha', 'Conteo']} filas={informe.seriesFechas.map((fila) => [fila.fecha, String(fila.count)])} />
            <Tabla titulo="Series por ubicación" encabezados={['Campus', 'Ubicación', 'Conteo']} filas={informe.seriesUbicaciones.map((fila) => [fila.campus, fila.ubicacion, String(fila.count)])} />
          </div>
          <div className="flex flex-wrap gap-3">
            <button type="button" disabled={exportando !== null || cargando} onClick={() => exportar('pdf')} className="min-h-11 rounded-full border border-ink bg-ink px-5 font-bold text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand disabled:opacity-50">{exportando === 'pdf' ? 'Generando PDF…' : 'Exportar PDF'}</button>
            <button type="button" disabled={exportando !== null || cargando} onClick={() => exportar('xlsx')} className="min-h-11 rounded-full border border-brand bg-brand px-5 font-bold text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-ink disabled:opacity-50">{exportando === 'xlsx' ? 'Generando Excel…' : 'Exportar Excel (.xlsx)'}</button>
          </div>
        </section>
      )}
    </main>
  );
};

function Tabla({ titulo, encabezados, filas }: { readonly titulo: string; readonly encabezados: readonly string[]; readonly filas: readonly string[][] }) {
  return (
    <section className="overflow-hidden rounded-card border border-border-ui bg-paper">
      <h2 className="border-b border-border-ui px-5 py-4 text-lg font-bold text-text-main">{titulo}</h2>
      {filas.length === 0 ? <p className="p-5 text-sm text-text-muted">Sin datos disponibles.</p> : (
        <div className="overflow-x-auto">
          <table className="min-w-full text-left text-sm">
            <thead className="bg-brand-soft text-text-main"><tr>{encabezados.map((encabezado) => <th key={encabezado} scope="col" className="px-5 py-3 font-bold">{encabezado}</th>)}</tr></thead>
            <tbody>{filas.map((fila, indice) => <tr key={`${titulo}-${indice}`} className="border-t border-border-ui">{fila.map((celda, columna) => <td key={`${indice}-${columna}`} className="px-5 py-3 text-text-main">{celda}</td>)}</tr>)}</tbody>
          </table>
        </div>
      )}
    </section>
  );
}

export default InformesView;
