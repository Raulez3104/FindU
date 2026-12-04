import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Download, Eye, Package, Plus, RefreshCw, X } from 'lucide-react';
import { ErrorApi, obtenerBaseUrl } from '../services/api';
import {
  crearProcesoDonacion,
  descargarProcesoDonacionPdf,
  descargarTodosProcesosDonacionPdf,
  listarElegiblesDonacion,
  listarProcesosDonacion,
  obtenerDetalleProcesoDonacion,
} from '../services/donacionService';
import type {
  DetalleProcesoDonacion,
  ElegibleDonacion,
  ProcesoDonacion,
} from '../types/api';
import SelectorFecha from './SelectorFecha';

interface DonacionesViewProps {
  readonly token: string;
}

function claveNueva(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `donacion-${Date.now()}-${Math.random().toString(36).slice(2)}`;
}

function resolverImagenDonacion(imagen: string | null): string | null {
  if (!imagen) return null;
  if (/^https?:\/\//i.test(imagen)) {
    try {
      const url = new URL(imagen);
      const base = obtenerBaseUrl();
      if (!base || url.origin !== new URL(base, window.location.origin).origin) return null;
      return url.toString();
    } catch {
      return null;
    }
  }
  const ruta = imagen.startsWith('/uploads/')
    ? imagen
    : `/uploads/${imagen.replace(/^\/+/, '')}`;
  return `${obtenerBaseUrl()}${ruta}`;
}

const ImagenDonacion: React.FC<{
  readonly imagen: string | null;
  readonly alt: string;
  readonly className?: string;
}> = ({ imagen, alt, className = 'size-11 rounded-lg object-cover' }) => {
  const [fallida, setFallida] = useState(false);
  const src = fallida ? null : resolverImagenDonacion(imagen);
  return src ? (
    <img src={src} alt={alt} className={className} onError={() => setFallida(true)} />
  ) : (
    <span className={`inline-flex items-center justify-center rounded-lg bg-page text-text-muted ${className}`} aria-label="Sin fotografía">
      <Package size={20} aria-hidden="true" />
    </span>
  );
};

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
  const [cargandoElegibles, setCargandoElegibles] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [descargandoPdf, setDescargandoPdf] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const claveProceso = useRef<string | null>(null);

  const cargarProcesos = useCallback(async (
    filtros: { readonly desde?: string; readonly hasta?: string } = {},
    silencioso = false,
  ) => {
    setCargando(true);
    if (!silencioso) setError(null);
    try {
      setProcesos(await listarProcesosDonacion(token, filtros.desde, filtros.hasta));
    } catch (fallo) {
      if (!silencioso) {
        setError(fallo instanceof ErrorApi ? fallo.message : 'No fue posible cargar donaciones.');
      }
    } finally {
      setCargando(false);
    }
  }, [token]);

  useEffect(() => {
    void cargarProcesos();
  }, [cargarProcesos]);

  const abrirNuevo = async () => {
    setNuevo(true);
    setError(null);
    setAviso(null);
    setSeleccionados([]);
    setDestinatario('');
    setFechaEntrega('');
    claveProceso.current = claveNueva();
    setElegibles([]);
    setCargandoElegibles(true);
    try {
      setElegibles(await listarElegiblesDonacion(token));
    } catch (fallo) {
      setError(fallo instanceof ErrorApi ? fallo.message : 'No fue posible cargar elegibles.');
    } finally {
      setCargandoElegibles(false);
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
        idempotencia_clave: claveProceso.current ?? claveNueva(),
      });
      setNuevo(false);
      claveProceso.current = null;
      setSeleccionados([]);
      setDestinatario('');
      setFechaEntrega('');
      setAviso('Proceso de donación confirmado.');
      void cargarProcesos({}, true);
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

  const aplicarFiltro = () => {
    const vacio = !desde && !hasta;
    const completo = Boolean(desde && hasta);
    if (!vacio && !completo) {
      setError('Completa Desde y Hasta para aplicar el filtro.');
      return;
    }
    if (completo && desde > hasta) {
      setError('Desde no puede ser posterior a Hasta.');
      return;
    }
    void cargarProcesos(
      completo ? { desde, hasta } : {},
    );
  };

  const descargar = async (
    tipo: string,
    nombre: string,
    obtenerPdf: () => Promise<Blob>,
  ) => {
    setDescargandoPdf(tipo);
    setError(null);
    try {
      const blob = await obtenerPdf();
      const url = URL.createObjectURL(blob);
      const enlace = document.createElement('a');
      enlace.href = url;
      enlace.download = nombre;
      enlace.click();
      URL.revokeObjectURL(url);
    } catch (fallo) {
      setError(fallo instanceof Error ? fallo.message : 'No fue posible exportar el PDF.');
    } finally {
      setDescargandoPdf(null);
    }
  };

  const idsSeleccionados = useMemo(() => new Set(seleccionados), [seleccionados]);

  return (
    <main className="mx-auto w-full max-w-[1600px] space-y-6 px-4 py-6 text-text-main sm:px-6 lg:px-8">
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

      {(error || aviso) && !nuevo && (
        <div role={error ? 'alert' : 'status'} className={`rounded-xl border p-3 text-sm ${error ? 'border-red-200 bg-red-50 text-red-800' : 'border-green-200 bg-green-50 text-green-800'}`}>
          {error || aviso}
          {error && <button type="button" className="ml-3 font-bold underline" onClick={() => setError(null)}>Cerrar</button>}
        </div>
      )}

      <section className="rounded-panel border border-border-ui bg-paper p-4 text-text-main shadow-sm" aria-label="Filtros de donaciones">
        <div className="flex flex-wrap items-end gap-3">
          <SelectorFecha id="donaciones-desde" label="Desde" value={desde} onChange={setDesde} />
          <SelectorFecha id="donaciones-hasta" label="Hasta" value={hasta} onChange={setHasta} />
          <button type="button" onClick={aplicarFiltro} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border-ui px-4 font-bold text-text-main hover:bg-brand-soft">
            <RefreshCw size={17} aria-hidden="true" /> Aplicar filtro
          </button>
          <button type="button" onClick={() => void descargar('general', 'donaciones-todos-los-procesos.pdf', () => descargarTodosProcesosDonacionPdf(token))} disabled={descargandoPdf !== null} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-ink px-4 font-bold text-white disabled:opacity-60">
            <Download size={17} aria-hidden="true" /> {descargandoPdf === 'general' ? 'Exportando…' : 'Exportar todos los procesos'}
          </button>
        </div>
        <p className="mt-3 text-xs text-text-muted">La exportación general incluye todos los procesos registrados, independientemente del filtro de fechas.</p>
      </section>

      <section className="overflow-hidden rounded-panel border border-border-ui bg-paper text-text-main shadow-sm">
        <div className="border-b border-border-ui px-5 py-4">
          <h2 className="font-extrabold text-text-main">Historial de procesos</h2>
        </div>
        {cargando ? <p className="p-5 text-sm text-text-muted">Cargando procesos…</p> : procesos.length === 0 ? (
          <p className="p-5 text-sm text-text-muted">Sin procesos registrados en el periodo.</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[680px] text-left text-sm text-text-main">
              <thead className="bg-page text-xs uppercase tracking-wide text-text-muted">
                <tr><th className="px-5 py-3">Proceso</th><th className="px-5 py-3">Fecha</th><th className="px-5 py-3">Destinatario</th><th className="px-5 py-3">Objetos</th><th className="px-5 py-3">Acción</th></tr>
              </thead>
              <tbody className="text-text-main">
                {procesos.map((proceso) => (
                  <tr key={proceso.id} className="border-t border-border-ui">
                    <td className="px-5 py-4 font-bold text-text-main">#{proceso.id}</td>
                    <td className="px-5 py-4 text-text-main">{proceso.fecha_entrega}</td>
                    <td className="px-5 py-4 text-text-main">{proceso.destinatario}</td>
                    <td className="px-5 py-4 text-text-main">{proceso.cantidad_objetos}</td>
                    <td className="px-5 py-4"><div className="flex flex-wrap gap-2"><button type="button" onClick={() => void obtenerDetalleProcesoDonacion(token, proceso.id).then(setDetalle).catch((fallo) => setError(fallo instanceof Error ? fallo.message : 'No fue posible cargar el detalle.'))} className="inline-flex min-h-10 items-center gap-2 rounded-full px-3 font-bold text-brand hover:bg-brand-soft"><Eye size={16} aria-hidden="true" /> Ver detalle</button><button type="button" onClick={() => void descargar(`proceso-${proceso.id}`, `donacion-proceso-${proceso.id}.pdf`, () => descargarProcesoDonacionPdf(token, proceso.id))} disabled={descargandoPdf !== null} className="inline-flex min-h-10 items-center gap-2 rounded-full px-3 font-bold text-text-main hover:bg-brand-soft disabled:opacity-60"><Download size={16} aria-hidden="true" /> PDF</button></div></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {nuevo && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-ink/55 p-4">
          <section role="dialog" aria-modal="true" aria-labelledby="nuevo-proceso-titulo" className="max-h-[90vh] w-full max-w-3xl overflow-y-auto rounded-panel bg-paper p-6 text-text-main shadow-2xl">
            <div className="flex items-start justify-between gap-4">
              <div><h2 id="nuevo-proceso-titulo" className="text-xl font-extrabold text-text-main">Nuevo proceso de donación</h2><p className="mt-1 text-sm text-text-muted">Revisa reclamos pendientes antes de la confirmación única.</p></div>
              <button type="button" onClick={() => setNuevo(false)} className="inline-flex size-10 items-center justify-center rounded-full text-text-main hover:bg-page focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand" aria-label="Cerrar nuevo proceso"><X size={20} /></button>
            </div>
            {error && <div role="alert" aria-live="assertive" className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800">{error}</div>}
            {cargandoElegibles && <p className="mt-4 text-sm text-text-muted" aria-live="polite">Cargando objetos elegibles…</p>}
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              {elegibles.map((objeto) => (
                  <label key={objeto.id} className={`cursor-pointer rounded-xl border p-4 text-text-main focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-brand focus-within:ring-2 focus-within:ring-brand/25 ${idsSeleccionados.has(objeto.id) ? 'border-brand bg-brand-soft' : 'border-border-ui bg-paper hover:border-brand/60 hover:bg-brand-soft'}`}>
                  <input type="checkbox" className="sr-only" checked={idsSeleccionados.has(objeto.id)} onChange={() => alternarSeleccion(objeto.id)} />
                  <span className="flex items-center gap-3"><ImagenDonacion key={`${objeto.id}-${objeto.imagen ?? 'sin-imagen'}`} imagen={objeto.imagen} alt={`Fotografía del objeto ${objeto.id}`} /><span className="block font-bold">#{objeto.id} — {objeto.titulo}</span></span>
                  <span className="mt-1 block text-xs text-text-muted">{objeto.categoria || 'Sin categoría'} · {objeto.ubicacion || objeto.campus || 'Sin ubicación'}</span>
                  <span className="mt-2 block text-xs font-semibold text-amber-800">Reclamos pendientes: {objeto.reclamos_pendientes}</span>
                </label>
              ))}
            </div>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <label className="text-sm font-semibold text-text-main">Destinatario
                <input maxLength={255} value={destinatario} onChange={(e) => setDestinatario(e.target.value)} placeholder="Nombre de la institución o destinatario" className="mt-1 min-h-11 w-full rounded-xl border border-text-muted/60 bg-paper px-3 py-2.5 text-base text-text-main outline-none placeholder:text-text-muted hover:border-brand/60 focus:border-brand focus:ring-2 focus:ring-brand/25 disabled:bg-page sm:text-sm" />
              </label>
              <SelectorFecha id="donaciones-fecha-entrega" label="Fecha de entrega" value={fechaEntrega} onChange={setFechaEntrega} />
            </div>
            <div className="mt-6 flex flex-wrap justify-end gap-3">
              <button type="button" onClick={() => setNuevo(false)} disabled={enviando} className="min-h-11 rounded-full border border-border-ui bg-paper px-5 font-bold text-text-main hover:bg-page focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:opacity-50">Cancelar</button>
              <button type="button" onClick={() => void confirmar()} disabled={enviando || cargandoElegibles} className="min-h-11 rounded-full bg-brand px-5 font-bold text-ink">{enviando ? 'Confirmando…' : 'Confirmar donación'}</button>
            </div>
          </section>
        </div>
      )}

      {detalle && (
        <div className="fixed inset-0 z-[70] flex items-center justify-center bg-ink/55 p-4">
          <section role="dialog" aria-modal="true" className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-panel bg-paper p-6 text-text-main shadow-2xl">
            <div className="flex justify-between gap-4"><h2 className="text-xl font-extrabold text-text-main">Proceso #{detalle.id}</h2><div className="flex items-center gap-2"><button type="button" onClick={() => void descargar(`detalle-${detalle.id}`, `donacion-proceso-${detalle.id}.pdf`, () => descargarProcesoDonacionPdf(token, detalle.id))} disabled={descargandoPdf !== null} className="inline-flex min-h-10 items-center gap-2 rounded-full px-3 font-bold text-text-main hover:bg-brand-soft disabled:opacity-60"><Download size={16} aria-hidden="true" /> PDF</button><button type="button" onClick={() => setDetalle(null)} className="inline-flex min-h-10 min-w-10 items-center justify-center rounded-full text-text-main hover:bg-page focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand" aria-label="Cerrar detalle"><X /></button></div></div>
            <p className="mt-2 text-sm text-text-muted">{detalle.fecha_entrega} · {detalle.destinatario} · responsable: {detalle.responsable_nombre}</p>
            <ul className="mt-5 space-y-3">{detalle.objetos.map((objeto) => <li key={objeto.id} className="rounded-xl border border-border-ui p-3"><div className="flex items-center gap-3"><ImagenDonacion key={`${objeto.id}-${objeto.imagen ?? 'sin-imagen'}`} imagen={objeto.imagen} alt={`Fotografía del objeto ${objeto.id}`} className="h-11 w-16 rounded-lg object-cover" /><strong>#{objeto.id} — {objeto.titulo}</strong></div><p className="mt-2 text-sm text-text-muted">{objeto.categoria || 'Sin categoría'} · {objeto.ubicacion || objeto.campus || 'Sin ubicación'} · {objeto.fecha_incidente}</p></li>)}</ul>
          </section>
        </div>
      )}
    </main>
  );
};

export default DonacionesView;
