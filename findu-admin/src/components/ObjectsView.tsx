import React, {
  useEffect,
  useLayoutEffect,
  useState,
  useCallback,
  useMemo,
  useRef,
} from 'react';
import { createPortal } from 'react-dom';
import { useNavigate } from 'react-router-dom';
import {
  Search,
  Eye,
  Calendar,
  MapPin,
  User,
  Package,
  CheckCircle,
  Clock,
  XCircle,
  Tag,
  AlertCircle,
  Shield,
  Compass,
  Plus,
  Loader2,
  History,
  Check,
  Edit3,
  Archive,
  RotateCcw,
  Gift,
  ArrowRightCircle,
} from 'lucide-react';
import type {
  Reporte,
  EstadoReporte,
  RespuestaTrazaReporte,
  EntradaTrazaHistorial,
  DatosDevolucionReporte,
  RespuestaEdicionReporte,
  CandidatoCierreReporte,
} from '../types/api';
import {
  listarReportes,
  obtenerReportePorId,
  recepcionarReporte,
  devolverReporte,
  cerrarReportePerdido,
  donarReporte,
  archivarReporte,
  reactivarReporte,
  obtenerTrazaReporte,
  obtenerCandidatosCierre,
  obtenerCandidatosDevolucion,
} from '../services/reportService';
import { listarReclamosDeReporte } from '../services/reclamoService';
import { ErrorApi, obtenerBaseUrl } from '../services/api';
import { restaurarSesion } from '../services/authService';
import FormularioReporteAdministrativo from './FormularioReporteAdministrativo';

interface CapaModalProps {
  readonly children: React.ReactNode;
  readonly onClick: React.MouseEventHandler<HTMLDivElement>;
}

const CapaModal: React.FC<CapaModalProps> = ({ children, onClick }) =>
  createPortal(
    <div
      className="fixed inset-0 z-40 flex items-center justify-center overflow-hidden bg-black/60 px-3 pb-3 pt-[5.25rem] backdrop-blur-xs transition-opacity duration-200 motion-reduce:transition-none sm:px-4 sm:pb-4 sm:pt-[5.5rem]"
      onClick={onClick}
    >
      {children}
    </div>,
    document.body,
  );

const ESTADOS_VALIDOS: EstadoReporte[] = [
  'Perdido',
  'Encontrado',
  'En servicios',
  'Devuelto',
  'Donado',
];

function getStatusColor(status: EstadoReporte): string {
  switch (status) {
    case 'Perdido':
      return 'bg-danger-soft text-danger border-danger/30';
    case 'Encontrado':
      return 'bg-warning-soft text-warning border-warning/30';
    case 'En servicios':
      return 'bg-brand-soft text-text-main border-brand/30';
    case 'Devuelto':
      return 'bg-success-soft text-success border-success/30';
    case 'Donado':
      return 'bg-info-soft text-info border-info/30';
    default:
      return 'bg-border-ui/40 text-text-muted border-border-ui';
  }
}

function getStatusIcon(status: EstadoReporte) {
  switch (status) {
    case 'Perdido':
      return <XCircle className="w-4 h-4 text-danger" />;
    case 'Encontrado':
      return <Compass className="w-4 h-4 text-warning" />;
    case 'En servicios':
      return <Shield className="w-4 h-4 text-brand" />;
    case 'Devuelto':
      return <CheckCircle className="w-4 h-4 text-success" />;
    case 'Donado':
      return <Package className="w-4 h-4 text-info" />;
    default:
      return <Clock className="w-4 h-4 text-text-muted" />;
  }
}

function esDesactivado(reporte: Reporte): boolean {
  return reporte.visibilidad === 'desactivado';
}

function etiquetaVisibilidad(reporte: Reporte): string {
  if (esDesactivado(reporte)) return 'Desactivado';
  return reporte.visibilidad === 'archivado' || !reporte.activo ? 'Archivado' : 'Activo';
}

function resolverUrlImagen(imagen: string | null): string | null {
  if (!imagen || typeof imagen !== 'string') return null;
  if (/^https?:\/\//i.test(imagen)) return imagen;
  const baseUrl = obtenerBaseUrl();
  const conPrefijo = imagen.startsWith('/uploads/')
    ? imagen
    : imagen.startsWith('uploads/')
      ? `/${imagen}`
      : `/uploads/${imagen.replace(/^\/+/, '')}`;
  return `${baseUrl}${conPrefijo}`;
}

function formatearAccionTraza(accion: string): string {
  switch (accion) {
    case 'creacion':
      return 'Creación del reporte';
    case 'alta_reporte':
    case 'crear_reporte':
      return 'Reporte administrativo';
    case 'recepcion':
    case 'recepcion_reporte':
      return 'Recepción en servicios';
    case 'devolucion':
    case 'devolucion_reporte':
      return 'Devolución a propietario';
    case 'donacion':
    case 'donacion_reporte':
      return 'Donación institucional';
    case 'cierre':
    case 'cierre_perdido':
    case 'cierre_reporte':
      return 'Reporte perdido cerrado';
    case 'archivo':
    case 'archivado':
    case 'archivo_reporte':
    case 'archivado_reporte':
      return 'Archivado administrativo';
    case 'reactivacion':
    case 'reactivacion_reporte':
      return 'Reactivación administrativa';
    case 'edicion':
    case 'edicion_reporte':
      return 'Edición de metadatos';
    default:
      return accion.replace(/_/g, ' ');
  }
}

interface PresentacionActorTraza {
  readonly principal: string;
  readonly detalles: readonly string[];
}

function formatearTipoActorTraza(tipo: string | null | undefined): string | null {
  const tipoRecibido = tipo?.trim();
  if (!tipoRecibido) return null;
  if (tipoRecibido === 'admin') return 'Administrador';
  if (tipoRecibido === 'usuario') return 'Usuario';
  if (tipoRecibido === 'sistema') return 'Sistema';
  return tipoRecibido;
}

function obtenerPresentacionActorTraza(
  item: EntradaTrazaHistorial,
): PresentacionActorTraza {
  const nombre = item.realizado_por_nombre?.trim() || null;
  const tipo = formatearTipoActorTraza(item.tipo_realizado_por);
  const tieneId = item.realizado_por !== null && item.realizado_por !== undefined;
  const id = tieneId ? `#${item.realizado_por}` : null;

  if (nombre) {
    return {
      principal: nombre,
      detalles: [
        ...(tipo ? [`Tipo: ${tipo}`] : []),
        ...(id ? [`ID: ${id}`] : []),
      ],
    };
  }

  if (tipo) {
    return {
      principal: tipo,
      detalles: id ? [`ID: ${id}`] : [],
    };
  }

  if (id) {
    return {
      principal: `ID de actor ${id}`,
      detalles: [],
    };
  }

  return {
    principal: 'Actor no identificado',
    detalles: [],
  };
}

function presentarValorTraza(valor: string): React.ReactNode {
  if (valor === '') {
    return (
      <code aria-label="Valor vacío" className="rounded bg-page px-1 font-mono">
        &quot;&quot;
      </code>
    );
  }
  return valor;
}

interface ModalDevolucionProps {
  readonly reporte: Reporte;
  readonly enviando: boolean;
  readonly onSubmit: (datos: DatosDevolucionReporte) => Promise<void>;
  readonly onCancelar: () => void;
}

const ModalDevolucion: React.FC<ModalDevolucionProps> = ({
  reporte,
  enviando,
  onSubmit,
  onCancelar,
}) => {
  const [nombreReceptor, setNombreReceptor] = useState('');
  const [referenciaComprobante, setReferenciaComprobante] = useState('');
  const [observacion, setObservacion] = useState('');
  const [usuarioId, setUsuarioId] = useState('');
  const [reclamos, setReclamos] = useState<readonly {
    id: number;
    estado: 'pendiente' | 'aprobado';
    reclamante: { id: number; nombre: string };
  }[]>([]);
  const [candidatos, setCandidatos] = useState<readonly {
    id: number;
    titulo: string;
    usuario_id: number | null;
  }[]>([]);
  const [reclamoId, setReclamoId] = useState('');
  const [contraparte, setContraparte] = useState('');
  const [busquedaContraparte, setBusquedaContraparte] = useState('');
  const [sinContraparte, setSinContraparte] = useState(false);
  const [motivoSinContraparte, setMotivoSinContraparte] = useState('');
  const [cargandoOpciones, setCargandoOpciones] = useState(true);
  const [errorLocal, setErrorLocal] = useState<string | null>(null);

  useEffect(() => {
    let vigente = true;
    void listarReclamosDeReporte(reporte.id).then((reclamosData) => {
      if (!vigente) return;
      setReclamos(reclamosData);
    }).catch(() => {
      if (vigente) setErrorLocal('No fue posible cargar reclamos y candidatos.');
    }).finally(() => {
      if (vigente) setCargandoOpciones(false);
    });
    return () => { vigente = false; };
  }, [reporte.id]);

  useEffect(() => {
    let vigente = true;
    void obtenerCandidatosDevolucion(reporte.id, {
      q: busquedaContraparte,
      reclamoId: reclamoId ? Number(reclamoId) : undefined,
    }).then((respuesta) => {
      if (vigente) setCandidatos(respuesta.candidatos);
    }).catch(() => {
      if (vigente) setErrorLocal('No fue posible cargar candidatos de devolución.');
    }).finally(() => {
      if (vigente) setCargandoOpciones(false);
    });
    return () => { vigente = false; };
  }, [busquedaContraparte, reclamoId, reporte.id]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (e.defaultPrevented) return;
        if (!enviando) onCancelar();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [enviando, onCancelar]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (enviando) return;
    setErrorLocal(null);

    const nom = nombreReceptor.trim();
    const ref = referenciaComprobante.trim();
    if (!nom) {
      setErrorLocal('El nombre del receptor es requerido.');
      return;
    }
    if (!ref) {
      setErrorLocal('La descripción del comprobante o verificación es requerida.');
      return;
    }
    const reclamoIdNum = reclamoId ? Number(reclamoId) : undefined;
    const perdidoIdNum = contraparte ? Number(contraparte) : undefined;
    if (!sinContraparte && !perdidoIdNum) {
      setErrorLocal('Seleccione un reporte perdido o Cerrar sin enlace.');
      return;
    }
    if (sinContraparte && !motivoSinContraparte.trim()) {
      setErrorLocal('El motivo de Cerrar sin enlace es obligatorio.');
      return;
    }

    let usuarioIdNum: number | undefined;
    if (usuarioId.trim()) {
      if (!/^[1-9]\d*$/.test(usuarioId.trim())) {
        setErrorLocal('El ID de usuario debe ser un número entero positivo.');
        return;
      }
      usuarioIdNum = Number(usuarioId.trim());
      if (!Number.isSafeInteger(usuarioIdNum) || usuarioIdNum > 2147483647) {
        setErrorLocal('El ID de usuario excede el rango admitido.');
        return;
      }
    }

    await onSubmit({
      nombre_receptor: nom,
      referencia_comprobante: ref,
      observacion: observacion.trim() || undefined,
      usuario_id: usuarioIdNum,
      reclamo_id: reclamoIdNum,
      ...(sinContraparte
        ? { sin_contraparte: true as const, motivo_sin_contraparte: motivoSinContraparte.trim() }
        : { reporte_perdido_id: perdidoIdNum }),
    });
  };

  return (
    <CapaModal
      onClick={() => {
        if (!enviando) onCancelar();
      }}
    >
      <div
        className="max-h-[calc(100dvh-6rem)] w-full max-w-lg overflow-y-auto rounded-panel border border-border-ui bg-paper p-5 shadow-2xl transition-[opacity,transform] duration-200 starting:translate-y-2 starting:opacity-0 motion-reduce:transition-none motion-reduce:starting:translate-y-0 sm:max-h-[calc(100dvh-6.5rem)] sm:p-6"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-devolucion-title"
      >
        <div className="flex items-center justify-between pb-3 border-b border-border-ui mb-4">
          <h2 id="modal-devolucion-title" className="text-lg font-bold text-text-main flex items-center gap-2">
            <CheckCircle className="w-5 h-5 text-success" />
            Devolución a Propietario — #{reporte.id}
          </h2>
          <button
            onClick={() => {
              if (!enviando) onCancelar();
            }}
            disabled={enviando}
            aria-label="Cerrar modal"
            className="flex size-11 items-center justify-center rounded-full text-text-muted transition-colors duration-200 hover:bg-page hover:text-text-main active:bg-border-ui disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none"
          >
            <XCircle className="w-5 h-5" />
          </button>
        </div>

        {errorLocal && (
          <div className="mb-4 p-3 bg-danger-soft border border-danger/30 text-danger rounded-btn text-sm flex items-start gap-2">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
            <span>{errorLocal}</span>
          </div>
        )}

        <div className="p-3 bg-success-soft border border-success/30 rounded-btn text-xs text-text-main mb-4">
          <p className="font-bold text-success">Verificación de la devolución</p>
          <p className="mt-0.5 text-text-muted">
            Registre los datos de entrega física. La información del receptor queda almacenada de forma minimizada y auditada en el expediente.
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label htmlFor="devolucion-reclamo" className="mb-1.5 block text-sm font-bold text-text-main">
              Reclamo del reporte (opcional)
            </label>
            <select
              id="devolucion-reclamo"
              value={reclamoId}
              onChange={(e) => setReclamoId(e.target.value)}
              disabled={enviando || cargandoOpciones}
              className="min-h-11 w-full rounded-xl border border-border-ui bg-paper px-3 py-2 text-sm text-text-main"
            >
              <option value="">Continuar sin reclamo previo</option>
              {reclamos.map((reclamo) => (
                <option key={reclamo.id} value={reclamo.id}>
                  #{reclamo.id} — {reclamo.reclamante.nombre} ({reclamo.estado})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="devolucion-busqueda" className="mb-1.5 block text-sm font-bold text-text-main">
              Buscar contraparte por título o ID
            </label>
            <input
              id="devolucion-busqueda"
              value={busquedaContraparte}
              onChange={(e) => setBusquedaContraparte(e.target.value)}
              placeholder="Título o ID"
              disabled={enviando}
              className="mb-2 min-h-11 w-full rounded-xl border border-border-ui bg-paper px-3 py-2 text-sm text-text-main"
            />
            <label htmlFor="devolucion-contraparte" className="mb-1.5 block text-sm font-bold text-text-main">
              Reporte perdido contraparte
            </label>
            <select
              id="devolucion-contraparte"
              value={sinContraparte ? '' : contraparte}
              onChange={(e) => { setContraparte(e.target.value); setSinContraparte(false); }}
              disabled={enviando || cargandoOpciones || sinContraparte}
              className="min-h-11 w-full rounded-xl border border-border-ui bg-paper px-3 py-2 text-sm text-text-main"
            >
              <option value="">Seleccione título o ID</option>
              {candidatos.map((candidato) => (
                <option key={candidato.id} value={candidato.id}>
                  #{candidato.id} — {candidato.titulo}
                </option>
              ))}
            </select>
            <label className="mt-2 flex items-center gap-2 text-sm text-text-main">
              <input
                type="checkbox"
                checked={sinContraparte}
                onChange={(e) => { setSinContraparte(e.target.checked); setContraparte(''); }}
                disabled={enviando}
              />
              Cerrar sin enlace
            </label>
          </div>

          {sinContraparte && (
            <div>
              <label htmlFor="devolucion-motivo" className="mb-1.5 block text-sm font-bold text-text-main">
                Motivo de cierre sin enlace <span className="text-danger">*</span>
              </label>
              <textarea
                id="devolucion-motivo"
                value={motivoSinContraparte}
                onChange={(e) => setMotivoSinContraparte(e.target.value)}
                maxLength={1000}
                rows={2}
                disabled={enviando}
                className="min-h-11 w-full rounded-xl border border-border-ui bg-paper px-3 py-2 text-sm text-text-main"
              />
            </div>
          )}

          <div>
            <label htmlFor="devolucion-receptor" className="mb-1.5 block text-sm font-bold text-text-main">
              Nombre del receptor <span className="text-danger">*</span>
            </label>
            <input
              id="devolucion-receptor"
              type="text"
              required
              maxLength={255}
              value={nombreReceptor}
              onChange={(e) => setNombreReceptor(e.target.value)}
              placeholder="Ej. Persona receptora ficticia"
              className="min-h-11 w-full rounded-xl border border-border-ui bg-paper px-3 py-2 text-sm text-text-main outline-none transition-[border-color,box-shadow,background-color] duration-200 placeholder:text-text-muted hover:border-success/60 focus:border-success focus:ring-2 focus:ring-success/20 disabled:bg-page disabled:opacity-60 motion-reduce:transition-none"
              disabled={enviando}
            />
          </div>

          <div>
            <label htmlFor="devolucion-comprobante" className="mb-1.5 block text-sm font-bold text-text-main">
              Descripción del comprobante o verificación{' '}
              <span className="text-danger">*</span>
            </label>
            <input
              id="devolucion-comprobante"
              type="text"
              required
              maxLength={255}
              value={referenciaComprobante}
              onChange={(e) => setReferenciaComprobante(e.target.value)}
              placeholder="Ej. Descripción coincidente del contenido del objeto"
              className="min-h-11 w-full rounded-xl border border-border-ui bg-paper px-3 py-2 text-sm text-text-main outline-none transition-[border-color,box-shadow,background-color] duration-200 placeholder:text-text-muted hover:border-success/60 focus:border-success focus:ring-2 focus:ring-success/20 disabled:bg-page disabled:opacity-60 motion-reduce:transition-none"
              disabled={enviando}
            />
            <p className="text-[11px] text-text-muted mt-1">
              Describa solo el tipo de comprobante presentado o la verificación presencial. No escriba números de documento, acta, folio o identificadores ni adjunte fotografías de carnet.
            </p>
          </div>

          <div>
            <label htmlFor="devolucion-usuario" className="mb-1.5 block text-sm font-bold text-text-main">
              ID de usuario estudiante (opcional)
            </label>
            <input
              id="devolucion-usuario"
              type="text"
              value={usuarioId}
              onChange={(e) => setUsuarioId(e.target.value)}
              placeholder="Ej. 145"
              className="min-h-11 w-full rounded-xl border border-border-ui bg-paper px-3 py-2 text-sm text-text-main outline-none transition-[border-color,box-shadow,background-color] duration-200 placeholder:text-text-muted hover:border-success/60 focus:border-success focus:ring-2 focus:ring-success/20 disabled:bg-page disabled:opacity-60 motion-reduce:transition-none"
              disabled={enviando}
            />
            <p className="text-[11px] text-text-muted mt-1">
              Solo si el receptor es un estudiante registrado en FindU.
            </p>
          </div>

          <div>
            <label htmlFor="devolucion-observacion" className="mb-1.5 block text-sm font-bold text-text-main">
              Observaciones / detalles de la entrega (opcional)
            </label>
            <textarea
              id="devolucion-observacion"
              rows={2}
              maxLength={1000}
              value={observacion}
              onChange={(e) => setObservacion(e.target.value)}
              placeholder="Ej. Detalle ficticio de la verificación o entrega"
              className="min-h-11 w-full rounded-xl border border-border-ui bg-paper px-3 py-2 text-sm text-text-main outline-none transition-[border-color,box-shadow,background-color] duration-200 placeholder:text-text-muted hover:border-success/60 focus:border-success focus:ring-2 focus:ring-success/20 disabled:bg-page disabled:opacity-60 motion-reduce:transition-none"
              disabled={enviando}
            />
          </div>

          <div className="flex flex-col-reverse gap-2 border-t border-border-ui pt-4 sm:flex-row sm:items-center sm:justify-end">
            <button
              type="button"
              onClick={onCancelar}
              className="inline-flex min-h-11 items-center justify-center rounded-full border border-border-ui bg-paper px-5 py-2.5 text-sm font-bold text-text-main transition-[background-color,border-color] duration-200 hover:border-success hover:bg-success-soft active:bg-emerald-100 disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none"
              disabled={enviando}
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-success px-5 py-2.5 text-sm font-bold text-white shadow-xs transition-[background-color,box-shadow] duration-200 hover:bg-green-800 active:bg-green-900 disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none"
              disabled={enviando}
            >
              {enviando && <Loader2 className="w-4 h-4 animate-spin" />}
              {enviando ? 'Registrando entrega...' : 'Confirmar Devolución'}
            </button>
          </div>
        </form>
      </div>
    </CapaModal>
  );
};

interface ModalConfirmacionRecepcionProps {
  readonly reporte: Reporte;
  readonly enviando: boolean;
  readonly onConfirmar: () => Promise<void>;
  readonly onCancelar: () => void;
}

const ModalConfirmacionRecepcion: React.FC<ModalConfirmacionRecepcionProps> = ({
  reporte,
  enviando,
  onConfirmar,
  onCancelar,
}) => {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (e.defaultPrevented) return;
        if (!enviando) onCancelar();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [enviando, onCancelar]);

  return (
    <CapaModal
      onClick={() => {
        if (!enviando) onCancelar();
      }}
    >
      <div
        className="max-h-[calc(100dvh-6rem)] w-full max-w-lg overflow-y-auto rounded-panel border border-border-ui bg-paper p-5 shadow-2xl transition-[opacity,transform] duration-200 starting:translate-y-2 starting:opacity-0 motion-reduce:transition-none motion-reduce:starting:translate-y-0 sm:max-h-[calc(100dvh-6.5rem)] sm:p-6"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-recepcion-title"
      >
        <div className="flex items-center justify-between pb-3 border-b border-border-ui mb-4">
          <h2 id="modal-recepcion-title" className="text-lg font-bold text-text-main flex items-center gap-2">
            <Shield className="w-5 h-5 text-brand" />
            Confirmar Recepción en Servicios — #{reporte.id}
          </h2>
          <button
            onClick={onCancelar}
            disabled={enviando}
            aria-label="Cerrar modal"
            className="flex size-11 items-center justify-center rounded-full text-text-muted transition-colors duration-200 hover:bg-page hover:text-text-main active:bg-border-ui disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none"
          >
            <XCircle className="w-5 h-5" />
          </button>
        </div>

        <div className="p-3 bg-brand-soft border border-brand/20 rounded-btn text-xs text-text-main mb-4">
          <p className="font-bold text-text-main">Confirmación previa de recepción institucional (A14)</p>
          <p className="mt-0.5 text-text-muted">
            Verifique los datos del hallazgo antes de ingresarlo a custodia institucional («En servicios»).
          </p>
        </div>

        <div className="space-y-3 bg-page p-4 rounded-card border border-border-ui text-xs">
          <div className="flex gap-4">
            {resolverUrlImagen(reporte.imagen) ? (
              <div className="w-24 h-24 rounded-btn overflow-hidden bg-paper shrink-0 border border-border-ui">
                <img
                  src={resolverUrlImagen(reporte.imagen) ?? ''}
                  alt={reporte.titulo}
                  className="w-full h-full object-cover"
                />
              </div>
            ) : (
              <div className="w-24 h-24 rounded-btn bg-border-ui/40 shrink-0 flex items-center justify-center text-text-muted border border-border-ui">
                <Package className="w-8 h-8" />
              </div>
            )}
            <div className="space-y-1.5 flex-1 min-w-0">
              <p className="text-sm font-bold text-text-main truncate">{reporte.titulo}</p>
              <p className="text-text-muted">
                <span className="font-semibold text-text-main">ID:</span> #{reporte.id}
              </p>
              <p className="text-text-muted">
                <span className="font-semibold text-text-main">Tipo / Estado:</span>{' '}
                <span className="capitalize">{reporte.tipo_reporte}</span> —{' '}
                <span className="font-bold text-text-main">{reporte.estado}</span>
              </p>
              <p className="text-text-muted">
                <span className="font-semibold text-text-main">Fecha:</span> {reporte.fecha}
              </p>
              <p className="text-text-muted truncate">
                <span className="font-semibold text-text-main">Ubicación:</span>{' '}
                {reporte.ubicacion_nombre || reporte.ubicacion_otro || 'No especificada'} ({reporte.campus})
              </p>
            </div>
          </div>
        </div>

        <div className="mt-5 flex flex-col-reverse gap-2 border-t border-border-ui pt-4 sm:flex-row sm:items-center sm:justify-end">
          <button
            type="button"
            onClick={onCancelar}
            disabled={enviando}
            className="inline-flex min-h-11 items-center justify-center rounded-full border border-border-ui bg-paper px-5 py-2.5 text-sm font-bold text-text-main transition-[background-color,border-color] duration-200 hover:border-brand hover:bg-brand-soft active:bg-orange-100 disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => void onConfirmar()}
            disabled={enviando}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-brand px-5 py-2.5 text-sm font-bold text-ink shadow-xs transition-[background-color,box-shadow] duration-200 hover:bg-brand-hover active:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none"
          >
            {enviando && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Confirmar Recepción
          </button>
        </div>
      </div>
    </CapaModal>
  );
};

type AccionArchivo = 'archivar' | 'reactivar';

interface ResultadoOperacionArchivo {
  readonly completada: boolean;
  readonly error?: string;
}

interface ConfirmacionArchivo {
  readonly reporte: Reporte;
  readonly accion: AccionArchivo;
  readonly disparador: HTMLButtonElement;
  readonly claveFoco: string;
}

interface ModalConfirmacionArchivoProps {
  readonly reporte: Reporte;
  readonly accion: AccionArchivo;
  readonly enviando: boolean;
  readonly onConfirmar: () => Promise<ResultadoOperacionArchivo>;
  readonly onCancelar: () => void;
}

const ModalConfirmacionArchivo: React.FC<ModalConfirmacionArchivoProps> = ({
  reporte,
  accion,
  enviando,
  onConfirmar,
  onCancelar,
}) => {
  const [confirmando, setConfirmando] = useState(false);
  const [errorLocal, setErrorLocal] = useState<string | null>(null);
  const confirmandoRef = useRef(false);
  const dialogoRef = useRef<HTMLDivElement>(null);
  const cancelarRef = useRef<HTMLButtonElement>(null);
  const bloqueado = enviando || confirmando;
  const esArchivo = accion === 'archivar';
  const verbo = esArchivo ? 'archivar' : 'reactivar';

  const cancelarSiDisponible = useCallback(() => {
    if (!confirmandoRef.current && !enviando) onCancelar();
  }, [enviando, onCancelar]);

  useEffect(() => {
    cancelarRef.current?.focus();

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        if (event.defaultPrevented) return;
        event.preventDefault();
        cancelarSiDisponible();
        return;
      }

      if (event.key !== 'Tab') return;
      const elementos = dialogoRef.current?.querySelectorAll<HTMLElement>(
        'button:not(:disabled), [href], input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex="-1"])',
      );
      if (!elementos || elementos.length === 0) return;
      const primero = elementos[0];
      const ultimo = elementos[elementos.length - 1];
      if (event.shiftKey && document.activeElement === primero) {
        event.preventDefault();
        ultimo.focus();
      } else if (!event.shiftKey && document.activeElement === ultimo) {
        event.preventDefault();
        primero.focus();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [cancelarSiDisponible]);

  const handleConfirmar = async () => {
    if (confirmandoRef.current || enviando) return;
    confirmandoRef.current = true;
    setConfirmando(true);
    setErrorLocal(null);

    try {
      const resultado = await onConfirmar();
      if (resultado.completada) {
        onCancelar();
        return;
      }
      setErrorLocal(
        resultado.error ?? `No fue posible ${verbo} el reporte. Inténtalo nuevamente.`,
      );
    } finally {
      confirmandoRef.current = false;
      setConfirmando(false);
    }
  };

  return (
    <CapaModal onClick={cancelarSiDisponible}>
      <div
        ref={dialogoRef}
        className="max-h-[calc(100dvh-6rem)] w-full max-w-lg overflow-y-auto rounded-panel border border-border-ui bg-paper p-5 shadow-2xl transition-[opacity,transform] duration-200 starting:translate-y-2 starting:opacity-0 motion-reduce:transition-none motion-reduce:starting:translate-y-0 sm:max-h-[calc(100dvh-6.5rem)] sm:p-6"
        onClick={(event) => event.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-archivo-title"
        aria-describedby="modal-archivo-description"
      >
        <div className="mb-4 flex items-center justify-between border-b border-border-ui pb-3">
          <h2 id="modal-archivo-title" className="flex items-center gap-2 text-lg font-bold text-text-main">
            {esArchivo ? (
              <Archive className="h-5 w-5 text-text-muted" />
            ) : (
              <RotateCcw className="h-5 w-5 text-success" />
            )}
            {esArchivo ? 'Confirmar archivo' : 'Confirmar reactivación'}
          </h2>
          <button
            type="button"
            onClick={cancelarSiDisponible}
            disabled={bloqueado}
            aria-label="Cerrar confirmación"
            className="flex size-11 items-center justify-center rounded-full text-text-muted transition-colors duration-200 hover:bg-page hover:text-text-main active:bg-border-ui disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none"
          >
            <XCircle className="h-5 w-5" />
          </button>
        </div>

        {errorLocal && (
          <div
            role="alert"
            className="mb-4 flex items-start gap-2 rounded-btn border border-danger/30 bg-danger-soft p-3 text-sm text-danger"
          >
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
            <span>{errorLocal}</span>
          </div>
        )}

        <p id="modal-archivo-description" className="text-sm leading-6 text-text-main">
          ¿Deseas {verbo} el reporte <strong>#{reporte.id}: {reporte.titulo}</strong>?
          {esArchivo
            ? ' El reporte seguirá disponible en los registros archivados.'
            : ' El reporte volverá a estar disponible para las operaciones permitidas por su estado.'}
        </p>

        <div className="mt-5 flex flex-col-reverse gap-2 border-t border-border-ui pt-4 sm:flex-row sm:items-center sm:justify-end">
          <button
            ref={cancelarRef}
            type="button"
            onClick={cancelarSiDisponible}
            disabled={bloqueado}
            className="inline-flex min-h-11 items-center justify-center rounded-full border border-border-ui bg-paper px-5 py-2.5 text-sm font-bold text-text-main transition-[background-color,border-color] duration-200 hover:border-brand hover:bg-brand-soft active:bg-orange-100 disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => void handleConfirmar()}
            disabled={bloqueado}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-brand px-5 py-2.5 text-sm font-bold text-ink shadow-xs transition-[background-color,box-shadow] duration-200 hover:bg-brand-hover active:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none"
          >
            {bloqueado && <Loader2 className="h-4 w-4 animate-spin" />}
            {esArchivo ? 'Archivar reporte' : 'Desarchivar reporte'}
          </button>
        </div>
      </div>
    </CapaModal>
  );
};

interface ModalSelectorCierreProps {
  readonly reportePerdido: Reporte;
  readonly enviando: boolean;
  readonly onConfirmarCierre: (reporteEncontradoId: number) => Promise<void>;
  readonly onCancelar: () => void;
}

const requiereRefrescoDeCandidatos = (error: ErrorApi): boolean =>
  error.esConflicto && [
    'El reporte ya se encuentra vinculado a otra contraparte',
    'La contraparte seleccionada ya fue utilizada para cerrar otro reporte',
  ].includes(error.message);

const ModalSelectorCierre: React.FC<ModalSelectorCierreProps> = ({
  reportePerdido,
  enviando,
  onConfirmarCierre,
  onCancelar,
}) => {
  const [busqueda, setBusqueda] = useState('');
  const [candidatos, setCandidatos] = useState<readonly CandidatoCierreReporte[]>([]);
  const [cargando, setCargando] = useState(false);
  const [errorLocal, setErrorLocal] = useState<string | null>(null);
  const [candidatoSeleccionado, setCandidatoSeleccionado] = useState<CandidatoCierreReporte | null>(null);
  const confirmandoRef = useRef(false);

  const cargarCandidatos = useCallback(async (
    terminoBusqueda: string,
    errorPrincipal?: string,
  ): Promise<readonly CandidatoCierreReporte[] | null> => {
    setCargando(true);
    setErrorLocal(errorPrincipal ?? null);
    try {
      const data = await obtenerCandidatosCierre(reportePerdido.id, terminoBusqueda);
      setCandidatos(data);
      return data;
    } catch (err) {
      const mensajeRefresco = err instanceof ErrorApi
        ? err.message
        : 'Error al consultar candidatos de entrega.';
      setErrorLocal(
        errorPrincipal
          ? `${errorPrincipal} Además, no fue posible actualizar los candidatos: ${mensajeRefresco}`
          : mensajeRefresco,
      );
      return null;
    } finally {
      setCargando(false);
    }
  }, [reportePerdido.id]);

  useEffect(() => {
    const timer = setTimeout(() => {
      void cargarCandidatos(busqueda);
    }, 250);
    return () => clearTimeout(timer);
  }, [busqueda, cargarCandidatos]);

  const cancelarSiDisponible = useCallback(() => {
    if (!enviando && !confirmandoRef.current) onCancelar();
  }, [enviando, onCancelar]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (e.defaultPrevented) return;
        cancelarSiDisponible();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [cancelarSiDisponible]);

  const handleConfirmar = async () => {
    if (!candidatoSeleccionado || enviando || confirmandoRef.current) return;
    confirmandoRef.current = true;
    setErrorLocal(null);
    try {
      await onConfirmarCierre(candidatoSeleccionado.id);
    } catch (err) {
      if (err instanceof ErrorApi) {
        const mensajePrincipal = err.message;
        setErrorLocal(mensajePrincipal);

        if (requiereRefrescoDeCandidatos(err)) {
          const candidatosActualizados = await cargarCandidatos(busqueda, mensajePrincipal);
          if (candidatosActualizados) {
            const candidatoActualizado = candidatosActualizados.find(
              (candidato) => candidato.id === candidatoSeleccionado.id,
            );
            setCandidatoSeleccionado(
              candidatoActualizado && !candidatoActualizado.usado
                ? candidatoActualizado
                : null,
            );
          }
        }
      } else if (err instanceof Error) {
        setErrorLocal(err.message);
      } else {
        setErrorLocal('No fue posible cerrar el reporte.');
      }
    } finally {
      confirmandoRef.current = false;
    }
  };

  return (
    <CapaModal onClick={cancelarSiDisponible}>
      <div
        className="flex max-h-[calc(100dvh-6rem)] w-full max-w-3xl flex-col overflow-y-auto rounded-panel border border-border-ui bg-paper p-5 shadow-2xl transition-[opacity,transform] duration-200 starting:translate-y-2 starting:opacity-0 motion-reduce:transition-none motion-reduce:starting:translate-y-0 sm:max-h-[calc(100dvh-6.5rem)] sm:p-6"
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-labelledby="modal-cierre-title"
      >
        <div className="flex items-center justify-between pb-3 border-b border-border-ui mb-4 shrink-0">
          <h2 id="modal-cierre-title" className="text-lg font-bold text-text-main flex items-center gap-2">
            <ArrowRightCircle className="w-5 h-5 text-info" />
            Cerrar reporte de objeto perdido — #{reportePerdido.id}
          </h2>
          <button
            onClick={cancelarSiDisponible}
            disabled={enviando}
            aria-label="Cerrar modal"
            className="flex size-11 items-center justify-center rounded-full text-text-muted transition-colors duration-200 hover:bg-page hover:text-text-main active:bg-border-ui disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none"
          >
            <XCircle className="w-5 h-5" />
          </button>
        </div>

        {errorLocal && (
          <div className="mb-4 p-3 bg-danger-soft border border-danger/30 text-danger rounded-btn text-sm flex items-start gap-2 shrink-0">
            <AlertCircle className="w-5 h-5 shrink-0 mt-0.5" />
            <span>{errorLocal}</span>
          </div>
        )}

        <div className="p-3 bg-info-soft border border-info/30 rounded-btn text-xs text-text-main mb-4 shrink-0">
          <p className="font-bold text-info">Objeto encontrado correspondiente</p>
          <p className="mt-0.5 text-text-muted">
            Selecciona el reporte del objeto encontrado que corresponde a este objeto perdido. Solo aparecen objetos que ya fueron entregados a su propietario.
          </p>
        </div>

        {/* Buscador de candidatos */}
        <div className="relative mb-3 shrink-0">
          <label htmlFor="busqueda-candidatos-cierre" className="sr-only">
            Buscar candidato por título o ID exacto
          </label>
          <Search className="w-4 h-4 text-text-muted absolute left-3 top-3" />
          <input
            id="busqueda-candidatos-cierre"
            type="text"
            placeholder="Buscar candidato por título o ID exacto..."
            value={busqueda}
            onChange={(e) => setBusqueda(e.target.value)}
            className="min-h-11 w-full rounded-xl border border-border-ui bg-paper py-2 pl-9 pr-3 text-sm text-text-main outline-none transition-[border-color,box-shadow,background-color] duration-200 placeholder:text-text-muted hover:border-brand/60 focus:border-brand focus:ring-2 focus:ring-brand/25 motion-reduce:transition-none"
          />
        </div>

        {/* Lista de candidatos */}
        <div className="flex-1 overflow-y-auto min-h-48 max-h-60 border border-border-ui rounded-card p-2 space-y-2 mb-4 bg-page">
          {cargando ? (
            <div className="py-8 text-center text-xs text-text-muted">
              <Loader2 className="w-5 h-5 animate-spin mx-auto mb-1 text-brand" />
              Buscando objetos entregados…
            </div>
          ) : candidatos.length === 0 ? (
            <div className="py-8 text-center text-xs text-text-muted">
              <Package className="w-8 h-8 text-text-muted/50 mx-auto mb-1" />
              No se encontraron objetos entregados para este cierre
            </div>
          ) : (
            candidatos.map((cand) => {
              const esSeleccionado = candidatoSeleccionado?.id === cand.id;
              const noSeleccionable = cand.usado;
              return (
                <button
                  type="button"
                  key={cand.id}
                  onClick={() => {
                    if (!noSeleccionable) {
                      setCandidatoSeleccionado(cand);
                    }
                  }}
                  disabled={noSeleccionable || enviando}
                  aria-pressed={esSeleccionado}
                  className={`flex w-full items-center justify-between gap-3 rounded-xl border p-3 text-left text-xs transition-[border-color,box-shadow,background-color] duration-200 motion-reduce:transition-none ${noSeleccionable
                    ? 'bg-border-ui/20 border-border-ui opacity-60 cursor-not-allowed'
                    : esSeleccionado
                      ? 'bg-brand-soft border-brand ring-2 ring-brand/30 cursor-pointer'
                      : 'bg-paper border-border-ui hover:border-brand/40 cursor-pointer'
                    }`}
                >
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="font-bold text-text-main truncate">
                        #{cand.id} — {cand.titulo}
                      </span>
                      <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-success-soft text-success border border-success/30">
                        {cand.estado}
                      </span>
                      {cand.archivado && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-border-ui/40 text-text-muted">
                          Archivado
                        </span>
                      )}
                      {cand.usado && (
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-bold bg-danger-soft text-danger border border-danger/30">
                          Ya utilizado en otro cierre
                        </span>
                      )}
                    </div>
                    <div className="text-[11px] text-text-muted flex items-center gap-4 flex-wrap">
                      <span><strong>Fecha:</strong> {cand.fecha}</span>
                      <span><strong>Campus:</strong> {cand.campus}</span>
                      {cand.ubicacion && <span><strong>Ubicación:</strong> {cand.ubicacion}</span>}
                    </div>
                  </div>

                  <div className="shrink-0">
                    {noSeleccionable ? (
                      <span className="text-[10px] text-text-muted italic">No disponible</span>
                    ) : esSeleccionado ? (
                      <div className="w-5 h-5 rounded-full bg-brand text-ink font-bold flex items-center justify-center">
                        <Check className="w-3.5 h-3.5" />
                      </div>
                    ) : (
                      <div className="w-5 h-5 rounded-full border-2 border-border-ui" />
                    )}
                  </div>
                </button>
              );
            })
          )}
        </div>

        {/* Tarjeta de Comparación (V4-T16) */}
        {candidatoSeleccionado && (
          <div className="shrink-0 p-3 bg-paper rounded-card border-2 border-brand/30 shadow-xs mb-4 space-y-2">
            <p className="text-xs font-bold text-text-main">
              Confirma que se trata del mismo objeto
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="p-2.5 bg-warning-soft rounded-btn border border-warning/30 space-y-1">
                <p className="font-bold text-warning">Reporte Perdido Actual</p>
                <p className="text-text-main font-medium">#{reportePerdido.id} — {reportePerdido.titulo}</p>
                <p className="text-text-muted text-[11px]">Estado: <span className="text-warning font-bold">{reportePerdido.estado}</span></p>
                <p className="text-text-muted text-[11px]">Fecha: {reportePerdido.fecha}</p>
                <p className="text-text-muted text-[11px]">Ubicación: {reportePerdido.ubicacion_nombre || reportePerdido.ubicacion_otro || 'N/A'} ({reportePerdido.campus})</p>
              </div>

              <div className="p-2.5 bg-success-soft rounded-btn border border-success/30 space-y-1">
                <p className="font-bold text-success">Objeto encontrado correspondiente</p>
                <p className="text-text-main font-medium">#{candidatoSeleccionado.id} — {candidatoSeleccionado.titulo}</p>
                <p className="text-text-muted text-[11px]">Estado: <span className="text-success font-bold">{candidatoSeleccionado.estado}</span></p>
                <p className="text-text-muted text-[11px]">Fecha: {candidatoSeleccionado.fecha}</p>
                <p className="text-text-muted text-[11px]">Ubicación: {candidatoSeleccionado.ubicacion || 'N/A'} ({candidatoSeleccionado.campus})</p>
              </div>
            </div>
            <p className="text-[11px] text-text-muted italic text-center">
              Al confirmar, el reporte perdido quedará enlazado 1:1 a la entrega del hallazgo #{candidatoSeleccionado.id} y pasará a estado «Devuelto».
            </p>
          </div>
        )}

        <div className="flex shrink-0 flex-col-reverse gap-2 border-t border-border-ui pt-3 sm:flex-row sm:items-center sm:justify-end">
          <button
            type="button"
            onClick={cancelarSiDisponible}
            disabled={enviando}
            className="inline-flex min-h-11 items-center justify-center rounded-full border border-border-ui bg-paper px-5 py-2.5 text-sm font-bold text-text-main transition-[background-color,border-color] duration-200 hover:border-brand hover:bg-brand-soft active:bg-orange-100 disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none"
          >
            Cancelar
          </button>
          <button
            type="button"
            onClick={() => void handleConfirmar()}
            disabled={enviando || !candidatoSeleccionado}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-brand px-5 py-2.5 text-sm font-bold text-ink shadow-xs transition-[background-color,box-shadow] duration-200 hover:bg-brand-hover active:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none"
          >
            {enviando && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
            Confirmar cierre
          </button>
        </div>
      </div>
    </CapaModal>
  );
};

const ObjectsView: React.FC = () => {
  const navigate = useNavigate();
  const [reportes, setReportes] = useState<Reporte[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [searchTerm, setSearchTerm] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [filtroActivo, setFiltroActivo] = useState<string>('all');

  const [reporteSeleccionado, setReporteSeleccionado] = useState<Reporte | null>(null);
  const reporteSeleccionadoRef = useRef<Reporte | null>(null);
  const versionSeleccionDetalleRef = useRef(0);
  const versionListadoRef = useRef(0);
  const [cargandoDetalle, setCargandoDetalle] = useState(false);
  const [errorDetalle, setErrorDetalle] = useState<string | null>(null);

  const [traza, setTraza] = useState<RespuestaTrazaReporte | null>(null);
  const [cargandoTraza, setCargandoTraza] = useState(false);
  const [errorTraza, setErrorTraza] = useState<string | null>(null);

  const [mostrarModalAlta, setMostrarModalAlta] = useState(false);
  const [reporteParaEditar, setReporteParaEditar] = useState<Reporte | null>(null);
  const [reporteParaDevolver, setReporteParaDevolver] = useState<Reporte | null>(null);
  const [reporteParaRecepcionar, setReporteParaRecepcionar] = useState<Reporte | null>(null);
  const [reporteParaCerrar, setReporteParaCerrar] = useState<Reporte | null>(null);
  const [confirmacionArchivo, setConfirmacionArchivo] = useState<ConfirmacionArchivo | null>(null);
  const focoArchivoPendienteRef = useRef<Pick<
    ConfirmacionArchivo,
    'disparador' | 'claveFoco'
  > | null>(null);
  const [operandoId, setOperandoId] = useState<number | null>(null);
  const [formularioEnviando, setFormularioEnviando] = useState(false);

  const [mensajeFeedback, setMensajeFeedback] = useState<{
    tipo: 'exito' | 'advertencia' | 'error';
    texto: string;
  } | null>(null);

  const sesion = useMemo(() => restaurarSesion(Date.now()), []);
  const rol = sesion?.administrador?.rol;
  const puedeMutar = rol === 'admin' || rol === 'personal_servicios';
  const esAdmin = rol === 'admin';

  const abrirPaginaDetalle = (id: number) => {
    const parametros = new URLSearchParams();
    if (searchTerm.trim()) parametros.set('q', searchTerm.trim());
    if (statusFilter !== 'all') parametros.set('estado', statusFilter);
    if (filtroActivo !== 'all') parametros.set('activo', filtroActivo);
    const query = parametros.toString();
    navigate(`/reportes/${id}${query ? `?${query}` : ''}`, {
      state: { returnTo: `/reportes${query ? `?${query}` : ''}` },
    });
  };

  const abrirConfirmacionArchivo = (
    reporte: Reporte,
    accion: AccionArchivo,
    disparador: HTMLButtonElement,
    claveFoco: string,
  ) => {
    if (!puedeMutar || operandoId !== null) return;
    setConfirmacionArchivo({ reporte, accion, disparador, claveFoco });
  };

  const cerrarConfirmacionArchivo = useCallback(() => {
    if (!confirmacionArchivo) return;
    const { disparador, claveFoco } = confirmacionArchivo;
    focoArchivoPendienteRef.current = { disparador, claveFoco };
    setConfirmacionArchivo(null);
  }, [confirmacionArchivo]);

  useLayoutEffect(() => {
    if (
      confirmacionArchivo ||
      operandoId !== null ||
      !focoArchivoPendienteRef.current
    ) {
      return;
    }

    const { disparador, claveFoco } = focoArchivoPendienteRef.current;
    const reemplazos = Array.from(
      document.querySelectorAll<HTMLButtonElement>(
        `[data-archivo-trigger="${claveFoco}"]`,
      ),
    );
    const destino =
      disparador.isConnected && !disparador.disabled
        ? disparador
        : reemplazos.find(
            (elemento) => elemento.offsetParent !== null && !elemento.disabled,
          );

    destino?.focus({ preventScroll: true });
    if (document.activeElement === destino) {
      focoArchivoPendienteRef.current = null;
    }
  }, [confirmacionArchivo, operandoId, reportes]);

  const cargarReportes = useCallback(async (
    mostrarErrorPrincipal = true,
  ): Promise<string | null> => {
    const versionSolicitud = ++versionListadoRef.current;
    setCargando(true);
    if (mostrarErrorPrincipal) setError(null);

    try {
      const data = await listarReportes();
      if (versionSolicitud === versionListadoRef.current) {
        setReportes(data);
      }
      return null;
    } catch (err) {
      let mensaje: string;
      if (err instanceof ErrorApi) {
        if (err.esNoAutorizado) {
          mensaje = 'No tienes permisos para visualizar el listado de reportes.';
        } else if (err.esNoAutenticado) {
          mensaje = 'Tu sesión ha expirado o no es válida.';
        } else {
          mensaje = err.message || 'Error al obtener los reportes.';
        }
      } else if (err instanceof Error) {
        mensaje = err.message;
      } else {
        mensaje = 'Ocurrió un error inesperado al consultar los reportes.';
      }
      if (mostrarErrorPrincipal && versionSolicitud === versionListadoRef.current) {
        setError(mensaje);
      }
      return mensaje;
    } finally {
      if (versionSolicitud === versionListadoRef.current) {
        setCargando(false);
      }
    }
  }, []);

  useEffect(() => {
    void cargarReportes();
  }, [cargarReportes]);

  const cargarTraza = useCallback(async (
    id: number,
    versionSeleccion = versionSeleccionDetalleRef.current,
  ): Promise<string | null> => {
    setCargandoTraza(true);
    setErrorTraza(null);

    try {
      const datosTraza = await obtenerTrazaReporte(id);
      if (
        versionSeleccion === versionSeleccionDetalleRef.current &&
        reporteSeleccionadoRef.current?.id === id
      ) {
        setTraza(datosTraza);
      }
      return null;
    } catch (err) {
      let mensaje: string;
      if (err instanceof ErrorApi) {
        mensaje = err.message || 'Error al obtener el historial de traza.';
      } else if (err instanceof Error) {
        mensaje = err.message;
      } else {
        mensaje = 'No fue posible cargar el historial de auditoría.';
      }
      if (
        versionSeleccion === versionSeleccionDetalleRef.current &&
        reporteSeleccionadoRef.current?.id === id
      ) {
        setErrorTraza(mensaje);
      }
      return mensaje;
    } finally {
      if (versionSeleccion === versionSeleccionDetalleRef.current) {
        setCargandoTraza(false);
      }
    }
  }, []);

  const cerrarDetalle = useCallback(() => {
    versionSeleccionDetalleRef.current += 1;
    reporteSeleccionadoRef.current = null;
    setReporteSeleccionado(null);
    setCargandoDetalle(false);
    setCargandoTraza(false);
    setErrorDetalle(null);
    setTraza(null);
    setErrorTraza(null);
  }, []);

  const abrirDetalle = async (id: number) => {
    const versionSeleccion = ++versionSeleccionDetalleRef.current;
    setCargandoDetalle(true);
    setErrorDetalle(null);
    setTraza(null);

    try {
      const rep = await obtenerReportePorId(id);
      if (versionSeleccion !== versionSeleccionDetalleRef.current) return;
      reporteSeleccionadoRef.current = rep;
      setReporteSeleccionado(rep);
      void cargarTraza(id, versionSeleccion);
    } catch (err) {
      if (versionSeleccion !== versionSeleccionDetalleRef.current) return;
      if (err instanceof ErrorApi) {
        if (err.esNoEncontrado) {
          setErrorDetalle('El reporte solicitado no existe.');
        } else if (err.esNoAutorizado) {
          setErrorDetalle('No tienes permisos para ver el detalle de este reporte.');
        } else {
          setErrorDetalle(err.message || 'Error al cargar el detalle del reporte.');
        }
      } else if (err instanceof Error) {
        setErrorDetalle(err.message);
      } else {
        setErrorDetalle('Error inesperado al consultar el reporte.');
      }
    } finally {
      if (versionSeleccion === versionSeleccionDetalleRef.current) {
        setCargandoDetalle(false);
      }
    }
  };

  const recargarVistasTrasMutacion = async (id: number): Promise<readonly string[]> => {
    const versionSeleccion = versionSeleccionDetalleRef.current;
    const detalleAbierto = reporteSeleccionadoRef.current?.id === id;

    const recargarDetalle = async (): Promise<string | null> => {
      if (!detalleAbierto) return null;
      try {
        const detalle = await obtenerReportePorId(id);
        if (
          versionSeleccion === versionSeleccionDetalleRef.current &&
          reporteSeleccionadoRef.current?.id === id
        ) {
          reporteSeleccionadoRef.current = detalle;
          setReporteSeleccionado(detalle);
          setErrorDetalle(null);
        }
        return null;
      } catch (err) {
        const mensaje = err instanceof ErrorApi || err instanceof Error
          ? err.message
          : 'Error inesperado al actualizar el detalle.';
        if (
          versionSeleccion === versionSeleccionDetalleRef.current &&
          reporteSeleccionadoRef.current?.id === id
        ) {
          setErrorDetalle(
            `La operación fue confirmada, pero el detalle no pudo actualizarse: ${mensaje}`,
          );
        }
        return mensaje;
      }
    };

    const [errorListado, errorDetalleActualizado, errorTrazaActualizada] = await Promise.all([
      cargarReportes(false),
      recargarDetalle(),
      detalleAbierto ? cargarTraza(id, versionSeleccion) : Promise.resolve(null),
    ]);

    const fallos: string[] = [];
    if (errorListado) fallos.push(`listado (${errorListado})`);
    if (errorDetalleActualizado) fallos.push(`detalle (${errorDetalleActualizado})`);
    if (errorTrazaActualizada) fallos.push(`traza (${errorTrazaActualizada})`);
    return fallos;
  };

  const informarOperacionConfirmada = (
    textoConfirmacion: string,
    fallosRefresco: readonly string[],
  ) => {
    if (fallosRefresco.length === 0) {
      setMensajeFeedback({ tipo: 'exito', texto: textoConfirmacion });
      return;
    }
    setMensajeFeedback({
      tipo: 'advertencia',
      texto: `${textoConfirmacion} Sin embargo, no fue posible acreditar la actualización de ${fallosRefresco.join(', ')}. Los datos conservados pueden estar desactualizados; vuelva a cargar antes de continuar.`,
    });
  };

  const manejarErrorOperacion = (err: unknown, accion: string): string => {
    let texto: string;
    if (err instanceof ErrorApi) {
      if (err.esConflicto) {
        const mensajeBackend = err.message.trim();
        const mensajeEsGenerico =
          mensajeBackend === '' ||
          /^Error HTTP 409$/i.test(mensajeBackend) ||
          /^(Conflicto|Conflict)$/i.test(mensajeBackend);
        texto = mensajeEsGenerico
          ? `No fue posible ${accion} el reporte debido a un conflicto. Vuelve a cargar e inténtalo nuevamente.`
          : mensajeBackend;
      } else if (err.esNoAutorizado) {
        texto = `No tienes autorización para ${accion} este reporte.`;
      } else if (err.esNoAutenticado) {
        texto = 'Tu sesión ha expirado.';
      } else if (err.esPeticionInvalida) {
        texto = err.message || `Datos inválidos para ${accion}.`;
      } else {
        texto = err.message || `Error al ${accion} el reporte.`;
      }
    } else if (err instanceof Error) {
      texto = err.message;
    } else {
      texto = `Ocurrió un error inesperado al ${accion} el reporte.`;
    }
    setMensajeFeedback({ tipo: 'error', texto });
    return texto;
  };

  const handleRecepcionar = async (id: number) => {
    if (!puedeMutar || operandoId === id) return;
    setOperandoId(id);
    setMensajeFeedback(null);

    try {
      const res = await recepcionarReporte(id);
      const texto = !res.cambiado
        ? `El servidor confirmó que la recepción del reporte #${id} no produjo cambios.`
        : `El servidor confirmó la recepción del reporte #${id}.`;

      setReporteParaRecepcionar(null);
      const fallosRefresco = await recargarVistasTrasMutacion(id);
      informarOperacionConfirmada(texto, fallosRefresco);
    } catch (err) {
      manejarErrorOperacion(err, 'recepcionar');
    } finally {
      setOperandoId(null);
    }
  };

  const handleConfirmarDevolucion = async (datos: DatosDevolucionReporte) => {
    if (!reporteParaDevolver) return;
    const id = reporteParaDevolver.id;
    setOperandoId(id);
    setMensajeFeedback(null);

    try {
      const res = await devolverReporte(id, datos);
      const texto = res.cambiado
        ? `Reporte #${id} devuelto exitosamente a ${datos.nombre_receptor}.`
        : `El reporte #${id} ya se encontraba registrado como devuelto.`;

      setReporteParaDevolver(null);
      const fallosRefresco = await recargarVistasTrasMutacion(id);
      informarOperacionConfirmada(texto, fallosRefresco);
    } catch (err) {
      manejarErrorOperacion(err, 'devolver');
    } finally {
      setOperandoId(null);
    }
  };

  const handleCerrarPerdido = async (id: number, reporteEncontradoId: number) => {
    if (!puedeMutar || operandoId === id) return;
    setOperandoId(id);
    setMensajeFeedback(null);

    try {
      const res = await cerrarReportePerdido(id, { reporte_encontrado_id: reporteEncontradoId });
      const texto = res.cambiado
        ? `El servidor confirmó el cierre del reporte #${id} con el hallazgo #${reporteEncontradoId}.`
        : `El servidor confirmó que el cierre del reporte #${id} no produjo cambios.`;

      setReporteParaCerrar(null);
      const fallosRefresco = await recargarVistasTrasMutacion(id);
      informarOperacionConfirmada(texto, fallosRefresco);
    } catch (err) {
      manejarErrorOperacion(err, 'cerrar');
    } finally {
      setOperandoId(null);
    }
  };

  const handleDonar = async (id: number) => {
    if (!esAdmin || operandoId === id) return;
    setOperandoId(id);
    setMensajeFeedback(null);

    try {
      const res = await donarReporte(id);
      const texto = res.cambiado
        ? `Reporte #${id} asignado a donación institucional exitosamente.`
        : `El reporte #${id} ya se encontraba registrado como donado.`;

      const fallosRefresco = await recargarVistasTrasMutacion(id);
      informarOperacionConfirmada(texto, fallosRefresco);
    } catch (err) {
      manejarErrorOperacion(err, 'donar');
    } finally {
      setOperandoId(null);
    }
  };

  const handleArchivar = async (id: number): Promise<ResultadoOperacionArchivo> => {
    if (!puedeMutar || operandoId !== null) {
      return { completada: false, error: 'Hay otra operación en curso.' };
    }
    setOperandoId(id);
    setMensajeFeedback(null);

    try {
      const res = await archivarReporte(id);
      const texto = res.cambiado
        ? `Reporte #${id} archivado exitosamente.`
        : `El reporte #${id} ya se encontraba archivado.`;

      const fallosRefresco = await recargarVistasTrasMutacion(id);
      informarOperacionConfirmada(texto, fallosRefresco);
      return { completada: true };
    } catch (err) {
      return { completada: false, error: manejarErrorOperacion(err, 'archivar') };
    } finally {
      setOperandoId(null);
    }
  };

  const handleReactivar = async (id: number): Promise<ResultadoOperacionArchivo> => {
    if (!puedeMutar || operandoId !== null) {
      return { completada: false, error: 'Hay otra operación en curso.' };
    }
    setOperandoId(id);
    setMensajeFeedback(null);

    try {
      const res = await reactivarReporte(id);
      const texto = res.cambiado
        ? `Reporte #${id} desarchivado; visibilidad restaurada a ${
          res.visibilidad === 'desactivado' ? 'Desactivado' : 'Activo'
        }.`
        : `El reporte #${id} ya se encontraba desarchivado.`;

      const fallosRefresco = await recargarVistasTrasMutacion(id);
      informarOperacionConfirmada(texto, fallosRefresco);
      return { completada: true };
    } catch (err) {
      return { completada: false, error: manejarErrorOperacion(err, 'reactivar') };
    } finally {
      setOperandoId(null);
    }
  };

  const reportesFiltrados = useMemo(() => {
    return reportes.filter((rep) => {
      if (statusFilter !== 'all' && rep.estado !== statusFilter) {
        return false;
      }

       if (filtroActivo === 'activos' && (esDesactivado(rep) || !rep.activo)) {
         return false;
       }
       if (filtroActivo === 'archivados' && etiquetaVisibilidad(rep) !== 'Archivado') {
         return false;
       }
       if (filtroActivo === 'desactivados' && !esDesactivado(rep)) return false;

      if (searchTerm.trim() !== '') {
        const termino = searchTerm.toLowerCase();
        const coincideTitulo = rep.titulo.toLowerCase().includes(termino);
        const coincideUbicacion =
          (rep.ubicacion_nombre && rep.ubicacion_nombre.toLowerCase().includes(termino)) ||
          (rep.ubicacion_otro && rep.ubicacion_otro.toLowerCase().includes(termino)) ||
          rep.campus.toLowerCase().includes(termino);
        const coincideId = rep.id.toString().includes(termino);
        const coincideAutor =
          (rep.usuario_nombre && rep.usuario_nombre.toLowerCase().includes(termino)) ||
          (rep.administrador_nombre &&
            rep.administrador_nombre.toLowerCase().includes(termino));

        if (!coincideTitulo && !coincideUbicacion && !coincideId && !coincideAutor) {
          return false;
        }
      }

      return true;
    });
  }, [reportes, statusFilter, filtroActivo, searchTerm]);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (e.defaultPrevented) return;
        if (
          confirmacionArchivo ||
          reporteParaDevolver ||
          reporteParaRecepcionar ||
          reporteParaCerrar
        ) {
          return;
        }
        if (mostrarModalAlta && !formularioEnviando) {
          setMostrarModalAlta(false);
        } else if (reporteParaEditar && !formularioEnviando) {
          setReporteParaEditar(null);
        } else if (cargandoDetalle || errorDetalle || reporteSeleccionado) {
          cerrarDetalle();
        }
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    mostrarModalAlta,
    reporteParaEditar,
    reporteParaDevolver,
    reporteParaRecepcionar,
    reporteParaCerrar,
    confirmacionArchivo,
    formularioEnviando,
    cargandoDetalle,
    errorDetalle,
    reporteSeleccionado,
    cerrarDetalle,
  ]);

  if (cargando) {
    return (
      <div className="flex flex-col items-center justify-center h-64 bg-paper rounded-card border border-border-ui text-text-muted">
        <div className="w-8 h-8 border-3 border-brand border-t-transparent rounded-full animate-spin mb-3" aria-hidden="true" />
        <p className="text-sm font-medium">Cargando reportes administrativos...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-danger-soft border border-danger/30 rounded-card p-6 text-danger">
        <h2 className="text-base font-bold mb-1">Error al cargar reportes</h2>
        <p className="text-sm text-text-main mb-4">{error}</p>
        <button
          type="button"
          onClick={() => void cargarReportes()}
          className="px-4 py-2 bg-danger text-white rounded-btn hover:bg-danger/90 text-sm font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-danger focus:ring-offset-2 cursor-pointer"
        >
          Reintentar
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Banner de Feedback Operativo */}
      {mensajeFeedback && (
        <div
          className={`p-4 rounded-btn text-sm flex items-start justify-between gap-3 border ${mensajeFeedback.tipo === 'exito'
            ? 'bg-success-soft border-success/30 text-success'
            : mensajeFeedback.tipo === 'advertencia'
              ? 'bg-warning-soft border-warning/30 text-warning'
              : 'bg-danger-soft border-danger/30 text-danger'
            }`}
        >
          <div className="flex items-start gap-2">
            {mensajeFeedback.tipo === 'exito' ? (
              <Check className="w-5 h-5 shrink-0 text-success mt-0.5" />
            ) : (
              <AlertCircle
                className={`w-5 h-5 shrink-0 mt-0.5 ${mensajeFeedback.tipo === 'advertencia' ? 'text-warning' : 'text-danger'
                  }`}
              />
            )}
            <span className="font-medium text-text-main">{mensajeFeedback.texto}</span>
          </div>
          <button
            onClick={() => setMensajeFeedback(null)}
            className="text-text-muted hover:text-text-main text-xs font-bold cursor-pointer"
          >
            Cerrar
          </button>
        </div>
      )}

      {/* Cabecera operativa */}
      <div className="flex flex-col gap-4 border-l-4 border-brand pl-4 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-extrabold tracking-tight text-text-main sm:text-3xl">
            Reportes de objetos
          </h1>
          <p className="mt-1 max-w-2xl text-sm leading-6 text-text-muted">
            Consulta estados, expedientes y acciones administrativas autorizadas.
          </p>
        </div>

        {puedeMutar && (
          <button
            type="button"
            onClick={() => {
              setFormularioEnviando(false);
              setMostrarModalAlta(true);
            }}
            className="inline-flex min-h-11 w-fit items-center justify-center gap-2 rounded-full bg-brand px-5 py-2.5 text-sm font-bold text-ink shadow-xs transition-[background-color,box-shadow] duration-200 hover:bg-brand-hover focus-visible:outline-brand active:bg-brand-hover motion-reduce:transition-none"
          >
            <Plus className="w-4 h-4" />
            Reporte Administrativo
          </button>
        )}
      </div>

      {/* Barra de filtros y búsqueda */}
      <section
        className="rounded-card border border-border-ui bg-paper p-4 shadow-xs sm:p-5"
        aria-labelledby="filtros-reportes-title"
      >
        <div className="mb-4">
          <h2 id="filtros-reportes-title" className="text-base font-extrabold text-text-main">
            Buscar y filtrar
          </h2>
          <p className="mt-0.5 text-xs text-text-muted">
            La búsqueda existente incluye título, ubicación, campus, autor e ID.
          </p>
        </div>
        <div className="grid grid-cols-1 gap-4 lg:grid-cols-[minmax(16rem,1.4fr)_minmax(12rem,1fr)_minmax(14rem,1fr)]">
          <div>
            <label htmlFor="buscar-reportes" className="mb-1.5 block text-sm font-bold text-text-main">
              Búsqueda
            </label>
            <div className="relative">
              <Search className="absolute left-3 top-3.5 size-4 text-text-muted" aria-hidden="true" />
            <input
              id="buscar-reportes"
              type="text"
              placeholder="Título, ubicación, campus, autor o ID"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              className="min-h-11 w-full rounded-xl border border-border-ui bg-paper py-2 pl-10 pr-4 text-sm text-text-main outline-none transition-[border-color,box-shadow,background-color] duration-200 placeholder:text-text-muted hover:border-brand/60 focus:border-brand focus:ring-2 focus:ring-brand/25 motion-reduce:transition-none"
              />
            </div>
          </div>

          <div>
            <label htmlFor="filtrar-estado" className="mb-1.5 block text-sm font-bold text-text-main">
              Estado
            </label>
            <div className="findu-select-control">
              <select
                id="filtrar-estado"
                value={statusFilter}
                onChange={(e) => setStatusFilter(e.target.value)}
                className="findu-select"
              >
                <option value="all">Todos los estados (5)</option>
                {ESTADOS_VALIDOS.map((estado) => (
                  <option key={estado} value={estado}>
                    {estado}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div>
            <label htmlFor="filtrar-activo" className="mb-1.5 block text-sm font-bold text-text-main">
              Disponibilidad
            </label>
            <div className="findu-select-control">
              <select
                id="filtrar-activo"
                value={filtroActivo}
                onChange={(e) => setFiltroActivo(e.target.value)}
                className="findu-select"
              >
                <option value="all">Todos los registros</option>
                <option value="activos">Solo activos</option>
                <option value="archivados">Solo archivados</option>
                <option value="desactivados">Solo desactivados</option>
              </select>
            </div>
          </div>
        </div>
      </section>

      {/* Listado de Reportes */}
      <section
        className="overflow-hidden rounded-card border border-border-ui bg-paper shadow-xs"
        aria-labelledby="listado-reportes-title"
      >
        <div className="flex flex-col gap-1 border-b border-border-ui bg-ink px-5 py-4 text-text-on-dark sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 id="listado-reportes-title" className="font-extrabold">
              Expedientes administrativos
            </h2>
            <p className="text-xs text-text-on-dark-muted">
              {reportesFiltrados.length} de {reportes.length} reportes visibles
            </p>
          </div>
        </div>
        {reportesFiltrados.length === 0 ? (
          <div className="p-10 text-center text-text-muted sm:p-12" role="status">
            <Package className="w-12 h-12 text-text-muted/40 mx-auto mb-3" />
            <p className="font-bold text-text-main">
              {reportes.length === 0 ? 'No hay reportes registrados' : 'Sin resultados para estos filtros'}
            </p>
            <p className="text-xs text-text-muted mt-1">
              {reportes.length === 0
                ? 'El listado administrativo está vacío.'
                : 'Ajusta la búsqueda, el estado o la disponibilidad.'}
            </p>
          </div>
        ) : (
          <>
            {/* Vista en Tarjetas para Móvil (< 640px) */}
            <div className="grid grid-cols-1 gap-3 p-3 lg:hidden sm:p-4 md:grid-cols-2">
              {reportesFiltrados.map((rep) => {
                const urlFoto = resolverUrlImagen(rep.imagen);
                const ubicacion =
                  rep.ubicacion_nombre || rep.ubicacion_otro || 'Ubicación no especificada';
                const autorNombre =
                  rep.tipo_autor === 'admin'
                    ? rep.administrador_nombre || 'Administrador'
                    : rep.usuario_nombre || 'Estudiante';
                const autorCorreo =
                  rep.tipo_autor === 'admin' ? '' : rep.usuario_correo;

                const puedeEditar =
                  rep.activo &&
                  !esDesactivado(rep) &&
                  rep.estado !== 'Devuelto' &&
                  rep.estado !== 'Donado' &&
                  puedeMutar;
                const puedeArchivar = (rep.activo || esDesactivado(rep)) && puedeMutar;
                const puedeReactivar = rep.visibilidad === 'archivado' && puedeMutar;
                const estaOperando = operandoId === rep.id;

                return (
                  <article
                    key={`card-${rep.id}`}
                    className="space-y-3 rounded-card border border-border-ui bg-paper p-4 shadow-2xs"
                  >
                    <div className="flex items-start gap-3">
                      {urlFoto ? (
                        <img
                          src={urlFoto}
                          alt={rep.titulo}
                          className="w-14 h-14 rounded-btn object-cover border border-border-ui shrink-0 bg-page"
                        />
                      ) : (
                        <div className="w-14 h-14 rounded-btn bg-border-ui/40 border border-border-ui flex items-center justify-center shrink-0 text-text-muted">
                          <Package className="w-6 h-6" />
                        </div>
                      )}
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-1 flex-wrap">
                          <span className="text-xs font-mono text-text-muted">#{rep.id}</span>
                         <span
                            className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-bold border ${getStatusColor(
                              rep.estado,
                            )}`}
                          >
                            {getStatusIcon(rep.estado)}
                            {rep.estado}
                          </span>
                           {!rep.activo && (
                             <span className="rounded-full border border-border-ui bg-page px-2 py-0.5 text-[11px] font-bold text-text-muted">
                               {etiquetaVisibilidad(rep)}
                            </span>
                          )}
                        </div>
                        <h3 className="font-bold text-text-main text-sm truncate mt-0.5">
                          {rep.titulo}
                        </h3>
                        <p className="text-[11px] text-text-muted">
                          Categoría: {rep.categoria_nombre || 'General'} · Tipo:{' '}
                          <span className="capitalize">{rep.tipo_reporte}</span>
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-2 text-xs bg-page p-2 rounded-btn border border-border-ui">
                      <div>
                        <span className="text-[10px] uppercase font-bold text-text-muted block">Ubicación</span>
                        <p className="font-medium text-text-main truncate">{ubicacion}</p>
                        <p className="text-[10px] text-text-muted">{rep.campus}</p>
                      </div>
                      <div>
                        <span className="text-[10px] uppercase font-bold text-text-muted block">Fecha / Autor</span>
                        <p className="font-medium text-text-main">{rep.fecha || rep.fecha_incidente}</p>
                        <p className="text-[10px] text-text-muted truncate">{autorNombre}</p>
                        {autorCorreo && <p className="text-[10px] text-text-muted truncate">{autorCorreo}</p>}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 border-t border-border-ui pt-3">
                      {puedeEditar && (
                        <button
                          type="button"
                          onClick={() => {
                            setFormularioEnviando(false);
                            setReporteParaEditar(rep);
                          }}
                          disabled={estaOperando}
                          title="Editar metadatos institucionales"
                           className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-warning/30 bg-warning-soft px-3 py-2 text-xs font-bold text-warning transition-colors duration-200 hover:bg-amber-100 disabled:opacity-50 motion-reduce:transition-none"
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                          Editar
                        </button>
                      )}
                      {puedeArchivar && (
                        <button
                          type="button"
                          onClick={(event) => abrirConfirmacionArchivo(
                            rep,
                            'archivar',
                            event.currentTarget,
                            `card-${rep.id}`,
                          )}
                          disabled={estaOperando}
                          data-archivo-trigger={`card-${rep.id}`}
                          title="Archivar reporte"
                           className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-border-ui bg-page px-3 py-2 text-xs font-semibold text-text-muted transition-colors duration-200 hover:bg-border-ui disabled:opacity-50 motion-reduce:transition-none"
                        >
                          <Archive className="w-3.5 h-3.5" />
                          Archivar
                        </button>
                      )}
                      {puedeReactivar && (
                        <button
                          type="button"
                          onClick={(event) => abrirConfirmacionArchivo(
                            rep,
                            'reactivar',
                            event.currentTarget,
                            `card-${rep.id}`,
                          )}
                          disabled={estaOperando}
                          data-archivo-trigger={`card-${rep.id}`}
                           title="Desarchivar reporte archivado"
                           className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-success/30 bg-success-soft px-3 py-2 text-xs font-bold text-success transition-colors duration-200 hover:bg-emerald-100 disabled:opacity-50 motion-reduce:transition-none"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                           Desarchivar
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => abrirPaginaDetalle(rep.id)}
                        className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-border-ui bg-page px-3 py-2 text-xs font-bold text-text-main transition-colors duration-200 hover:border-brand hover:bg-brand-soft active:bg-orange-100 motion-reduce:transition-none"
                      >
                        <Eye className="w-3.5 h-3.5" />
                          Ver detalle
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>

            {/* Vista en Tabla para Escritorio (>= 640px) */}
            <div className="hidden overflow-x-auto lg:block">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="bg-page border-b border-border-ui text-xs font-bold text-text-muted uppercase tracking-wider">
                    <th className="px-4 py-3">ID / Título</th>
                    <th className="px-4 py-3">Estado</th>
                    <th className="px-4 py-3">Ubicación / Campus</th>
                    <th className="px-4 py-3">Autor</th>
                    <th className="px-4 py-3">Fecha</th>
                    <th className="px-4 py-3 text-right">Acciones</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-border-ui">
                  {reportesFiltrados.map((rep) => {
                    const urlFoto = resolverUrlImagen(rep.imagen);
                    const ubicacion =
                      rep.ubicacion_nombre || rep.ubicacion_otro || 'Ubicación no especificada';
                    const autorNombre =
                      rep.tipo_autor === 'admin'
                        ? rep.administrador_nombre || 'Administrador'
                        : rep.usuario_nombre || 'Estudiante';
                    const autorCorreo =
                      rep.tipo_autor === 'admin' ? '' : rep.usuario_correo;

                    const puedeEditar =
                      rep.activo &&
                      !esDesactivado(rep) &&
                      rep.estado !== 'Devuelto' &&
                      rep.estado !== 'Donado' &&
                      puedeMutar;
                    const puedeArchivar = (rep.activo || esDesactivado(rep)) && puedeMutar;
                    const puedeReactivar = rep.visibilidad === 'archivado' && puedeMutar;

                    const estaOperando = operandoId === rep.id;

                    return (
                      <tr key={rep.id} className="hover:bg-page/75 transition-colors">
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-3">
                            {urlFoto ? (
                              <img
                                src={urlFoto}
                                alt={rep.titulo}
                                className="w-10 h-10 rounded-btn object-cover border border-border-ui shrink-0 bg-page"
                              />
                            ) : (
                              <div className="w-10 h-10 rounded-btn bg-border-ui/40 border border-border-ui flex items-center justify-center shrink-0 text-text-muted">
                                <Package className="w-5 h-5" />
                              </div>
                            )}
                            <div>
                              <p className="font-semibold text-text-main text-sm line-clamp-1">
                                {rep.titulo}
                              </p>
                              <p className="text-xs text-text-muted font-mono">
                                #{rep.id} · Cat: {rep.categoria_nombre || 'General'}
                              </p>
                            </div>
                          </div>
                        </td>

                        <td className="px-4 py-3">
                          <div className="flex flex-col items-start gap-1">
                            <span
                              className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-bold border ${getStatusColor(
                                rep.estado,
                              )}`}
                            >
                              {getStatusIcon(rep.estado)}
                              {rep.estado}
                            </span>
                            <span className="text-[11px] text-text-muted capitalize">
                              Tipo: {rep.tipo_reporte}
                            </span>
                            {!rep.activo && (
                              <span className="text-[10px] bg-border-ui text-text-muted px-1.5 py-0.5 rounded font-bold">
                                {etiquetaVisibilidad(rep)}
                              </span>
                            )}
                          </div>
                        </td>

                        <td className="px-4 py-3">
                          <div className="flex items-start gap-1 text-xs text-text-main">
                            <MapPin className="w-3.5 h-3.5 text-text-muted mt-0.5 shrink-0" />
                            <div>
                              <p className="font-medium">{ubicacion}</p>
                              <p className="text-[11px] text-text-muted">{rep.campus}</p>
                            </div>
                          </div>
                        </td>

                        <td className="px-4 py-3">
                          <div className="text-xs">
                            <p className="font-semibold text-text-main">{autorNombre}</p>
                            {autorCorreo && (
                              <p className="text-[11px] text-text-muted">{autorCorreo}</p>
                            )}
                            <span className="text-[10px] text-text-muted capitalize">
                              {rep.tipo_autor === 'admin' ? 'Personal administrativo' : 'Usuario'}
                            </span>
                          </div>
                        </td>

                        <td className="px-4 py-3 text-xs text-text-muted whitespace-nowrap">
                          <p className="font-medium text-text-main">{rep.fecha || rep.fecha_incidente}</p>
                          <p className="text-[11px] text-text-muted">
                            Incidente: {rep.fecha_incidente}
                          </p>
                        </td>

                        <td className="px-4 py-3 text-right">
                          <div className="inline-flex items-center justify-end gap-1.5 flex-wrap">
                            {operandoId === -1 && (
                              <button
                                type="button"
                                onClick={() => setReporteParaRecepcionar(rep)}
                                disabled={estaOperando}
                                title="Poner objeto en custodia institucional (confirmación A14)"
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-brand-soft text-text-main hover:bg-brand-soft/80 border border-brand/20 rounded-btn text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer"
                              >
                                {estaOperando ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Shield className="w-3.5 h-3.5" />
                                )}
                                Recepcionar
                              </button>
                            )}

                            {operandoId === -1 && (
                              <button
                                type="button"
                                onClick={() => setReporteParaDevolver(rep)}
                                disabled={estaOperando}
                                title="Devolver a propietario con verificación de la devolución"
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-success-soft text-success hover:bg-success-soft/80 border border-success/30 rounded-btn text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer"
                              >
                                <CheckCircle className="w-3.5 h-3.5" />
                                Devolver
                              </button>
                            )}

                            {operandoId === -1 && (
                              <button
                                type="button"
                                onClick={() => setReporteParaCerrar(rep)}
                                disabled={estaOperando}
                                title="Cerrar reporte de objeto perdido"
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-info-soft text-info hover:bg-info-soft/80 border border-info/30 rounded-btn text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer"
                              >
                                {estaOperando ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <ArrowRightCircle className="w-3.5 h-3.5" />
                                )}
                                Cerrar reporte de objeto perdido
                              </button>
                            )}

                            {operandoId === -1 && (
                              <button
                                type="button"
                                onClick={() => void handleDonar(rep.id)}
                                disabled={estaOperando}
                                title="Donación institucional exclusiva para administrador"
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-info-soft text-info hover:bg-info-soft/80 border border-info/30 rounded-btn text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer"
                              >
                                {estaOperando ? (
                                  <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                ) : (
                                  <Gift className="w-3.5 h-3.5" />
                                )}
                                Donar
                              </button>
                            )}

                            {puedeEditar && (
                              <button
                                type="button"
                                onClick={() => {
                                  setFormularioEnviando(false);
                                  setReporteParaEditar(rep);
                                }}
                                disabled={estaOperando}
                                title="Editar metadatos institucionales"
                                className="inline-flex items-center gap-1 px-2 py-1.5 bg-warning-soft text-warning hover:bg-warning-soft/80 border border-warning/30 rounded-btn text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer"
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                            )}

                            {puedeArchivar && (
                              <button
                                type="button"
                                onClick={(event) => abrirConfirmacionArchivo(
                                  rep,
                                  'archivar',
                                  event.currentTarget,
                                  `table-${rep.id}`,
                                )}
                                disabled={estaOperando}
                                data-archivo-trigger={`table-${rep.id}`}
                                title="Archivar reporte"
                                className="inline-flex items-center gap-1 px-2 py-1.5 bg-border-ui/40 text-text-muted hover:bg-border-ui/60 border border-border-ui rounded-btn text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                              >
                                <Archive className="w-3.5 h-3.5" />
                              </button>
                            )}

                            {puedeReactivar && (
                              <button
                                type="button"
                                onClick={(event) => abrirConfirmacionArchivo(
                                  rep,
                                  'reactivar',
                                  event.currentTarget,
                                  `table-${rep.id}`,
                                )}
                                disabled={estaOperando}
                                data-archivo-trigger={`table-${rep.id}`}
                                 title="Desarchivar reporte archivado"
                                className="inline-flex items-center gap-1 px-2 py-1.5 bg-success-soft text-success hover:bg-success-soft/80 border border-success/30 rounded-btn text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer"
                              >
                                <RotateCcw className="w-3.5 h-3.5" />
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => abrirPaginaDetalle(rep.id)}
                              className="inline-flex items-center gap-1 px-2.5 py-1.5 bg-page hover:bg-border-ui/40 border border-border-ui text-text-main rounded-btn text-xs font-semibold transition-colors cursor-pointer"
                            >
                              <Eye className="w-3.5 h-3.5" />
                              Ver detalle
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}
      </section>

      {/* Modal de Alta Administrativa */}
      {mostrarModalAlta && (
        <CapaModal
          onClick={() => {
            if (!formularioEnviando) setMostrarModalAlta(false);
          }}
        >
          <div
            className="max-h-[calc(100dvh-6rem)] w-full max-w-3xl overflow-y-auto rounded-panel border border-border-ui bg-paper p-4 shadow-2xl transition-[opacity,transform] duration-200 starting:translate-y-2 starting:opacity-0 motion-reduce:transition-none motion-reduce:starting:translate-y-0 sm:max-h-[calc(100dvh-6.5rem)] sm:p-6 [&_fieldset]:min-w-0"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-alta-title"
          >
            <div className="flex items-center justify-between pb-3 border-b border-border-ui mb-4">
              <h2 id="modal-alta-title" className="text-lg font-bold text-text-main flex items-center gap-2">
                <Plus className="w-5 h-5 text-brand" />
                Reporte Administrativo de Objeto Encontrado
              </h2>
              <button
                type="button"
                onClick={() => {
                  if (!formularioEnviando) setMostrarModalAlta(false);
                }}
                disabled={formularioEnviando}
                aria-label="Cerrar modal"
                className="flex size-11 shrink-0 items-center justify-center rounded-full text-text-muted transition-colors duration-200 hover:bg-page hover:text-text-main active:bg-border-ui disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <FormularioReporteAdministrativo
              onExito={(nuevo) => {
                setMostrarModalAlta(false);
                setMensajeFeedback({
                  tipo: 'exito',
                  texto: `Reporte #${nuevo.id} creado exitosamente en estado «En servicios».`,
                });
                void cargarReportes();
              }}
              onCancelar={() => setMostrarModalAlta(false)}
              onEstadoEnvioChange={setFormularioEnviando}
            />
          </div>
        </CapaModal>
      )}

      {/* Modal de Edición de Metadatos */}
      {reporteParaEditar && (
        <CapaModal
          onClick={() => {
            if (!formularioEnviando) setReporteParaEditar(null);
          }}
        >
          <div
            className="max-h-[calc(100dvh-6rem)] w-full max-w-3xl overflow-y-auto rounded-panel border border-border-ui bg-paper p-4 shadow-2xl transition-[opacity,transform] duration-200 starting:translate-y-2 starting:opacity-0 motion-reduce:transition-none motion-reduce:starting:translate-y-0 sm:max-h-[calc(100dvh-6.5rem)] sm:p-6 [&_fieldset]:min-w-0"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-edicion-title"
          >
            <div className="flex items-center justify-between pb-3 border-b border-border-ui mb-4">
              <h2 id="modal-edicion-title" className="text-lg font-bold text-text-main flex items-center gap-2">
                <Edit3 className="w-5 h-5 text-brand" />
                Edición de Metadatos — Reporte #{reporteParaEditar.id}
              </h2>
              <button
                type="button"
                onClick={() => {
                  if (!formularioEnviando) setReporteParaEditar(null);
                }}
                disabled={formularioEnviando}
                aria-label="Cerrar modal"
                className="flex size-11 shrink-0 items-center justify-center rounded-full text-text-muted transition-colors duration-200 hover:bg-page hover:text-text-main active:bg-border-ui disabled:cursor-not-allowed disabled:opacity-50 motion-reduce:transition-none"
              >
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <FormularioReporteAdministrativo
              reporteParaEditar={reporteParaEditar}
              onExito={(res) => {
                const edicion = res as RespuestaEdicionReporte;
                setReporteParaEditar(null);
                setMensajeFeedback({
                  tipo: 'exito',
                  texto: edicion.actualizado
                    ? `Reporte #${edicion.id} actualizado exitosamente.`
                    : `Reporte #${edicion.id} sin modificaciones en metadatos.`,
                });
                void cargarReportes();
                if (reporteSeleccionado && reporteSeleccionado.id === edicion.id) {
                  void abrirDetalle(edicion.id);
                }
              }}
              onCancelar={() => setReporteParaEditar(null)}
              onEstadoEnvioChange={setFormularioEnviando}
            />
          </div>
        </CapaModal>
      )}

      {/* Modal de Devolución A10 */}
      {reporteParaDevolver && (
        <ModalDevolucion
          reporte={reporteParaDevolver}
          enviando={operandoId === reporteParaDevolver.id}
          onSubmit={handleConfirmarDevolucion}
          onCancelar={() => setReporteParaDevolver(null)}
        />
      )}

      {/* Modal de Confirmación de Recepción A14 */}
      {reporteParaRecepcionar && (
        <ModalConfirmacionRecepcion
          reporte={reporteParaRecepcionar}
          enviando={operandoId === reporteParaRecepcionar.id}
          onConfirmar={async () => {
            await handleRecepcionar(reporteParaRecepcionar.id);
          }}
          onCancelar={() => setReporteParaRecepcionar(null)}
        />
      )}

      {/* Modal Selector de Contraparte de Cierre A13 / A14 */}
      {reporteParaCerrar && (
        <ModalSelectorCierre
          reportePerdido={reporteParaCerrar}
          enviando={operandoId === reporteParaCerrar.id}
          onConfirmarCierre={async (reporteEncontradoId) => {
            await handleCerrarPerdido(reporteParaCerrar.id, reporteEncontradoId);
          }}
          onCancelar={() => setReporteParaCerrar(null)}
        />
      )}

      {/* Modal de Detalle con Traza y Acciones */}
      {(cargandoDetalle || errorDetalle || reporteSeleccionado) && (
        <CapaModal onClick={cerrarDetalle}>
          <div
            className="max-h-[calc(100dvh-6rem)] w-full max-w-4xl overflow-y-auto rounded-panel border border-border-ui bg-paper shadow-2xl transition-[opacity,transform] duration-200 starting:translate-y-2 starting:opacity-0 motion-reduce:transition-none motion-reduce:starting:translate-y-0 sm:max-h-[calc(100dvh-6.5rem)]"
            onClick={(e) => e.stopPropagation()}
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-detalle-title"
          >
            <div className="p-4 sm:p-6">
              <div className="flex items-center justify-between mb-4 pb-3 border-b border-border-ui">
                <h3 id="modal-detalle-title" className="min-w-0 break-words pr-3 text-lg font-extrabold text-text-main sm:text-xl">
                  {reporteSeleccionado
                    ? `Reporte #${reporteSeleccionado.id}: ${reporteSeleccionado.titulo}`
                    : 'Detalle de Reporte'}
                </h3>
                <button
                  type="button"
                  onClick={cerrarDetalle}
                  aria-label="Cerrar modal"
                  className="flex size-11 shrink-0 items-center justify-center rounded-full text-text-muted transition-colors duration-200 hover:bg-page hover:text-text-main active:bg-border-ui motion-reduce:transition-none"
                >
                  <XCircle className="w-5 h-5" />
                </button>
              </div>

              {cargandoDetalle && (
                <div className="py-12 text-center text-text-muted">
                  <Loader2 className="w-8 h-8 animate-spin mx-auto mb-2 text-brand" />
                  Cargando información completa...
                </div>
              )}

              {errorDetalle && (
                <div className="p-4 bg-danger-soft border border-danger/30 text-danger rounded-btn text-sm mb-4">
                  {errorDetalle}
                </div>
              )}

              {reporteSeleccionado && (
                <div className="space-y-6">
                  {/* Identidad e imagen */}
                  <div className="grid gap-5 border-b border-border-ui pb-6 md:grid-cols-[13rem_minmax(0,1fr)]">
                    {resolverUrlImagen(reporteSeleccionado.imagen) ? (
                      <img
                        src={resolverUrlImagen(reporteSeleccionado.imagen)!}
                        alt={reporteSeleccionado.titulo}
                        className="h-52 w-full rounded-card border border-border-ui bg-page object-cover md:h-48"
                      />
                    ) : (
                      <div className="flex h-52 w-full items-center justify-center rounded-card border border-border-ui bg-page text-text-muted md:h-48">
                        <Package className="w-12 h-12" />
                      </div>
                    )}

                    <div className="min-w-0 self-center">
                      <div className="mb-4 flex flex-wrap items-center gap-2">
                        <span
                          className={`inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-bold border ${getStatusColor(
                            reporteSeleccionado.estado,
                          )}`}
                        >
                          {getStatusIcon(reporteSeleccionado.estado)}
                          {reporteSeleccionado.estado}
                        </span>

                        <span className="text-xs bg-page text-text-main px-2 py-1 rounded-btn border border-border-ui font-medium capitalize">
                          Tipo: {reporteSeleccionado.tipo_reporte}
                        </span>

                        {!reporteSeleccionado.activo ? (
                          <span className="text-xs bg-border-ui text-text-muted px-2 py-1 rounded-btn font-bold">
                            {etiquetaVisibilidad(reporteSeleccionado)}
                          </span>
                        ) : (
                          <span className="text-xs bg-success-soft text-success px-2 py-1 rounded-btn border border-success/30 font-bold">
                            Activo
                          </span>
                          )}
                      </div>

                      <h4 className="break-words text-xl font-extrabold leading-tight text-text-main sm:text-2xl">
                        {reporteSeleccionado.titulo}
                      </h4>
                      <p className="mt-2 text-xs font-mono text-text-muted">
                        Identificador único: #{reporteSeleccionado.id}
                      </p>
                    </div>
                  </div>

                  {/* Descripción y metadatos */}
                  <section aria-labelledby="detalle-descripcion-title">
                    <h4 id="detalle-descripcion-title" className="mb-2 text-sm font-extrabold text-text-main">
                      Descripción
                    </h4>
                    <p className="break-words whitespace-pre-wrap border-l-4 border-brand bg-brand-soft/50 px-4 py-3 text-sm leading-6 text-text-main">
                        {reporteSeleccionado.descripcion || 'Sin descripción proporcionada'}
                    </p>
                  </section>

                  <section aria-labelledby="detalle-datos-title">
                    <h4 id="detalle-datos-title" className="mb-3 text-sm font-extrabold text-text-main">
                      Datos del reporte
                    </h4>
                    <dl className="grid grid-cols-1 gap-x-8 gap-y-5 border-y border-border-ui py-5 text-sm sm:grid-cols-2">
                    <div>
                      <dt className="text-xs font-bold text-text-muted">Tipo de reporte</dt>
                      <dd className="mt-1 font-medium capitalize text-text-main">
                        {reporteSeleccionado.tipo_reporte}
                      </dd>
                    </div>

                    <div>
                      <dt className="text-xs font-bold text-text-muted">Categoría</dt>
                      <dd className="mt-1 flex items-center gap-1.5 text-text-main">
                        <Tag className="w-4 h-4 text-text-muted" />
                        <span>{reporteSeleccionado.categoria_nombre || 'Sin categoría'}</span>
                      </dd>
                    </div>

                    <div>
                      <dt className="text-xs font-bold text-text-muted">Ubicación</dt>
                      <dd className="mt-1 flex items-start gap-1.5 text-text-main">
                        <MapPin className="w-4 h-4 text-text-muted mt-0.5 shrink-0" />
                        <div>
                          <p className="font-medium">
                            {reporteSeleccionado.ubicacion_nombre ||
                              reporteSeleccionado.ubicacion_otro ||
                              'Ubicación no especificada'}
                          </p>
                          <p className="text-xs text-text-muted">
                            Campus: {reporteSeleccionado.campus}
                          </p>
                        </div>
                      </dd>
                    </div>

                    <div>
                      <dt className="text-xs font-bold text-text-muted">Contacto proporcionado</dt>
                      <dd className="mt-1 break-words font-medium text-text-main">
                        {reporteSeleccionado.contacto || 'Sin contacto'}
                      </dd>
                    </div>

                    <div>
                      <dt className="text-xs font-bold text-text-muted">Autor del reporte</dt>
                      <dd className="mt-1 flex items-start gap-1.5 text-text-main">
                        <User className="w-4 h-4 text-text-muted mt-0.5 shrink-0" />
                        <div className="text-xs">
                          <p className="font-semibold">
                            {reporteSeleccionado.tipo_autor === 'admin'
                              ? reporteSeleccionado.administrador_nombre || 'Administrador'
                              : reporteSeleccionado.usuario_nombre || 'Estudiante'}
                          </p>
                          {reporteSeleccionado.usuario_correo && (
                            <p className="text-text-muted">{reporteSeleccionado.usuario_correo}</p>
                          )}
                          <p className="text-[11px] text-text-muted capitalize">
                            {reporteSeleccionado.tipo_autor === 'admin'
                              ? 'Personal administrativo'
                              : 'Usuario estudiante'}
                          </p>
                        </div>
                      </dd>
                    </div>

                    <div>
                      <dt className="text-xs font-bold text-text-muted">Fechas de registro</dt>
                      <dd className="mt-1 flex items-start gap-1.5 text-text-main">
                        <Calendar className="w-4 h-4 text-text-muted mt-0.5 shrink-0" />
                        <div className="text-xs">
                          <p>
                            Fecha incidente: <strong className="text-text-main">{reporteSeleccionado.fecha_incidente}</strong>
                          </p>
                          <p className="text-text-muted">
                            Registro: {reporteSeleccionado.fecha}
                          </p>
                        </div>
                      </dd>
                    </div>
                    </dl>
                  </section>

                  {/* Acciones contextuales sobre el reporte */}
                  {puedeMutar && (
                    <div className="space-y-3 border-l-4 border-ink bg-page px-4 py-3">
                      <p className="text-sm font-bold text-text-main">
                        Acciones operativas disponibles
                      </p>

                      <div className="flex items-center gap-2 flex-wrap">
                        {/* Recepción: solo en Encontrado activo */}
                        {reporteSeleccionado.estado === 'Encontrado' &&
                          reporteSeleccionado.activo && (
                            <button
                              type="button"
                              onClick={() => setReporteParaRecepcionar(reporteSeleccionado)}
                              disabled={operandoId === reporteSeleccionado.id}
                              className="inline-flex items-center gap-2 px-4 py-2 bg-brand hover:bg-brand-hover text-ink rounded-btn text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer shadow-xs"
                            >
                              {operandoId === reporteSeleccionado.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Shield className="w-3.5 h-3.5" />
                              )}
                              Recepcionar en Servicios
                            </button>
                          )}

                        {/* Devolución: solo en En servicios activo */}
                        {reporteSeleccionado.estado === 'En servicios' &&
                          reporteSeleccionado.activo && (
                            <button
                              type="button"
                              onClick={() => setReporteParaDevolver(reporteSeleccionado)}
                              disabled={operandoId === reporteSeleccionado.id}
                              className="inline-flex items-center gap-2 px-4 py-2 bg-success hover:bg-success/90 text-white rounded-btn text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer shadow-xs"
                            >
                              <CheckCircle className="w-3.5 h-3.5" />
                              Devolver a Propietario
                            </button>
                          )}

                        {/* Cierre: solo en Perdido activo */}
                        {reporteSeleccionado.estado === 'Perdido' &&
                          reporteSeleccionado.activo && (
                            <button
                              type="button"
                              onClick={() => setReporteParaCerrar(reporteSeleccionado)}
                              disabled={operandoId === reporteSeleccionado.id}
                              className="inline-flex items-center gap-2 px-4 py-2 bg-info hover:bg-info/90 text-white rounded-btn text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer shadow-xs"
                            >
                              {operandoId === reporteSeleccionado.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <ArrowRightCircle className="w-3.5 h-3.5" />
                              )}
                              Cerrar reporte de objeto perdido
                            </button>
                          )}

                        {/* Donación: solo en En servicios activo y rol admin */}
                        {reporteSeleccionado.estado === 'En servicios' &&
                          reporteSeleccionado.activo &&
                          esAdmin && (
                            <button
                              type="button"
                              onClick={() => void handleDonar(reporteSeleccionado.id)}
                              disabled={operandoId === reporteSeleccionado.id}
                              className="inline-flex items-center gap-2 px-4 py-2 bg-info hover:bg-info/90 text-white rounded-btn text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer shadow-xs"
                            >
                              {operandoId === reporteSeleccionado.id ? (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              ) : (
                                <Gift className="w-3.5 h-3.5" />
                              )}
                              Asignar a Donación
                            </button>
                          )}

                        {/* Edición de metadatos: activo y no terminal */}
                        {reporteSeleccionado.activo &&
                          reporteSeleccionado.estado !== 'Devuelto' &&
                          reporteSeleccionado.estado !== 'Donado' && (
                            <button
                              type="button"
                              onClick={() => {
                                setFormularioEnviando(false);
                                setReporteParaEditar(reporteSeleccionado);
                              }}
                              disabled={operandoId === reporteSeleccionado.id}
                              className="inline-flex items-center gap-2 px-4 py-2 bg-warning-soft text-warning hover:bg-warning-soft/80 border border-warning/30 rounded-btn text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer shadow-xs"
                            >
                              <Edit3 className="w-3.5 h-3.5" />
                              Editar Metadatos
                            </button>
                          )}

                        {/* Archivo: activo */}
                        {(reporteSeleccionado.activo || reporteSeleccionado.visibilidad === 'desactivado') && (
                          <button
                            type="button"
                            onClick={(event) => abrirConfirmacionArchivo(
                              reporteSeleccionado,
                              'archivar',
                              event.currentTarget,
                              `detail-${reporteSeleccionado.id}`,
                            )}
                            disabled={operandoId === reporteSeleccionado.id}
                            data-archivo-trigger={`detail-${reporteSeleccionado.id}`}
                            className="inline-flex items-center gap-2 px-4 py-2 bg-border-ui/40 text-text-muted hover:bg-border-ui/60 border border-border-ui rounded-btn text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                          >
                            {operandoId === reporteSeleccionado.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Archive className="w-3.5 h-3.5" />
                            )}
                            Archivar Expediente
                          </button>
                        )}

                        {/* Reactivación: archivado */}
                        {reporteSeleccionado.visibilidad === 'archivado' && (
                          <button
                            type="button"
                            onClick={(event) => abrirConfirmacionArchivo(
                              reporteSeleccionado,
                              'reactivar',
                              event.currentTarget,
                              `detail-${reporteSeleccionado.id}`,
                            )}
                            disabled={operandoId === reporteSeleccionado.id}
                            data-archivo-trigger={`detail-${reporteSeleccionado.id}`}
                            className="inline-flex items-center gap-2 px-4 py-2 bg-success-soft text-success hover:bg-success-soft/80 border border-success/30 rounded-btn text-xs font-bold transition-colors disabled:opacity-50 cursor-pointer shadow-xs"
                          >
                            {operandoId === reporteSeleccionado.id ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <RotateCcw className="w-3.5 h-3.5" />
                            )}
                             Desarchivar Reporte
                          </button>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Sección de Traza e Historial Auditado */}
                  <section
                    className="space-y-4 border-t border-border-ui pt-4"
                    aria-labelledby="traza-reporte-title"
                    aria-busy={cargandoTraza}
                  >
                    <div>
                      <h4
                        id="traza-reporte-title"
                        className="flex items-center gap-2 text-sm font-bold text-text-main"
                      >
                        <History className="h-4 w-4 text-brand" />
                        Trazabilidad del reporte
                      </h4>
                      <p className="mt-1 text-xs leading-5 text-text-muted">
                        Estado actual, entrega, cierre e historial de operaciones en el orden
                        recibido.
                      </p>
                    </div>

                    {cargandoTraza && (
                      <div
                        className="flex items-center gap-2 rounded-btn border border-border-ui bg-page p-3 text-xs text-text-muted"
                        role="status"
                        aria-live="polite"
                      >
                        <Loader2 className="h-4 w-4 shrink-0 animate-spin text-brand motion-reduce:animate-none" />
                        Cargando traza cronológica...
                      </div>
                    )}

                    {errorTraza && (
                      <div
                        className="flex items-start gap-2 rounded-btn border border-warning/30 bg-warning-soft p-3 text-xs text-warning"
                        role="alert"
                      >
                        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
                        <span>{errorTraza}</span>
                      </div>
                    )}

                    <div className="relative max-h-[min(30rem,65dvh)] overflow-y-auto overscroll-contain pr-1">
                      <div
                        className="pointer-events-none absolute bottom-3 left-[0.4375rem] top-3 w-px bg-border-ui"
                        aria-hidden="true"
                      />

                      <div className="space-y-4">
                        <section className="relative pl-7" aria-labelledby="estado-actual-title">
                          <span
                            className="absolute left-0 top-1.5 size-3.5 rounded-full border-2 border-paper bg-ink ring-1 ring-border-ui"
                            aria-hidden="true"
                          />
                          <div className="rounded-btn border border-border-ui bg-page p-3">
                            <h5
                              id="estado-actual-title"
                              className="text-xs font-bold text-text-main"
                            >
                              Estado actual
                            </h5>
                            <dl className="mt-2 grid gap-2 text-xs text-text-main sm:grid-cols-3">
                              <div>
                                <dt className="font-semibold text-text-muted">Reporte</dt>
                                <dd>#{reporteSeleccionado.id}</dd>
                              </div>
                              <div>
                                <dt className="font-semibold text-text-muted">Estado</dt>
                                <dd>{reporteSeleccionado.estado}</dd>
                              </div>
                              <div>
                                <dt className="font-semibold text-text-muted">Disponibilidad</dt>
                                <dd>{reporteSeleccionado.activo ? 'Activo' : 'Archivado'}</dd>
                              </div>
                            </dl>
                          </div>
                        </section>

                        {traza?.verificacion_devolucion && (
                          <section
                            className="relative pl-7"
                            aria-labelledby="verificacion-devolucion-title"
                          >
                            <span
                              className="absolute left-0 top-1.5 size-3.5 rounded-full border-2 border-paper bg-success ring-1 ring-border-ui"
                              aria-hidden="true"
                            />
                            <div className="rounded-btn border border-success/30 bg-success-soft p-3 text-xs">
                              <h5
                                id="verificacion-devolucion-title"
                                className="flex items-center gap-1.5 font-bold text-success"
                              >
                                <CheckCircle className="h-4 w-4" />
                                Verificación de la devolución
                              </h5>
                              <dl className="mt-2 space-y-1.5 text-text-main">
                                <div>
                                  <dt className="inline font-semibold">Receptor: </dt>
                                  <dd className="inline">
                                    {traza.verificacion_devolucion.nombre_receptor}
                                  </dd>
                                </div>
                                <div>
                                  <dt className="inline font-semibold">
                                    Descripción del comprobante o verificación:{' '}
                                  </dt>
                                  <dd className="inline">
                                    {traza.verificacion_devolucion.referencia_comprobante}
                                  </dd>
                                </div>
                                {traza.verificacion_devolucion.observacion !== null &&
                                  traza.verificacion_devolucion.observacion !== undefined && (
                                    <div>
                                      <dt className="inline font-semibold">Observación: </dt>
                                      <dd className="inline">
                                        {traza.verificacion_devolucion.observacion}
                                      </dd>
                                    </div>
                                  )}
                                {traza.verificacion_devolucion.usuario_id !== null &&
                                  traza.verificacion_devolucion.usuario_id !== undefined && (
                                    <div>
                                      <dt className="inline font-semibold">
                                        ID Usuario Estudiante:{' '}
                                      </dt>
                                      <dd className="inline">
                                        {traza.verificacion_devolucion.usuario_id}
                                      </dd>
                                    </div>
                                  )}
                              </dl>
                            </div>
                          </section>
                        )}

                        {traza?.enlace_cierre && (
                          <section className="relative pl-7" aria-labelledby="cierre-traza-title">
                            <span
                              className="absolute left-0 top-1.5 size-3.5 rounded-full border-2 border-paper bg-info ring-1 ring-border-ui"
                              aria-hidden="true"
                            />
                            <div className="rounded-btn border border-info/30 bg-info-soft p-3 text-xs">
                              <h5
                                id="cierre-traza-title"
                                className="flex items-center gap-1.5 font-bold text-info"
                              >
                                <ArrowRightCircle className="h-4 w-4" />
                                Reporte perdido cerrado
                              </h5>
                              <p className="mt-2 text-text-main">
                                <strong>Objeto asociado al cierre:</strong> Reporte #
                                {traza.enlace_cierre.reporte_encontrado_id}
                              </p>
                              {traza.enlace_cierre.entrega_original && (
                                <div className="mt-3 border-t border-info/20 pt-3">
                                  <p className="font-bold text-info">
                                    Información de la entrega
                                  </p>
                                  <dl className="mt-2 space-y-1.5 text-text-main">
                                    <div>
                                      <dt className="inline font-semibold">Receptor: </dt>
                                      <dd className="inline">
                                        {traza.enlace_cierre.entrega_original.nombre_receptor}
                                      </dd>
                                    </div>
                                    <div>
                                      <dt className="inline font-semibold">Comprobante: </dt>
                                      <dd className="inline">
                                        {
                                          traza.enlace_cierre.entrega_original
                                            .referencia_comprobante
                                        }
                                      </dd>
                                    </div>
                                    {traza.enlace_cierre.entrega_original.observacion !== null &&
                                      traza.enlace_cierre.entrega_original.observacion !==
                                        undefined && (
                                        <div>
                                          <dt className="inline font-semibold">Observación: </dt>
                                          <dd className="inline">
                                            {
                                              traza.enlace_cierre.entrega_original
                                                .observacion
                                            }
                                          </dd>
                                        </div>
                                      )}
                                    {traza.enlace_cierre.entrega_original.usuario_id !== null &&
                                      traza.enlace_cierre.entrega_original.usuario_id !==
                                        undefined && (
                                        <div>
                                          <dt className="inline font-semibold">
                                            ID Usuario Estudiante:{' '}
                                          </dt>
                                          <dd className="inline">
                                            {
                                              traza.enlace_cierre.entrega_original
                                                .usuario_id
                                            }
                                          </dd>
                                        </div>
                                      )}
                                  </dl>
                                </div>
                              )}
                            </div>
                          </section>
                        )}

                        {traza?.nota_cierre_historico !== null &&
                          traza?.nota_cierre_historico !== undefined && (
                            <section
                              className="relative pl-7"
                              aria-labelledby="cierre-historico-title"
                            >
                              <span
                                className="absolute left-0 top-1.5 size-3.5 rounded-full border-2 border-paper bg-text-muted ring-1 ring-border-ui"
                                aria-hidden="true"
                              />
                              <div className="rounded-btn border border-border-ui bg-page p-3 text-xs">
                                <h5
                                  id="cierre-historico-title"
                                  className="font-bold text-text-main"
                                >
                                  Información del cierre anterior
                                </h5>
                                <p className="mt-1.5 whitespace-pre-wrap break-words text-text-muted">
                                  {traza.nota_cierre_historico}
                                </p>
                              </div>
                            </section>
                          )}

                        <section
                          className="relative pl-7"
                          aria-labelledby="historial-operaciones-title"
                        >
                          <span
                            className="absolute left-0 top-1.5 size-3.5 rounded-full border-2 border-paper bg-brand ring-1 ring-border-ui"
                            aria-hidden="true"
                          />
                          <div>
                            <h5
                              id="historial-operaciones-title"
                              className="text-xs font-bold text-text-main"
                            >
                              Historial de operaciones
                            </h5>

                            {traza?.historial && traza.historial.length > 0 ? (
                              <ol className="mt-2 space-y-2" aria-label="Operaciones en orden de origen">
                                {traza.historial.map((item) => {
                                  const actor = obtenerPresentacionActorTraza(item);
                                  const tieneAnterior = item.valor_anterior !== null;
                                  const tieneNuevo = item.valor_nuevo !== null;

                                  return (
                                    <li
                                      key={item.id}
                                      className="rounded-btn border border-border-ui bg-paper p-3 text-xs"
                                    >
                                      <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
                                        <div>
                                          <p className="font-bold text-text-main">
                                            {formatearAccionTraza(item.accion)}
                                          </p>
                                          <p className="mt-0.5 text-[11px] text-text-muted">
                                            Evento #{item.id}
                                          </p>
                                        </div>
                                        <p className="flex items-center gap-1.5 text-[11px] text-text-muted">
                                          <Calendar className="h-3.5 w-3.5 shrink-0" />
                                          <span className="font-semibold">Fecha:</span>
                                          <time>{item.fecha}</time>
                                        </p>
                                      </div>

                                      <div className="mt-3 border-t border-border-ui pt-2">
                                        <p className="font-semibold text-text-main">
                                          Responsable: {actor.principal}
                                        </p>
                                        {actor.detalles.length > 0 && (
                                          <p className="mt-0.5 text-[11px] text-text-muted">
                                            {actor.detalles.join(' · ')}
                                          </p>
                                        )}
                                      </div>

                                      {(tieneAnterior || tieneNuevo) && (
                                        <dl className="mt-3 grid gap-2 border-t border-border-ui pt-2 sm:grid-cols-[1fr_auto_1fr] sm:items-center">
                                          {tieneAnterior && (
                                            <div>
                                              <dt className="text-[11px] font-semibold text-text-muted">
                                                Valor anterior
                                              </dt>
                                              <dd className="mt-0.5 break-words text-text-main">
                                                {presentarValorTraza(item.valor_anterior)}
                                              </dd>
                                            </div>
                                          )}
                                          {tieneAnterior && tieneNuevo && (
                                            <span
                                              className="hidden text-text-muted sm:block"
                                              aria-hidden="true"
                                            >
                                              →
                                            </span>
                                          )}
                                          {tieneNuevo && (
                                            <div className={tieneAnterior ? '' : 'sm:col-start-1'}>
                                              <dt className="text-[11px] font-semibold text-text-muted">
                                                Valor nuevo
                                              </dt>
                                              <dd className="mt-0.5 break-words text-text-main">
                                                {presentarValorTraza(item.valor_nuevo)}
                                              </dd>
                                            </div>
                                          )}
                                        </dl>
                                      )}
                                    </li>
                                  );
                                })}
                              </ol>
                            ) : !cargandoTraza && !errorTraza ? (
                              <p className="mt-2 rounded-btn border border-dashed border-border-ui bg-page p-3 text-xs text-text-muted">
                                No hay registros de historial adicionales para este reporte.
                              </p>
                            ) : null}
                          </div>
                        </section>
                      </div>
                    </div>
                  </section>

                  <div className="pt-4 border-t border-border-ui flex justify-end">
                    <button
                      type="button"
                      onClick={cerrarDetalle}
                      className="px-4 py-2 bg-page hover:bg-border-ui/40 border border-border-ui text-text-main rounded-btn text-sm font-semibold transition-colors cursor-pointer"
                    >
                      Cerrar
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </CapaModal>
      )}

      {confirmacionArchivo && (
        <ModalConfirmacionArchivo
          reporte={confirmacionArchivo.reporte}
          accion={confirmacionArchivo.accion}
          enviando={operandoId === confirmacionArchivo.reporte.id}
          onConfirmar={() => (
            confirmacionArchivo.accion === 'archivar'
              ? handleArchivar(confirmacionArchivo.reporte.id)
              : handleReactivar(confirmacionArchivo.reporte.id)
          )}
          onCancelar={cerrarConfirmacionArchivo}
        />
      )}
    </div>
  );
};

export default ObjectsView;
