import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Download, Eye, Plus, RefreshCw, X } from 'lucide-react';
import { ErrorApi } from '../services/api';
import {
  crearProcesoDonacion,
  descargarDonacionesPdf,
  listarElegiblesDonacion,
  listarProcesosDonacion,
  obtenerDetalleProcesoDonacion,
} from '../services/donacionService';
import type {
  DetalleProcesoDonacion,
  ElegibleDonacion,
  ProcesoDonacion,
} from '../types/api';

interface DonacionesViewProps {
  readonly token: string;
}

function claveNueva(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `donacion-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

const DonacionesView: React.FC<DonacionesViewProps> = ({ token }) => {
  const [desde, setDesde] = useState('');
  const [hasta, setHasta] = useState('');
  const [procesos, setProcesos] = useState<readonly ProcesoDonacion[]>([]);
  const [elegibles, setElegibles] = useState<readonly ElegibleDonacion[]>([]);
  const [detalle, setDetalle] = useState<DetalleProcesoDonacion | null>(null);
  const [nuevo, setNuevo] = useState(false);
  const [seleccionados, setSeleccionados] = useState<readonly number[]>([]);
  const [destinatario, setDestinatario] = useState('');
  const [fechaEntrega, setFechaEntrega] = useState('');
  const [cargando, setCargando] = useState(true);
  const [enviando, setEnviando] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);

  const cargarProcesos = useCallback(async () => {
    setCargando(true);
    setError(null);
    try {
      setProcesos(await listarProcesosDonacion(token, desde || undefined, hasta || undefined));
    } catch (fallo) {
      setError(fallo instanceof ErrorApi ? fallo.message : 'No fue posible cargar donaciones.');
    } finally {
      setCargando(false);
    }
  }, [desde, hasta, token]);

  useEffect(() => {
    void cargarProcesos();
  }, [cargarProcesos]);

  const abrirNuevo = async () => {
    setNuevo(true);
    setError(null);
    try {
      setElegibles(await listarElegiblesDonacion(token));
    } catch (fallo) {
      setError(fallo instanceof ErrorApi ? fallo.message : 'No fue posible cargar elegibles.');
    }
  };

  const alternarSeleccion = (id: number) => {
    setSeleccionados((actuales) =>
      actuales.includes(id)
        ? actuales.filter((actual) => actual !== id)
        : [...actuales, id].sort((a, b) => a - b),
    );
  };

  const confirmar = async () => {
    if (enviando || seleccionados.length === 0 || !destinatario.trim() || !fechaEntrega) {
      setError('Selecciona objetos, destinatario y fecha de entrega.');
      return;
    }
    setEnviando(true);
    setError(null);
    try {
      await crearProcesoDonacion(token, {
        destinatario: destinatario.trim(),
        fecha_entrega: fechaEntrega,
        reporte_ids: seleccionados,
        idempotencia_clave: claveNueva(),
      });
      setNuevo(false);
      setSeleccionados([]);
      setDestinatario('');
      setFechaEntrega('');
      setAviso('Proceso de donación confirmado.');
      await cargarProcesos();
    } catch (fallo) {
      setError(
        fallo instanceof ErrorApi && fallo.esConflicto
          ? 'Algunos objetos ya no son elegibles. Revisa la selección actualizada.'
          : fallo instanceof Error
            ? fallo.message
            : 'No fue posible confirmar la donación.',
      );
      if (fallo instanceof ErrorApi && fallo.esConflicto) {
        try {
          setElegibles(await listarElegiblesDonacion(token));
        } catch {
          // Mantener el error de conflicto visible y no reemplazarlo por un falso vacío.
        }
      }
    } finally {
      setEnviando(false);
    }
  };

  const exportar = async () => {
    if (!desde || !hasta) {
      setError('Indica desde y hasta para exportar el PDF.');
      return;
    }
    try {
      const blob = await descargarDonacionesPdf(token, desde, hasta);
      const url = URL.createObjectURL(blob);
      const enlace = document.createElement('a');
      enlace.href = url;
      enlace.download = 'donaciones-periodo.pdf';
      enlace.click();
      URL.revokeObjectURL(url);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : 'No fue posible exportar el PDF.');
    }
  };

  const idsSeleccionados = useMemo(() => new Set(seleccionados), [seleccionados]);

  return (
    <main className="mx-auto w-full max-w-[1600px] space-y-6 px-4 py-6 sm:px-6 lg:px-8">
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-xs font-bold uppercase tracking-[0.16em] text-brand">Operación administrativa</p>
          <h1 className="mt-1 text-3xl font-extrabold text-text-main">Donaciones</h1>
          <p className="mt-2 max-w-2xl text-sm text-text-muted">
            Registra entregas institucionales por proceso, sin archivar automáticamente los objetos.
          </p>
        </div>
        <button type="button" onClick={() => void abrirNuevo()} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-brand px-5 font-bold text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand">
          <Plus size={18} aria-hidden="true" /> Iniciar nuevo proceso de donación
        </button>
      </header>

      {(error || aviso) && (
        <div role={error ? 'alert' : 'status'} className={`rounded-xl border p-3 text-sm ${error ? 'border-red-200 bg-red-50 text-red-800' : 'border-green-200 bg-green-50 text-green-800'}`}>
          {error || aviso}
          {error && <button type="button" className="ml-3 font-bold underline" onClick={() => setError(null)}>Cerrar</button>}
        </div>
      )}

      <section className="rounded-panel border border-border-ui bg-paper p-4 shadow-sm" aria-label="Filtros de donaciones">
        <div className="flex flex-wrap items-end gap-3">
          <label className="text-sm font-semibold text-text-main">Desde
            <input type="date" value={desde} onChange={(e) => setDesde(e.target.value)} className="mt-1 block min-h-11 rounded-xl border border-border-ui px-3" />
          </label>
          <label className="text-sm font-semibold text-text-main">Hasta
            <input type="date" value={hasta} onChange={(e) => setHasta(e.target.value)} className="mt-1 block min-h-11 rounded-xl border border-border-ui px-3" />
          </label>
          <button type="button" onClick={() => void cargarProcesos()} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border-ui px-4 font-bold text-text-main hover:bg-brand-soft">
            <RefreshCw size={17} aria-hidden="true" /> Aplicar filtro
          </button>
          <button type="button" onClick={() => void exportar()} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-ink px-4 font-bold text-white">
            <Download size={17} aria-hidden="true" /> Exportar PDF
          </button>
        </div>
      </section>

      <section className="overflow-hidden rounded-panel border border-border-ui bg-paper shadow-sm">
        <div className="border-b border-border-ui px-5 py-4">
          <h2 className="font-extrabold text-text-main">Historial de procesos</h2>
        </div>
        {cargando ? <p className="p-5 text-sm text-text-muted">Cargando procesos…</p> : procesos.length === 0 ? (
          <p className="p-5 text-sm text-text-muted">Sin procesos registrados en el periodo.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-sm">
              <thead className="bg-page text-xs uppercase tracking-wide text-text-muted">
                <tr><th className="px-5 py-3">Proceso</th><th className="px-5 py-3">Fecha</th><th className="px-5 py-3">Destinatario</th><th className="px-5 py-3">Objetos</th><th className="px-5 py-3">Acción</th></tr>
              </thead>
              <tbody>
                {procesos.map((proceso) => (
                  <tr key={proceso.id} className="border-t border-border-ui">
                    <td className="px-5 py-4 font-bold">#{proceso.id}</td>
                    <td className="px-5 py-4">{proceso.fecha_entrega}</td>
                    <td className="px-5 py-4">{proceso.destinatario}</td>
                    <td className="px-5 py-4">{proceso.cantidad_objetos}</td>
                    <td className="px-5 py-4"><button type="button" onClick={() => void obtenerDetalleProcesoDonacion(token, proceso.id).then(setDetalle).catch((fallo) => setError(fallo instanceof Error ? fallo.message : 'No fue posible cargar el detalle.'))} className="inline-flex min-h-10 items-center gap-2 rounded-full px-3 font-bold text-brand hover:bg-brand-soft"><Eye size={16} aria-hidden="true" /> Ver detalle</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {nuevo && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-ink/55 p-4">
          <section role="dialog" aria-modal="true" aria-labelledby="nuevo-proceso-titulo" className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-panel bg-paper p-6 shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div><h2 id="nuevo-proceso-titulo" className="text-xl font-extrabold text-text-main">Nuevo proceso de donación</h2><p className="mt-1 text-sm text-text-muted">Revisa reclamos pendientes antes de la confirmación única.</p></div>
              <button type="button" onClick={() => setNuevo(false)} className="inline-flex size-10 items-center justify-center rounded-full hover:bg-page" aria-label="Cerrar nuevo proceso"><X size={20} /></button>
            </div>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              {elegibles.map((objeto) => (
                <label key={objeto.id} className={`cursor-pointer rounded-xl border p-4 ${idsSeleccionados.has(objeto.id) ? 'border-brand bg-brand-soft' : 'border-border-ui'}`}>
                  <input type="checkbox" className="sr-only" checked={idsSeleccionados.has(objeto.id)} onChange={() => alternarSeleccion(objeto.id)} />
                  <span className="block font-bold">#{objeto.id} — {objeto.titulo}</span>
                  <span className="mt-1 block text-xs text-text-muted">{objeto.categoria || 'Sin categoría'} · {objeto.ubicacion || objeto.campus || 'Sin ubicación'}</span>
                  <span className="mt-2 block text-xs font-semibold text-amber-800">Reclamos pendientes: {objeto.reclamos_pendientes}</span>
                </label>
              ))}
            </div>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <label className="text-sm font-semibold">Destinatario
                <input maxLength={255} value={destinatario} onChange={(e) => setDestinatario(e.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-border-ui px-3" />
              </label>
              <label className="text-sm font-semibold">Fecha de entrega
                <input type="date" value={fechaEntrega} onChange={(e) => setFechaEntrega(e.target.value)} className="mt-1 min-h-11 w-full rounded-xl border border-border-ui px-3" />
              </label>
            </div>
            <div className="mt-6 flex flex-wrap justify-end gap-3">
              <button type="button" onClick={() => setNuevo(false)} disabled={enviando} className="min-h-11 rounded-full border border-border-ui px-5 font-bold">Cancelar</button>
              <button type="button" onClick={() => void confirmar()} disabled={enviando} className="min-h-11 rounded-full bg-brand px-5 font-bold text-ink">{enviando ? 'Confirmando…' : 'Confirmar donación'}</button>
            </div>
          </section>
        </div>
      )}

      {detalle && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-ink/55 p-4">
          <section role="dialog" aria-modal="true" className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-panel bg-paper p-6 shadow-2xl">
            <div className="flex justify-between gap-4"><h2 className="text-xl font-extrabold">Proceso #{detalle.id}</h2><button type="button" onClick={() => setDetalle(null)} aria-label="Cerrar detalle"><X /></button></div>
            <p className="mt-2 text-sm text-text-muted">{detalle.fecha_entrega} · {detalle.destinatario} · responsable: {detalle.responsable_nombre}</p>
            <ul className="mt-5 space-y-3">{detalle.objetos.map((objeto) => <li key={objeto.id} className="rounded-xl border border-border-ui p-3"><strong>#{objeto.id} — {objeto.titulo}</strong><p className="text-sm text-text-muted">{objeto.categoria || 'Sin categoría'} · {objeto.ubicacion || objeto.campus || 'Sin ubicación'} · {objeto.fecha_incidente}</p>{objeto.imagen && <img src={objeto.imagen} alt={`Fotografía de ${objeto.titulo}`} className="mt-2 h-24 w-32 rounded-lg object-cover" />}</li>)}</ul>
          </section>
        </div>
      )}
    </main>
  );
};

export default DonacionesView;
