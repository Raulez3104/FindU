import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { AlertCircle, Check, ChevronRight, ClipboardCheck, RefreshCw, X } from 'lucide-react';
import { ErrorApi } from '../services/api';
import { listarReclamos, resolverReclamo } from '../services/reclamoService';
import type {
  Administrador,
  EstadoReclamo,
  ReclamoAdministrativo,
} from '../types/api';

interface ReclamosViewProps {
  admin: Administrador;
}

type Resolucion = 'rechazado';

/*
const LegacyModalDevolucionReclamo: React.FC<{
  readonly reclamo: ReclamoAdministrativo;
  readonly onClose: () => void;
  readonly onConfirm: (datos: DatosDevolucionReporte) => Promise<void>;
}> = ({ reclamo, onClose, onConfirm }) => {
  const [nombre, setNombre] = useState('');
  const [comprobante, setComprobante] = useState('');
  const [perdido, setPerdido] = useState('');
  const [motivo, setMotivo] = useState('');
  const [sinEnlace, setSinEnlace] = useState(false);
  const [busqueda, setBusqueda] = useState('');
  const [candidatos, setCandidatos] = useState<readonly { id: number; titulo: string }[]>([]);
  const [errorLocal, setErrorLocal] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);

  useEffect(() => {
    void obtenerCandidatosDevolucion(reclamo.reporte.id, { reclamoId: reclamo.id, q: busqueda })
      .then((respuesta) => setCandidatos(respuesta.candidatos))
      .catch(() => setErrorLocal('No fue posible cargar los reportes perdidos elegibles.'));
  }, [busqueda, reclamo.id, reclamo.reporte.id]);

  const confirmar = async () => {
    if (enviando) return;
    if (!nombre.trim() || !comprobante.trim() || (!sinEnlace && !perdido) ||
        (sinEnlace && !motivo.trim())) {
      setErrorLocal('Completa A10 y selecciona una contraparte o un motivo.');
      return;
    }
    setEnviando(true);
    setErrorLocal(null);
    try {
      await onConfirm({
        nombre_receptor: nombre.trim(),
        referencia_comprobante: comprobante.trim(),
        reclamo_id: reclamo.id,
        ...(sinEnlace
          ? { sin_contraparte: true, motivo_sin_contraparte: motivo.trim() }
          : { reporte_perdido_id: Number(perdido) }),
      });
    } catch (fallo) {
      setErrorLocal(fallo instanceof Error ? fallo.message : 'No fue posible confirmar la devolución.');
    } finally {
      setEnviando(false);
    }
  };

  return (
    <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/55 p-4">
      <div role="dialog" aria-modal="true" className="w-full max-w-lg rounded-panel bg-paper p-6 shadow-2xl">
        <h2 className="text-xl font-extrabold text-text-main">Confirmación única de entrega</h2>
        <p className="mt-2 text-sm text-text-muted">
          Reclamo #{reclamo.id} — {reclamo.reclamante.nombre}. La aprobación se registra junto con la entrega.
        </p>
        {errorLocal && <p role="alert" className="mt-3 rounded-btn bg-danger-soft p-3 text-sm text-danger">{errorLocal}</p>}
        <div className="mt-4 space-y-3">
          <input aria-label="Nombre del receptor" placeholder="Nombre del receptor *" value={nombre} onChange={(e) => setNombre(e.target.value)} disabled={enviando} className="min-h-11 w-full rounded-xl border border-border-ui px-3" />
          <input aria-label="Referencia del comprobante" placeholder="Referencia del comprobante *" value={comprobante} onChange={(e) => setComprobante(e.target.value)} disabled={enviando} className="min-h-11 w-full rounded-xl border border-border-ui px-3" />
          <input aria-label="Buscar contraparte por título o ID" placeholder="Título o ID de contraparte" value={busqueda} onChange={(e) => setBusqueda(e.target.value)} disabled={enviando} className="min-h-11 w-full rounded-xl border border-border-ui px-3" />
          <select aria-label="Reporte perdido contraparte" value={sinEnlace ? '' : perdido} onChange={(e) => { setPerdido(e.target.value); setSinEnlace(false); }} disabled={enviando || sinEnlace} className="min-h-11 w-full rounded-xl border border-border-ui px-3">
            <option value="">Selecciona reporte perdido</option>
            {candidatos.map((candidato) => <option key={candidato.id} value={candidato.id}>#{candidato.id} — {candidato.titulo}</option>)}
          </select>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={sinEnlace} onChange={(e) => { setSinEnlace(e.target.checked); setPerdido(''); }} disabled={enviando} />
            Cerrar sin enlace
          </label>
          {sinEnlace && <textarea aria-label="Motivo de cierre sin enlace" placeholder="Motivo obligatorio *" value={motivo} onChange={(e) => setMotivo(e.target.value)} disabled={enviando} className="min-h-20 w-full rounded-xl border border-border-ui p-3" />}
        </div>
        <div className="mt-6 flex justify-end gap-3">
          <button type="button" onClick={onClose} disabled={enviando} className="min-h-11 rounded-full border border-ink px-5 font-bold">Cancelar</button>
          <button type="button" onClick={() => void confirmar()} disabled={enviando} className="min-h-11 rounded-full bg-brand px-5 font-bold text-ink">{enviando ? 'Guardando…' : 'Confirmar entrega'}</button>
        </div>
      </div>
    </div>
  );
};
*/

const etiquetas: Record<EstadoReclamo, string> = {
  pendiente: 'Pendiente',
  aprobado: 'Aprobado',
  rechazado: 'Rechazado',
  cancelado: 'Cancelado',
};

const clasesEstado: Record<EstadoReclamo, string> = {
  pendiente: 'bg-amber-50 text-amber-800',
  aprobado: 'bg-green-50 text-green-800',
  rechazado: 'bg-red-50 text-red-800',
  cancelado: 'bg-gray-100 text-gray-700',
};

function fechaVisible(fecha: string) {
  return new Intl.DateTimeFormat('es-BO', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(new Date(fecha));
}

const ReclamosView: React.FC<ReclamosViewProps> = ({ admin }) => {
  const navigate = useNavigate();
  const [estado, setEstado] = useState<EstadoReclamo>('pendiente');
  const [reclamos, setReclamos] = useState<readonly ReclamoAdministrativo[]>([]);
  const [cursor, setCursor] = useState<number | null>(null);
  const [cargando, setCargando] = useState(true);
  const [cargandoMas, setCargandoMas] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [confirmacion, setConfirmacion] = useState<{
    reclamo: ReclamoAdministrativo;
    estado: Resolucion;
  } | null>(null);
  const [resolviendoId, setResolviendoId] = useState<number | null>(null);
  const botonCancelarRef = useRef<HTMLButtonElement>(null);
  const puedeResolver = admin.rol === 'admin' || admin.rol === 'personal_servicios';

  const cargar = useCallback(
    async (anexar = false, cursorId?: number) => {
      if (anexar) {
        setCargandoMas(true);
      } else {
        setCargando(true);
      }
      setError(null);
      try {
        const pagina = await listarReclamos({ estado, cursorId });
        setReclamos((actuales) =>
          anexar
            ? [
                ...actuales,
                ...pagina.reclamos.filter(
                  (reclamo) => !actuales.some((actual) => actual.id === reclamo.id),
                ),
              ]
            : pagina.reclamos,
        );
        setCursor(pagina.siguiente_cursor?.id ?? null);
      } catch (fallo) {
        setError(
          fallo instanceof ErrorApi && fallo.message
            ? fallo.message
            : 'No fue posible cargar los reclamos. Intenta de nuevo.',
        );
      } finally {
        if (anexar) {
          setCargandoMas(false);
        } else {
          setCargando(false);
        }
      }
    },
    [estado],
  );

  useEffect(() => {
    setAviso(null);
    void cargar();
  }, [cargar]);

  useEffect(() => {
    if (!confirmacion) return;
    const frame = window.requestAnimationFrame(() => botonCancelarRef.current?.focus());
    const cerrarConEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && resolviendoId === null) {
        setConfirmacion(null);
      }
    };
    document.addEventListener('keydown', cerrarConEscape);
    return () => {
      window.cancelAnimationFrame(frame);
      document.removeEventListener('keydown', cerrarConEscape);
    };
  }, [confirmacion, resolviendoId]);

  const confirmarResolucion = async () => {
    if (!confirmacion || resolviendoId !== null) return;
    const { reclamo, estado: estadoNuevo } = confirmacion;
    setResolviendoId(reclamo.id);
    setError(null);
    setAviso(null);
    try {
      const respuesta = await resolverReclamo(reclamo.id, 'rechazado');
      setAviso(
        respuesta.cambiado
          ? `Reclamo ${etiquetas[estadoNuevo].toLowerCase()} correctamente.`
          : 'El reclamo ya se encontraba en ese estado.',
      );
      setConfirmacion(null);
      await cargar();
    } catch (fallo) {
      setConfirmacion(null);
      const mensaje =
        fallo instanceof ErrorApi && fallo.esConflicto
          ? 'El reclamo cambió mientras lo revisabas. Actualizamos el listado.'
          : fallo instanceof ErrorApi && fallo.message
            ? fallo.message
            : 'No se pudo resolver el reclamo.';
      await cargar();
      setError(mensaje);
    } finally {
      setResolviendoId(null);
    }
  };

  const acciones = (reclamo: ReclamoAdministrativo) =>
    puedeResolver && reclamo.estado === 'pendiente' ? (
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          disabled={resolviendoId !== null}
          onClick={() => navigate(`/reportes/${reclamo.reporte.id}?reclamoId=${reclamo.id}`)}
          className="inline-flex min-h-11 items-center gap-2 rounded-full bg-brand px-4 py-2 text-sm font-bold text-ink disabled:cursor-not-allowed disabled:opacity-50"
        >
          <Check size={17} aria-hidden="true" />
          Abrir entrega integrada
        </button>
        <button
          type="button"
          disabled={resolviendoId !== null}
          onClick={() => setConfirmacion({ reclamo, estado: 'rechazado' })}
          className="inline-flex min-h-11 items-center gap-2 rounded-full border border-danger px-4 py-2 text-sm font-bold text-danger disabled:cursor-not-allowed disabled:opacity-50"
        >
          <X size={17} aria-hidden="true" />
          Rechazar
        </button>
      </div>
    ) : (
      <span className="text-sm text-text-muted">
        {puedeResolver ? 'Sin acciones disponibles' : 'Solo lectura'}
      </span>
    );

  return (
    <section aria-labelledby="titulo-reclamos" className="space-y-6">
      <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="text-sm font-bold uppercase tracking-wide text-brand">Gestión presencial</p>
          <h1 id="titulo-reclamos" className="mt-1 text-3xl font-extrabold text-text-main">
            Reclamos
          </h1>
          <p className="mt-2 max-w-2xl text-sm text-text-muted">
            Revisa las solicitudes sin confirmar propiedad. La verificación continúa en Servicios
            Estudiantiles.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void cargar()}
          disabled={cargando}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-ink px-4 py-2 text-sm font-bold text-ink disabled:opacity-50"
        >
          <RefreshCw size={17} aria-hidden="true" />
          Actualizar
        </button>
      </header>

      {!puedeResolver && (
        <div className="rounded-card border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900">
          Tu rol puede consultar reclamos, pero no aprobarlos ni rechazarlos.
        </div>
      )}

      <div className="rounded-card border border-border-ui bg-paper p-4">
        <label htmlFor="filtro-estado" className="mb-2 block text-sm font-bold text-text-main">
          Estado
        </label>
        <div className="findu-select-control max-w-xs">
          <select
            id="filtro-estado"
            value={estado}
            onChange={(event) => setEstado(event.target.value as EstadoReclamo)}
            className="findu-select"
          >
            {Object.entries(etiquetas).map(([valor, etiqueta]) => (
              <option key={valor} value={valor}>
                {etiqueta}
              </option>
            ))}
          </select>
        </div>
      </div>

      {aviso && (
        <div role="status" className="rounded-card border border-green-200 bg-green-50 p-4 text-sm text-green-900">
          {aviso}
        </div>
      )}

      {error && (
        <div role="alert" className="flex items-start gap-3 rounded-card border border-red-200 bg-red-50 p-4 text-sm text-red-900">
          <AlertCircle className="mt-0.5 shrink-0" size={19} aria-hidden="true" />
          <span>{error}</span>
        </div>
      )}

      {cargando ? (
        <div className="rounded-card border border-border-ui bg-paper p-10 text-center text-text-muted">
          Cargando reclamos…
        </div>
      ) : reclamos.length === 0 ? (
        <div className="rounded-card border border-border-ui bg-paper p-10 text-center">
          <ClipboardCheck className="mx-auto text-text-muted" size={42} aria-hidden="true" />
          <h2 className="mt-3 text-lg font-bold text-text-main">Sin reclamos en este estado</h2>
          <p className="mt-1 text-sm text-text-muted">Prueba otro filtro o actualiza el listado.</p>
        </div>
      ) : (
        <>
          <div className="hidden overflow-hidden rounded-card border border-border-ui bg-paper md:block">
            <table className="w-full border-collapse text-left">
              <thead className="bg-page text-xs uppercase tracking-wide text-text-muted">
                <tr>
                  <th className="px-4 py-3">Reporte</th>
                  <th className="px-4 py-3">Reclamante</th>
                  <th className="px-4 py-3">Estado</th>
                  <th className="px-4 py-3">Actualizado</th>
                  <th className="px-4 py-3">Acciones</th>
                </tr>
              </thead>
              <tbody>
                {reclamos.map((reclamo) => (
                  <tr key={reclamo.id} className="border-t border-border-ui align-top">
                    <td className="px-4 py-4">
                      <p className="font-bold text-text-main">{reclamo.reporte.titulo}</p>
                      <p className="mt-1 text-xs text-text-muted">Reporte #{reclamo.reporte.id}</p>
                      <span className="mt-1 inline-flex rounded-full bg-gray-100 px-2 py-0.5 text-[11px] font-bold text-gray-700">
                        {reclamo.reporte.visibilidad === 'desactivado'
                          ? 'Desactivado'
                          : reclamo.reporte.visibilidad === 'archivado' || !reclamo.reporte.activo
                            ? 'Archivado'
                            : 'Activo'}
                      </span>
                    </td>
                    <td className="px-4 py-4 text-sm text-text-main">
                      {reclamo.reclamante.nombre}
                    </td>
                    <td className="px-4 py-4">
                      <span className={`inline-flex rounded-full px-3 py-1 text-xs font-bold ${clasesEstado[reclamo.estado]}`}>
                        {etiquetas[reclamo.estado]}
                      </span>
                    </td>
                    <td className="px-4 py-4 text-sm text-text-muted">
                      {fechaVisible(reclamo.fecha_actualizacion)}
                    </td>
                    <td className="px-4 py-4">{acciones(reclamo)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="space-y-3 md:hidden">
            {reclamos.map((reclamo) => (
              <article key={reclamo.id} className="rounded-card border border-border-ui bg-paper p-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h2 className="font-bold text-text-main">{reclamo.reporte.titulo}</h2>
                    <p className="mt-1 text-sm text-text-muted">{reclamo.reclamante.nombre}</p>
                    <p className="mt-1 text-xs font-bold text-text-muted">
                      {reclamo.reporte.visibilidad === 'desactivado' ? 'Desactivado' : 'Visible'}
                    </p>
                  </div>
                  <span className={`rounded-full px-3 py-1 text-xs font-bold ${clasesEstado[reclamo.estado]}`}>
                    {etiquetas[reclamo.estado]}
                  </span>
                </div>
                <p className="my-3 text-xs text-text-muted">
                  Actualizado {fechaVisible(reclamo.fecha_actualizacion)}
                </p>
                {acciones(reclamo)}
              </article>
            ))}
          </div>
        </>
      )}

      {cursor !== null && !cargando && (
        <div className="flex justify-center">
          <button
            type="button"
            disabled={cargandoMas}
            onClick={() => void cargar(true, cursor)}
            className="inline-flex min-h-11 items-center gap-2 rounded-full border border-ink px-5 py-2 font-bold text-ink disabled:opacity-50"
          >
            {cargandoMas ? 'Cargando…' : 'Cargar más'}
            {!cargandoMas && <ChevronRight size={17} aria-hidden="true" />}
          </button>
        </div>
      )}

      {confirmacion && (
        <div
          role="presentation"
          className="fixed inset-0 z-[70] flex items-center justify-center bg-black/55 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget && resolviendoId === null) {
              setConfirmacion(null);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="titulo-confirmacion-reclamo"
            className="w-full max-w-md rounded-panel bg-paper p-6 shadow-2xl"
          >
            <h2 id="titulo-confirmacion-reclamo" className="text-xl font-extrabold text-text-main">
              Rechazar reclamo
            </h2>
            <p className="mt-3 text-sm leading-6 text-text-muted">
              Confirma la resolución del reclamo sobre «{confirmacion.reclamo.reporte.titulo}».
              Esta decisión no entrega el objeto automáticamente.
            </p>
            <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <button
                ref={botonCancelarRef}
                type="button"
                disabled={resolviendoId !== null}
                onClick={() => setConfirmacion(null)}
                className="min-h-11 rounded-full border border-ink px-5 py-2 font-bold text-ink disabled:opacity-50"
              >
                Cancelar
              </button>
              <button
                type="button"
                disabled={resolviendoId !== null}
                onClick={() => void confirmarResolucion()}
                className="min-h-11 rounded-full bg-brand px-5 py-2 font-bold text-ink disabled:opacity-50"
              >
                {resolviendoId !== null ? 'Guardando…' : 'Confirmar'}
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
};

export default ReclamosView;
