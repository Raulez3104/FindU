import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  ArrowLeft,
  CheckCircle,
  Archive,
  Gift,
  Loader2,
  MapPin,
  Package,
  RotateCcw,
  Shield,
  UserRound,
} from 'lucide-react';
import {
  buscarReceptoresSugeridos,
  archivarReporte,
  cerrarReportePerdido,
  devolverReporte,
  donarReporte,
  obtenerCandidatosDevolucion,
  obtenerCandidatosCierre,
  obtenerReportePorId,
  obtenerTrazaReporte,
  recepcionarReporte,
  reactivarReporte,
} from '../services/reportService';
import { listarReclamosDeReporte } from '../services/reclamoService';
import { ErrorApi, obtenerBaseUrl } from '../services/api';
import { restaurarSesion } from '../services/authService';
import FormularioReporteAdministrativo from './FormularioReporteAdministrativo';
import TrazaReporteCard from './TrazaReporteCard';
import type {
  CandidatoDevolucionReporte,
  CandidatoCierreReporte,
  DatosDevolucionReporte,
  ReclamoPorReporte,
  Reporte,
  RespuestaTrazaReporte,
  ReceptorSugerido,
} from '../types/api';

function resolverImagen(imagen: string | null) {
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
  const ruta = imagen.startsWith('/uploads/') ? imagen : `/uploads/${imagen.replace(/^\/+/, '')}`;
  return `${obtenerBaseUrl()}${ruta}`;
}

function esElegible(reporte: Reporte) {
  return reporte.tipo_reporte === 'encontrado' &&
    reporte.estado === 'En servicios' &&
    reporte.activo &&
    reporte.visibilidad === 'activo';
}

function esAbortError(error: unknown) {
  return error instanceof Error && error.name === 'AbortError';
}

function normalizarBusquedaCandidato(valor: string): string {
  return valor.trim().replace(/^#(?=\d)/, '');
}

function puedeBuscarCandidato(valor: string): boolean {
  const normalizado = normalizarBusquedaCandidato(valor);
  return /^\d+$/.test(normalizado) ? normalizado.length >= 1 : normalizado.length >= 2;
}

const claseCampo =
  'mt-1 min-h-11 w-full rounded-xl border border-text-muted/60 bg-paper px-3 py-2.5 text-base text-text-main outline-none placeholder:text-text-muted hover:border-brand/60 focus:border-brand focus:ring-2 focus:ring-brand/25 disabled:cursor-not-allowed disabled:bg-page disabled:opacity-60 sm:text-sm';
const claseArea =
  'mt-1 min-h-20 w-full rounded-xl border border-text-muted/60 bg-paper p-3 text-base text-text-main outline-none placeholder:text-text-muted hover:border-brand/60 focus:border-brand focus:ring-2 focus:ring-brand/25 disabled:cursor-not-allowed disabled:bg-page disabled:opacity-60 sm:text-sm';

type PasoEntrega = 'preparacion' | 'resumen';

interface ResumenEntrega {
  readonly payload: DatosDevolucionReporte;
  readonly reporteId: number;
  readonly reporteTitulo: string;
  readonly contraparte: CandidatoDevolucionReporte | null;
  readonly reclamo: ReclamoPorReporte | null;
  readonly nombreReceptor: string;
  readonly referenciaComprobante: string;
  readonly observacion: string;
  readonly usuarioId: number | null;
  readonly motivoSinContraparte: string;
}

const DetalleReporteView: React.FC = () => {
  const { id } = useParams<{ id: string }>();
  const location = useLocation();
  const navigate = useNavigate();
  const sesion = useMemo(() => restaurarSesion(Date.now()), []);
  const puedeMutar = sesion?.administrador.rol === 'admin' || sesion?.administrador.rol === 'personal_servicios';
  const esAdmin = sesion?.administrador.rol === 'admin';
  const esSuperadmin = sesion?.administrador.rol === 'superadmin';
  const reporteId = Number(id);
  const [reporte, setReporte] = useState<Reporte | null>(null);
  const [traza, setTraza] = useState<RespuestaTrazaReporte | null>(null);
  const [reclamos, setReclamos] = useState<readonly ReclamoPorReporte[]>([]);
  const [cargando, setCargando] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [trazaContraparte, setTrazaContraparte] = useState<RespuestaTrazaReporte | null>(null);
  const [cargandoTrazaContraparte, setCargandoTrazaContraparte] = useState(false);
  const [errorTrazaContraparte, setErrorTrazaContraparte] = useState<string | null>(null);
  const [nombre, setNombre] = useState('');
  const [comprobante, setComprobante] = useState('');
  const [observacion, setObservacion] = useState('');
  const [reclamoId, setReclamoId] = useState<number | null>(null);
  const [usuarioId, setUsuarioId] = useState<number | null>(null);
  const [receptorSeleccionado, setReceptorSeleccionado] = useState<ReceptorSugerido | null>(null);
  const [sugerencias, setSugerencias] = useState<readonly ReceptorSugerido[]>([]);
  const [busquedaReceptor, setBusquedaReceptor] = useState('');
  const [indiceSugerencia, setIndiceSugerencia] = useState(-1);
  const [candidatos, setCandidatos] = useState<readonly CandidatoDevolucionReporte[]>([]);
  const [cursorCandidatos, setCursorCandidatos] = useState<number | null>(null);
  const [cursorSolicitado, setCursorSolicitado] = useState<number | null>(null);
  const [busquedaCandidato, setBusquedaCandidato] = useState('');
  const [perdidoId, setPerdidoId] = useState<number | null>(null);
  const [sinContraparte, setSinContraparte] = useState(false);
  const [motivo, setMotivo] = useState('');
  const [cargandoCandidatos, setCargandoCandidatos] = useState(false);
  const [errorCandidatos, setErrorCandidatos] = useState<string | null>(null);
  const [imagenesCandidatosFallidas, setImagenesCandidatosFallidas] = useState<ReadonlySet<number>>(
    () => new Set(),
  );
  const [cargandoSugerencias, setCargandoSugerencias] = useState(false);
  const [enviando, setEnviando] = useState(false);
  const [imagenFallida, setImagenFallida] = useState(false);
  const [operacion, setOperacion] = useState<'recepcion' | 'donacion' | 'archivo' | 'reactivacion' | 'cierre' | null>(null);
  const [mostrarEdicion, setMostrarEdicion] = useState(false);
  const [mensajeAccion, setMensajeAccion] = useState<string | null>(null);
  const [errorAccion, setErrorAccion] = useState<string | null>(null);
  const [mostrarEnlacePosterior, setMostrarEnlacePosterior] = useState(false);
  const [candidatosCierre, setCandidatosCierre] = useState<readonly CandidatoCierreReporte[]>([]);
  const [candidatoCierreId, setCandidatoCierreId] = useState<number | null>(null);
  const [busquedaCierre, setBusquedaCierre] = useState('');
  const [cargandoCierre, setCargandoCierre] = useState(false);
  const [imagenesCierreFallidas, setImagenesCierreFallidas] = useState<ReadonlySet<number>>(
    () => new Set(),
  );
  const [mensaje, setMensaje] = useState<string | null>(null);
  const [errorOperacion, setErrorOperacion] = useState<string | null>(null);
  const [pasoEntrega, setPasoEntrega] = useState<PasoEntrega>('preparacion');
  const [resumenEntrega, setResumenEntrega] = useState<ResumenEntrega | null>(null);
  const confirmandoEntregaRef = useRef(false);
  const versionBusqueda = useRef(0);
  const versionCandidatos = useRef(0);
  const versionCierre = useRef(0);
  const versionTrazaContraparte = useRef(0);

  useEffect(() => {
    if (!Number.isSafeInteger(reporteId) || reporteId <= 0) {
      setError('El identificador del reporte no es válido.');
      setCargando(false);
      return;
    }
    let activo = true;
    setCargando(true);
    void Promise.all([
      obtenerReportePorId(reporteId),
      obtenerTrazaReporte(reporteId),
      listarReclamosDeReporte(reporteId),
    ]).then(([reporteCargado, trazaCargada, reclamosCargados]) => {
      if (!activo) return;
      setReporte(reporteCargado);
      setImagenFallida(false);
      setTraza(trazaCargada);
      setReclamos(reclamosCargados);
      const reclamoSolicitado = new URLSearchParams(location.search).get('reclamoId');
      const reclamoInicial = reclamosCargados.find((item) => String(item.id) === reclamoSolicitado);
      if (reclamoInicial) {
        setReclamoId(reclamoInicial.id);
        setUsuarioId(Number(reclamoInicial.reclamante.id));
        setNombre(reclamoInicial.reclamante.nombre);
      }
    }).catch((fallo) => {
      if (!activo) return;
      setError(fallo instanceof ErrorApi ? fallo.message : 'No fue posible cargar el detalle.');
    }).finally(() => {
      if (activo) setCargando(false);
    });
    return () => {
      activo = false;
    };
  }, [location.search, reporteId]);

  useEffect(() => {
    const encontradoId = traza?.enlace_cierre?.reporte_encontrado_id ?? null;
    const version = ++versionTrazaContraparte.current;
    if (
      !reporte ||
      reporte.tipo_reporte !== 'perdido' ||
      encontradoId === null ||
      encontradoId <= 0 ||
      encontradoId === reporte.id
    ) {
      setTrazaContraparte(null);
      setCargandoTrazaContraparte(false);
      setErrorTrazaContraparte(null);
      return;
    }
    const controlador = new AbortController();
    setCargandoTrazaContraparte(true);
    setErrorTrazaContraparte(null);
    void obtenerTrazaReporte(encontradoId, undefined, controlador.signal)
      .then((respuesta) => {
        if (version === versionTrazaContraparte.current) setTrazaContraparte(respuesta);
      })
      .catch((fallo) => {
        if (version === versionTrazaContraparte.current && !esAbortError(fallo)) {
          setTrazaContraparte(null);
          setErrorTrazaContraparte('Información histórica no disponible.');
        }
      })
      .finally(() => {
        if (version === versionTrazaContraparte.current) setCargandoTrazaContraparte(false);
      });
    return () => controlador.abort();
  }, [reporte, traza]);

  useEffect(() => {
    if (!reporte || !puedeMutar || !esElegible(reporte) || reclamoId !== null || busquedaReceptor.trim().length < 2) {
      setSugerencias([]);
      setCargandoSugerencias(false);
      return;
    }
    const controlador = new AbortController();
    const version = ++versionBusqueda.current;
    setCargandoSugerencias(true);
    const temporizador = window.setTimeout(() => {
      void buscarReceptoresSugeridos(reporte.id, busquedaReceptor.trim(), 10, undefined, controlador.signal)
        .then((respuesta) => {
          if (version === versionBusqueda.current) {
            setSugerencias(respuesta.receptores);
            setIndiceSugerencia(-1);
          }
        })
        .catch((fallo) => {
          if (!esAbortError(fallo)) setErrorOperacion(fallo instanceof Error ? fallo.message : 'No fue posible buscar receptores.');
        })
        .finally(() => {
          if (version === versionBusqueda.current) setCargandoSugerencias(false);
        });
    }, 250);
    return () => {
      window.clearTimeout(temporizador);
      controlador.abort();
    };
  }, [busquedaReceptor, puedeMutar, reclamoId, reporte]);

  useEffect(() => {
    const termino = normalizarBusquedaCandidato(busquedaCandidato);
    const version = ++versionCandidatos.current;
    if (
      !reporte ||
      !puedeMutar ||
      !esElegible(reporte) ||
      sinContraparte ||
      !puedeBuscarCandidato(busquedaCandidato)
    ) {
      setCargandoCandidatos(false);
      setCandidatos([]);
      setCursorCandidatos(null);
      setErrorCandidatos(null);
      return;
    }
    const controlador = new AbortController();
    setCargandoCandidatos(true);
    const temporizador = window.setTimeout(() => {
      void obtenerCandidatosDevolucion(reporte.id, {
        q: termino,
        reclamoId: reclamoId ?? undefined,
        limite: 20,
        cursorId: cursorSolicitado ?? undefined,
      }, undefined, controlador.signal)
      .then((respuesta) => {
        if (version !== versionCandidatos.current) return;
        setCandidatos((anteriores) => cursorSolicitado === null
          ? respuesta.candidatos
          : [...anteriores, ...respuesta.candidatos]);
        setCursorCandidatos(respuesta.siguiente_cursor?.id ?? null);
      })
      .catch((fallo) => {
        if (version === versionCandidatos.current && !esAbortError(fallo)) {
          setErrorCandidatos(fallo instanceof Error ? fallo.message : 'No fue posible cargar candidatos.');
        }
      })
      .finally(() => {
        if (version === versionCandidatos.current) setCargandoCandidatos(false);
      });
    }, 250);
    return () => {
      window.clearTimeout(temporizador);
      controlador.abort();
    };
  }, [busquedaCandidato, cursorSolicitado, puedeMutar, reclamoId, reporte, sinContraparte]);

  const invalidarResumenEntrega = () => {
    setPasoEntrega('preparacion');
    setResumenEntrega(null);
  };

  const seleccionarReclamo = (valor: string) => {
    invalidarResumenEntrega();
    const seleccionado = reclamos.find((item) => String(item.id) === valor);
    setReclamoId(seleccionado?.id ?? null);
    setUsuarioId(seleccionado ? Number(seleccionado.reclamante.id) : null);
    setReceptorSeleccionado(null);
    setBusquedaReceptor('');
    setCandidatos([]);
    setCursorCandidatos(null);
    setCursorSolicitado(null);
    setPerdidoId(null);
    setImagenesCandidatosFallidas(new Set());
    setErrorCandidatos(null);
    if (seleccionado) setNombre(seleccionado.reclamante.nombre);
  };

  const cambiarNombre = (valor: string) => {
    invalidarResumenEntrega();
    setNombre(valor);
    setIndiceSugerencia(-1);
    if (reclamoId === null) {
      setBusquedaReceptor(valor);
    }
    if (receptorSeleccionado) {
      setReceptorSeleccionado(null);
      setUsuarioId(null);
    }
  };

  const seleccionarReceptor = (receptor: ReceptorSugerido) => {
    invalidarResumenEntrega();
    setNombre(receptor.nombre);
    setUsuarioId(receptor.id);
    setReceptorSeleccionado(receptor);
    setBusquedaReceptor('');
    setSugerencias([]);
    setIndiceSugerencia(-1);
  };

  const manejarTecladoReceptor = (evento: React.KeyboardEvent<HTMLInputElement>) => {
    if (evento.key === 'Escape') {
      setSugerencias([]);
      setIndiceSugerencia(-1);
      return;
    }
    if (reclamoId !== null || sugerencias.length === 0) return;
    if (evento.key === 'ArrowDown') {
      evento.preventDefault();
      setIndiceSugerencia((actual) => Math.min(actual + 1, sugerencias.length - 1));
    } else if (evento.key === 'ArrowUp') {
      evento.preventDefault();
      setIndiceSugerencia((actual) => Math.max(actual - 1, 0));
    } else if (evento.key === 'Enter' && indiceSugerencia >= 0) {
      evento.preventDefault();
      seleccionarReceptor(sugerencias[indiceSugerencia]);
    }
  };

  const cambiarBusquedaCandidato = (valor: string) => {
    invalidarResumenEntrega();
    setBusquedaCandidato(valor);
    setCursorSolicitado(null);
    setCandidatos([]);
    setCursorCandidatos(null);
    setPerdidoId(null);
    setImagenesCandidatosFallidas(new Set());
    setErrorCandidatos(null);
    setErrorOperacion(null);
  };

  const marcarImagenCandidatoFallida = (id: number) => {
    setImagenesCandidatosFallidas((anteriores) => {
      const siguiente = new Set(anteriores);
      siguiente.add(id);
      return siguiente;
    });
  };

  const marcarImagenCierreFallida = (id: number) => {
    setImagenesCierreFallidas((anteriores) => {
      const siguiente = new Set(anteriores);
      siguiente.add(id);
      return siguiente;
    });
  };

  const construirPayloadEntrega = (): DatosDevolucionReporte | null => {
    if (!nombre.trim() || !comprobante.trim()) return null;
    if (!sinContraparte && perdidoId === null) return null;
    if (sinContraparte && !motivo.trim()) return null;
    return {
      nombre_receptor: nombre.trim(),
      referencia_comprobante: comprobante.trim(),
      observacion: observacion.trim() || undefined,
      usuario_id: usuarioId ?? undefined,
      reclamo_id: reclamoId,
      ...(sinContraparte
        ? { sin_contraparte: true, motivo_sin_contraparte: motivo.trim() }
        : { reporte_perdido_id: perdidoId as number }),
    };
  };

  const revisarEntrega = () => {
    if (!reporte || enviando) return;
    setErrorOperacion(null);
    const payload = construirPayloadEntrega();
    const contraparte = perdidoId === null
      ? null
      : candidatos.find((candidato) => candidato.id === perdidoId) ?? null;
    if (!payload || (!sinContraparte && !contraparte)) {
      setErrorOperacion('Completa los datos de entrega y selecciona una contraparte o un motivo.');
      return;
    }
    const reclamo = reclamoId === null
      ? null
      : reclamos.find((item) => item.id === reclamoId) ?? null;
    setResumenEntrega({
      payload,
      reporteId: reporte.id,
      reporteTitulo: reporte.titulo,
      contraparte,
      reclamo,
      nombreReceptor: nombre.trim(),
      referenciaComprobante: comprobante.trim(),
      observacion: observacion.trim(),
      usuarioId,
      motivoSinContraparte: motivo.trim(),
    });
    setPasoEntrega('resumen');
  };

  const confirmarEntrega = async () => {
    if (!reporte || !resumenEntrega || pasoEntrega !== 'resumen' || confirmandoEntregaRef.current) return;
    confirmandoEntregaRef.current = true;
    setEnviando(true);
    try {
      const respuesta = await devolverReporte(reporte.id, resumenEntrega.payload);
      setErrorOperacion(null);
      try {
        await refrescarDetalle();
        setMensajeAccion(
          respuesta.cambiado
            ? 'Entrega confirmada. El reporte y la contraparte fueron actualizados.'
            : 'El servidor confirmó que la entrega ya estaba registrada.',
        );
      } catch {
        setMensajeAccion('Entrega confirmada por el servidor. Recarga el detalle para ver el estado actualizado; no repitas la confirmación.');
      }
      setMensaje(null);
      setResumenEntrega(null);
      setPasoEntrega('preparacion');
    } catch (fallo) {
      setErrorOperacion(fallo instanceof Error ? fallo.message : 'No fue posible confirmar la devolución.');
    } finally {
      setEnviando(false);
      confirmandoEntregaRef.current = false;
    }
  };

  const refrescarDetalle = async () => {
    if (!reporte) return;
    const [detalle, historial, reclamosActualizados] = await Promise.all([
      obtenerReportePorId(reporte.id),
      obtenerTrazaReporte(reporte.id),
      listarReclamosDeReporte(reporte.id),
    ]);
    setReporte(detalle);
    setTraza(historial);
    setReclamos(reclamosActualizados);
  };

  const ejecutarOperacion = async (
    accion: Exclude<typeof operacion, 'cierre' | null>,
    fn: () => Promise<{ readonly cambiado: boolean }>,
    confirmado: string,
  ) => {
    if (!reporte || operacion) return;
    setOperacion(accion);
    setMensajeAccion(null);
    setErrorAccion(null);
    try {
      const respuesta = await fn();
      await refrescarDetalle();
      setMensajeAccion(respuesta.cambiado ? confirmado : 'El servidor confirmó que no hubo cambios.');
    } catch (fallo) {
      setErrorAccion(fallo instanceof Error ? fallo.message : 'No fue posible completar la operación.');
    } finally {
      setOperacion(null);
    }
  };

  const confirmarRecepcion = () => {
    if (!reporte) return;
    if (!window.confirm('¿Confirmas la recepción institucional de este reporte?')) return;
    void ejecutarOperacion(
      'recepcion',
      () => recepcionarReporte(reporte.id),
      'Recepción confirmada. El detalle fue actualizado.',
    );
  };

  const confirmarDonacion = () => {
    if (!reporte) return;
    if (!window.confirm('¿Confirmas asignar este reporte a donación institucional?')) return;
    void ejecutarOperacion(
      'donacion',
      () => donarReporte(reporte.id),
      'Donación confirmada. El detalle fue actualizado.',
    );
  };

  const confirmarArchivo = () => {
    if (!reporte) return;
    if (!window.confirm('¿Confirmas archivar este reporte?')) return;
    void ejecutarOperacion(
      'archivo',
      () => archivarReporte(reporte.id),
      'Archivo confirmado. El estado operativo se conserva.',
    );
  };

  const confirmarReactivacion = () => {
    if (!reporte) return;
    if (!window.confirm('¿Confirmas desarchivar este reporte?')) return;
    void ejecutarOperacion(
      'reactivacion',
      () => reactivarReporte(reporte.id),
      'Desarchivo confirmado. El detalle fue actualizado.',
    );
  };

  const confirmarEnlacePosterior = async () => {
    if (!reporte || candidatoCierreId === null || operacion) return;
    if (!window.confirm('¿Confirmas enlazar este reporte perdido con el hallazgo devuelto seleccionado?')) return;
    setOperacion('cierre');
    setMensajeAccion(null);
    setErrorAccion(null);
    try {
      const respuesta = await cerrarReportePerdido(reporte.id, { reporte_encontrado_id: candidatoCierreId });
      await refrescarDetalle();
      setMensajeAccion(respuesta.cambiado ? 'Enlace posterior confirmado.' : 'El servidor confirmó que el enlace ya existía.');
      setMostrarEnlacePosterior(false);
      setCandidatoCierreId(null);
    } catch (fallo) {
      setErrorAccion(fallo instanceof Error ? fallo.message : 'No fue posible completar el enlace posterior.');
    } finally {
      setOperacion(null);
    }
  };

  const alternarEnlacePosterior = () => {
    if (mostrarEnlacePosterior) {
      setMostrarEnlacePosterior(false);
      return;
    }
    setBusquedaCierre('');
    setCandidatosCierre([]);
    setCandidatoCierreId(null);
    setImagenesCierreFallidas(new Set());
    setErrorAccion(null);
    setMostrarEnlacePosterior(true);
  };

  useEffect(() => {
    const termino = normalizarBusquedaCandidato(busquedaCierre);
    const version = ++versionCierre.current;
    if (
      !mostrarEnlacePosterior ||
      !reporte ||
      reporte.tipo_reporte !== 'perdido' ||
      !puedeMutar ||
      !puedeBuscarCandidato(busquedaCierre)
    ) {
      setCandidatosCierre([]);
      setCargandoCierre(false);
      return;
    }
    const controlador = new AbortController();
    setCargandoCierre(true);
    const temporizador = window.setTimeout(() => {
      void obtenerCandidatosCierre(reporte.id, termino, undefined, controlador.signal)
        .then((resultado) => {
          if (version === versionCierre.current) setCandidatosCierre(resultado);
        })
        .catch((fallo) => {
          if (version === versionCierre.current && !esAbortError(fallo)) {
            setErrorAccion(fallo instanceof Error ? fallo.message : 'No fue posible cargar enlaces disponibles.');
          }
        })
        .finally(() => {
          if (version === versionCierre.current) setCargandoCierre(false);
        });
    }, 250);
    return () => {
      window.clearTimeout(temporizador);
      controlador.abort();
    };
  }, [busquedaCierre, mostrarEnlacePosterior, puedeMutar, reporte]);

  if (cargando) return <div className="rounded-card border border-border-ui bg-paper p-10 text-center text-text-main">Cargando detalle…</div>;
  if (error || !reporte) {
    return (
      <section className="space-y-4 text-text-main">
        <button type="button" onClick={() => navigate(-1)} className="min-h-11 cursor-pointer rounded-full border border-ink bg-paper px-4 font-bold text-ink hover:bg-page focus-visible:outline-2 focus-visible:outline-brand">Volver</button>
        <div role="alert" className="rounded-card border border-red-200 bg-red-50 p-5 text-red-900">{error ?? 'Reporte no encontrado.'}</div>
      </section>
    );
  }

  const imagen = imagenFallida ? null : resolverImagen(reporte.imagen);
  const mostrarProcedimiento = puedeMutar && esElegible(reporte);
  const volver = () => {
    const retorno = (location.state as { returnTo?: string } | null)?.returnTo;
    navigate(retorno ?? '/reportes');
  };

  return (
    <section aria-labelledby="titulo-detalle-reporte" className="space-y-6 text-text-main">
      <button type="button" onClick={volver} className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-ink bg-paper px-4 font-bold text-ink hover:bg-page focus-visible:outline-2 focus-visible:outline-brand">
        <ArrowLeft size={17} aria-hidden="true" /> Volver a reportes
      </button>
      <header className="rounded-panel bg-ink p-6 text-white">
        <p className="text-sm font-bold uppercase tracking-wide text-brand">Detalle administrativo</p>
        <h1 id="titulo-detalle-reporte" className="mt-1 min-w-0 break-words text-3xl font-extrabold">#{reporte.id} — {reporte.titulo}</h1>
        <p className="mt-2 text-sm text-white/75">{reporte.estado} · {reporte.visibilidad ?? (reporte.activo ? 'activo' : 'archivado')}</p>
      </header>

      <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(22rem,0.85fr)]">
        <div className="min-w-0 space-y-6">
          <article className="min-w-0 rounded-card border border-border-ui bg-paper p-5 text-text-main">
            <h2 className="text-xl font-extrabold text-text-main">Información completa</h2>
            {imagen ? (
              <img
                src={imagen}
                alt={`Fotografía del reporte: ${reporte.titulo}`}
                onError={() => setImagenFallida(true)}
                className="mt-4 max-h-72 w-full rounded-xl object-contain bg-page"
              />
            ) : (
              <div className="mt-4 flex min-h-32 items-center justify-center rounded-xl border border-border-ui bg-page text-text-muted" role="img" aria-label="No hay fotografía disponible para este reporte">
                <Package size={32} aria-hidden="true" />
                <span className="ml-2 text-sm">Sin fotografía disponible</span>
              </div>
            )}
            <dl className="mt-4 grid gap-3 sm:grid-cols-2 text-sm">
              <div className="min-w-0"><dt className="font-bold text-text-muted">Tipo</dt><dd className="break-words">{reporte.tipo_reporte}</dd></div>
              <div className="min-w-0"><dt className="font-bold text-text-muted">Categoría</dt><dd className="break-words">{reporte.categoria_nombre ?? 'No especificada'}</dd></div>
              <div className="min-w-0"><dt className="font-bold text-text-muted">Ubicación</dt><dd className="flex min-w-0 items-center gap-1 break-words"><MapPin size={15} />{reporte.ubicacion_nombre ?? reporte.ubicacion_otro ?? 'No especificada'} · {reporte.campus}</dd></div>
              <div className="min-w-0"><dt className="font-bold text-text-muted">Fecha</dt><dd className="break-words">{reporte.fecha}</dd></div>
              <div className="min-w-0 sm:col-span-2"><dt className="font-bold text-text-muted">Descripción</dt><dd className="whitespace-pre-wrap break-words">{reporte.descripcion}</dd></div>
            </dl>
          </article>
          <article className="min-w-0 rounded-card border border-border-ui bg-paper p-5 text-text-main">
            <h2 className="text-xl font-extrabold text-text-main">Reclamos</h2>
            {reclamos.length === 0 ? <p className="mt-3 text-sm text-text-muted">No hay reclamos pendientes o aprobados.</p> : (
              <ul className="mt-3 space-y-2">
                {reclamos.map((reclamo) => <li key={reclamo.id} className="flex min-w-0 flex-wrap items-center justify-between gap-2 rounded-xl bg-page p-3 text-sm"><span className="min-w-0 break-words">#{reclamo.id} · {reclamo.reclamante.nombre}</span><span className="font-bold">{reclamo.estado}</span></li>)}
              </ul>
            )}
          </article>
          <TrazaReporteCard
            reporte={reporte}
            traza={traza}
            trazaContraparte={trazaContraparte}
            cargandoTrazaContraparte={cargandoTrazaContraparte}
            errorTrazaContraparte={errorTrazaContraparte}
          />
        </div>

        {puedeMutar && (
          <article className="h-fit min-w-0 rounded-card border border-border-ui bg-paper p-5 text-text-main">
            <h2 className="text-xl font-extrabold">Acciones autorizadas</h2>
            {(mensajeAccion || errorAccion) && (
              <div role={errorAccion ? 'alert' : 'status'} className={`mt-3 rounded-xl p-3 text-sm ${errorAccion ? 'bg-red-50 text-red-900' : 'bg-green-50 text-green-900'}`}>
                {errorAccion ?? mensajeAccion}
              </div>
            )}
            <div className="mt-4 flex flex-wrap gap-2">
              {reporte.estado === 'Encontrado' && reporte.activo && reporte.visibilidad === 'activo' && (
                <button type="button" onClick={confirmarRecepcion} disabled={operacion !== null} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-brand px-4 font-bold text-ink disabled:opacity-50">
                  {operacion === 'recepcion' ? <Loader2 className="animate-spin" size={16} /> : <Shield size={16} />} Recepcionar en Servicios
                </button>
              )}
              {reporte.estado === 'En servicios' && reporte.activo && reporte.visibilidad === 'activo' && esAdmin && (
                <button type="button" onClick={confirmarDonacion} disabled={operacion !== null} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-info/30 bg-info-soft px-4 font-bold text-info disabled:opacity-50">
                  {operacion === 'donacion' ? <Loader2 className="animate-spin" size={16} /> : <Gift size={16} />} Asignar a donación
                </button>
              )}
              {reporte.activo && reporte.visibilidad !== 'desactivado' && reporte.estado !== 'Devuelto' && reporte.estado !== 'Donado' && (
                <button type="button" onClick={() => setMostrarEdicion((visible) => !visible)} disabled={operacion !== null} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-warning/30 bg-warning-soft px-4 font-bold text-warning disabled:opacity-50">
                  Editar reporte
                </button>
              )}
              {(reporte.activo || reporte.visibilidad === 'desactivado') && (
                <button type="button" onClick={confirmarArchivo} disabled={operacion !== null} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-border-ui bg-page px-4 font-bold text-text-main disabled:opacity-50">
                  {operacion === 'archivo' ? <Loader2 className="animate-spin" size={16} /> : <Archive size={16} />} Archivar
                </button>
              )}
              {reporte.visibilidad === 'archivado' && (
                <button type="button" onClick={confirmarReactivacion} disabled={operacion !== null} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-success/30 bg-success-soft px-4 font-bold text-success disabled:opacity-50">
                  {operacion === 'reactivacion' ? <Loader2 className="animate-spin" size={16} /> : <RotateCcw size={16} />} Desarchivar
                </button>
              )}
            </div>
            {mostrarEdicion && (
              <div className="mt-4 border-t border-border-ui pt-4">
                <FormularioReporteAdministrativo
                  reporteParaEditar={reporte}
                  onExito={() => {
                    setMostrarEdicion(false);
                    void refrescarDetalle();
                  }}
                  onCancelar={() => setMostrarEdicion(false)}
                />
              </div>
            )}
            {reporte.tipo_reporte === 'perdido' && reporte.estado === 'Perdido' && reporte.activo && reporte.visibilidad === 'activo' && (
              <div className="mt-5 border-t border-border-ui pt-4">
                <button type="button" onClick={alternarEnlacePosterior} disabled={operacion !== null} className="inline-flex min-h-11 items-center gap-2 rounded-full border border-info/30 bg-info-soft px-4 font-bold text-info disabled:opacity-50">
                  Enlazar hallazgo devuelto
                </button>
                {mostrarEnlacePosterior && (
                  <div className="mt-3 space-y-3">
                    <label className="block text-sm font-bold" htmlFor="busqueda-enlace-posterior">Buscar hallazgo por título o ID
                      <input id="busqueda-enlace-posterior" value={busquedaCierre} onChange={(evento) => {
                        setBusquedaCierre(evento.target.value);
                        setCandidatoCierreId(null);
                        setCandidatosCierre([]);
                        setErrorAccion(null);
                      }} className={claseCampo} placeholder="Escribe al menos 2 caracteres o un ID" />
                    </label>
                    {!puedeBuscarCandidato(busquedaCierre) && (
                      <p className="rounded-xl border border-border-ui bg-page p-3 text-sm text-text-muted">
                        Escribe al menos 2 caracteres o un ID para buscar hallazgos devueltos.
                      </p>
                    )}
                    {cargandoCierre && <p className="rounded-xl border border-border-ui bg-page p-3 text-sm text-text-muted">Buscando hallazgos devueltos…</p>}
                    {!cargandoCierre && puedeBuscarCandidato(busquedaCierre) && candidatosCierre.length === 0 && !errorAccion && (
                      <p className="rounded-xl border border-border-ui bg-page p-3 text-sm text-text-muted">No se encontraron hallazgos devueltos.</p>
                    )}
                    {!cargandoCierre && candidatosCierre.length > 0 && (
                      <div className="space-y-2" aria-label="Hallazgos devueltos encontrados">
                        {candidatosCierre.map((candidato) => {
                          const noSeleccionable = candidato.usado;
                          const seleccionado = candidatoCierreId === candidato.id;
                          const imagenCandidato = imagenesCierreFallidas.has(candidato.id)
                            ? null
                            : resolverImagen(candidato.imagen);
                          return (
                            <button
                              key={candidato.id}
                              type="button"
                              disabled={noSeleccionable || operacion !== null}
                              aria-disabled={noSeleccionable}
                              aria-pressed={seleccionado}
                              onClick={() => {
                                if (!noSeleccionable) setCandidatoCierreId(candidato.id);
                              }}
                              className={`flex min-h-11 w-full items-start gap-3 rounded-card border p-3 text-left focus-visible:outline-2 focus-visible:outline-brand ${noSeleccionable
                                ? 'cursor-not-allowed border-border-ui bg-page opacity-60'
                                : seleccionado
                                  ? 'cursor-pointer border-brand bg-brand-soft text-text-main'
                                  : 'cursor-pointer border-border-ui bg-paper text-text-main hover:border-brand/60 hover:bg-brand-soft'
                                }`}
                            >
                              {imagenCandidato ? (
                                <img
                                  src={imagenCandidato}
                                  alt={`Fotografía del hallazgo devuelto #${candidato.id}`}
                                  onError={() => marcarImagenCierreFallida(candidato.id)}
                                  className="h-14 w-14 shrink-0 rounded-btn border border-border-ui bg-page object-cover"
                                />
                              ) : (
                                <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-btn border border-border-ui bg-page text-text-muted" role="img" aria-label={`Sin fotografía del hallazgo devuelto #${candidato.id}`}>
                                  <Package size={22} aria-hidden="true" />
                                </span>
                              )}
                              <span className="min-w-0 flex-1 break-words">
                                <span className="flex flex-wrap items-center gap-2">
                                  <span className="font-mono text-xs text-text-muted">#{candidato.id}</span>
                                  <span className="font-bold text-text-main">{candidato.titulo}</span>
                                  <span className="rounded-full border border-success/30 bg-success-soft px-2 py-0.5 text-xs font-bold text-success">{candidato.estado}</span>
                                  {candidato.archivado && <span className="rounded-full border border-border-ui bg-page px-2 py-0.5 text-xs font-bold text-text-muted">Archivado</span>}
                                  {candidato.usado && <span className="rounded-full border border-danger/30 bg-danger-soft px-2 py-0.5 text-xs font-bold text-danger">Ya enlazado</span>}
                                </span>
                                <span className="mt-2 grid gap-x-3 gap-y-1 text-xs text-text-muted sm:grid-cols-2">
                                  <span>Campus: {candidato.campus}</span>
                                  <span>Fecha: {candidato.fecha}</span>
                                  <span className="sm:col-span-2">Ubicación: {candidato.ubicacion ?? 'Ubicación no especificada'}</span>
                                </span>
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                    {candidatoCierreId !== null && (
                      <p className="rounded-xl border border-brand/30 bg-brand-soft p-3 text-sm text-text-main">
                        Hallazgo seleccionado: #{candidatoCierreId} · {candidatosCierre.find((candidato) => candidato.id === candidatoCierreId)?.titulo ?? 'revisa la tarjeta seleccionada'}
                      </p>
                    )}
                    <button type="button" onClick={() => void confirmarEnlacePosterior()} disabled={operacion !== null || candidatoCierreId === null} className="inline-flex min-h-11 items-center gap-2 rounded-full bg-brand px-4 font-bold text-ink disabled:opacity-50">
                      {operacion === 'cierre' && <Loader2 className="animate-spin" size={16} />} Confirmar enlace posterior
                    </button>
                  </div>
                )}
              </div>
            )}
          </article>
        )}

        {mostrarProcedimiento && (
          <article className="h-fit min-w-0 rounded-card border border-brand/30 bg-brand-soft p-5 text-text-main">
            <p className="border-l-4 border-brand pl-2 text-sm font-bold uppercase tracking-wide text-text-main">Procedimiento</p>
            <h2 className="mt-1 text-2xl font-extrabold text-text-main">Confirmación única de entrega</h2>
            <p className="mt-2 text-sm text-text-muted">Verifica presencialmente los datos y confirma una sola vez. La cuenta seleccionada nunca se infiere por el nombre.</p>
            {mensaje && <div role="status" className="mt-4 rounded-xl bg-green-50 p-3 text-sm text-green-900"><CheckCircle className="mr-1 inline" size={16} />{mensaje}</div>}
            {errorOperacion && <div role="alert" className="mt-4 rounded-xl bg-red-50 p-3 text-sm text-red-900">{errorOperacion}</div>}
            {pasoEntrega === 'preparacion' ? (
            <div className="mt-5 space-y-4">
              <label className="block text-sm font-bold">Reclamo
                <span className="findu-select-control mt-1 block">
                  <select value={reclamoId ?? ''} onChange={(event) => seleccionarReclamo(event.target.value)} disabled={enviando} className="findu-select">
                    <option value="">Sin reclamo previo</option>
                    {reclamos.map((reclamo) => <option key={reclamo.id} value={reclamo.id}>#{reclamo.id} · {reclamo.reclamante.nombre} · {reclamo.estado}</option>)}
                  </select>
                </span>
              </label>
              <label className="block text-sm font-bold">Nombre del receptor *
                <input
                  role="combobox"
                  aria-controls="receptores-sugeridos"
                  aria-autocomplete="list"
                  aria-expanded={reclamoId === null && (cargandoSugerencias || sugerencias.length > 0)}
                  aria-activedescendant={indiceSugerencia >= 0 ? `receptor-sugerido-${sugerencias[indiceSugerencia]?.id}` : undefined}
                  value={nombre}
                  onChange={(event) => cambiarNombre(event.target.value)}
                  onKeyDown={manejarTecladoReceptor}
                  disabled={enviando}
                  className={claseCampo}
                />
              </label>
              {reclamoId !== null && <p className="text-xs text-text-muted"><UserRound className="mr-1 inline" size={14} />Cuenta del reclamo bloqueada: #{usuarioId}</p>}
              {reclamoId === null && (cargandoSugerencias || sugerencias.length > 0) && (
                <div id="receptores-sugeridos" role="listbox" className="max-h-60 overflow-y-auto rounded-xl border border-border-ui bg-paper p-2 text-text-main">
                  {cargandoSugerencias && <p className="p-2 text-xs text-text-muted">Buscando receptores…</p>}
                  {sugerencias.map((sugerencia, indice) => <button id={`receptor-sugerido-${sugerencia.id}`} type="button" role="option" aria-selected={indice === indiceSugerencia} key={sugerencia.id} onClick={() => seleccionarReceptor(sugerencia)} className={`block min-h-11 w-full cursor-pointer break-words rounded-lg px-3 py-2 text-left text-sm text-text-main hover:bg-brand-soft ${indice === indiceSugerencia ? 'bg-brand-soft' : ''}`}>#{sugerencia.id} · {sugerencia.nombre}</button>)}
                </div>
              )}
              <label className="block text-sm font-bold">Referencia del comprobante *
                <input value={comprobante} onChange={(event) => { invalidarResumenEntrega(); setComprobante(event.target.value); }} disabled={enviando} className={claseCampo} />
              </label>
              <label className="block text-sm font-bold">Observación
                <textarea value={observacion} onChange={(event) => { invalidarResumenEntrega(); setObservacion(event.target.value); }} disabled={enviando} className={claseArea} />
              </label>
              <label className="block text-sm font-bold">Contraparte perdida
                <input aria-label="Buscar reporte perdido" value={busquedaCandidato} onChange={(event) => cambiarBusquedaCandidato(event.target.value)} disabled={enviando || sinContraparte} placeholder="Título o #ID" className={claseCampo} />
              </label>
              {reclamoId !== null && <p className="text-xs text-text-muted">Resultados del mismo reclamante; el servidor valida la pertenencia.</p>}
              {errorCandidatos ? (
                <p role="alert" aria-live="assertive" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-900">
                  {errorCandidatos} Búsqueda no completada.
                </p>
              ) : !sinContraparte && !puedeBuscarCandidato(busquedaCandidato) ? (
                <p className="rounded-xl border border-border-ui bg-page p-3 text-sm text-text-muted">Escribe título o ID para buscar.</p>
              ) : !sinContraparte && (
                <div className="rounded-xl border border-border-ui bg-paper p-2 text-text-main">
                  <p className="px-2 pb-2 text-xs text-text-muted">{cargandoCandidatos ? 'Buscando…' : `${candidatos.length} resultado(s)`}</p>
                  <div className="max-h-60 overflow-y-auto space-y-1">
                    {cargandoCandidatos ? <p className="p-2 text-sm text-text-muted">Cargando candidatos…</p> : candidatos.length === 0 ? <p className="p-2 text-sm text-text-muted">Sin reportes perdidos elegibles.</p> : candidatos.map((candidato) => {
                      const imagenCandidato = imagenesCandidatosFallidas.has(candidato.id)
                        ? null
                        : resolverImagen(candidato.imagen);
                      const seleccionado = perdidoId === candidato.id;
                      return (
                        <button
                          key={candidato.id}
                          type="button"
                          aria-pressed={seleccionado}
                          onClick={() => { invalidarResumenEntrega(); setPerdidoId(candidato.id); setSinContraparte(false); }}
                          className={`flex min-h-11 w-full cursor-pointer items-start gap-3 rounded-card border p-3 text-left focus-visible:outline-2 focus-visible:outline-brand ${seleccionado ? 'border-brand bg-brand-soft text-text-main' : 'border-border-ui bg-paper text-text-main hover:border-brand/60 hover:bg-brand-soft'}`}
                        >
                          {imagenCandidato ? (
                            <img
                              src={imagenCandidato}
                              alt={`Fotografía del reporte perdido #${candidato.id}`}
                              onError={() => marcarImagenCandidatoFallida(candidato.id)}
                              className="h-14 w-14 shrink-0 rounded-btn border border-border-ui bg-page object-cover"
                            />
                          ) : (
                            <span className="flex h-14 w-14 shrink-0 items-center justify-center rounded-btn border border-border-ui bg-page text-text-muted" role="img" aria-label={`Sin fotografía del reporte perdido #${candidato.id}`}>
                              <Package size={22} aria-hidden="true" />
                            </span>
                          )}
                          <span className="min-w-0 flex-1 break-words">
                            <span className="flex flex-wrap items-center gap-2">
                              <span className="font-mono text-xs text-text-muted">#{candidato.id}</span>
                              <span className="font-bold text-text-main">{candidato.titulo}</span>
                              <span className="rounded-full border border-danger/30 bg-danger-soft px-2 py-0.5 text-xs font-bold text-danger">{candidato.estado}</span>
                            </span>
                            <span className="mt-2 grid gap-x-3 gap-y-1 text-xs text-text-muted sm:grid-cols-2">
                              <span>Campus: {candidato.campus}</span>
                              <span>Fecha: {candidato.fecha_incidente}</span>
                              <span className="sm:col-span-2">Ubicación: {candidato.ubicacion ?? 'Ubicación no especificada'}</span>
                            </span>
                          </span>
                        </button>
                      );
                    })}
                    {cursorCandidatos !== null && <button type="button" onClick={() => setCursorSolicitado(cursorCandidatos)} disabled={cargandoCandidatos} className="mt-2 min-h-11 cursor-pointer px-2 text-sm font-bold text-ink underline underline-offset-4 hover:text-brand focus-visible:outline-2 focus-visible:outline-brand">Más candidatos disponibles</button>}
                  </div>
                </div>
              )}
              <label className="flex min-h-11 cursor-pointer items-center gap-2 text-sm font-bold text-text-main"><input className="size-4 shrink-0 accent-brand" type="checkbox" checked={sinContraparte} onChange={(event) => { invalidarResumenEntrega(); setSinContraparte(event.target.checked); setPerdidoId(null); }} disabled={enviando} /> Cerrar sin enlace</label>
              {sinContraparte && <textarea aria-label="Motivo de cierre sin enlace" value={motivo} onChange={(event) => { invalidarResumenEntrega(); setMotivo(event.target.value); }} disabled={enviando} placeholder="Motivo obligatorio *" className={claseArea} />}
              <button type="button" onClick={revisarEntrega} disabled={enviando} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-brand px-5 font-bold text-ink disabled:opacity-50">Revisar entrega</button>
            </div>
            ) : (
              <section className="mt-5 space-y-4" aria-labelledby="resumen-devolucion-title">
                <div className="rounded-xl border border-brand/30 bg-brand-soft p-4">
                  <h3 id="resumen-devolucion-title" className="text-lg font-extrabold text-text-main">Resumen de devolución</h3>
                  <p className="mt-1 text-sm text-text-muted">Revisa los datos antes de realizar la única confirmación.</p>
                </div>
                {resumenEntrega && (
                  <>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <div className="rounded-card border border-border-ui bg-paper p-4">
                        <p className="text-xs font-bold uppercase tracking-wide text-text-muted">Reporte encontrado</p>
                        <p className="mt-1 font-bold text-text-main">#{resumenEntrega.reporteId} · {resumenEntrega.reporteTitulo}</p>
                        <p className="mt-2 text-sm text-text-muted">Resultado esperado: Devuelto y archivado.</p>
                      </div>
                      <div className="rounded-card border border-border-ui bg-paper p-4">
                        <p className="text-xs font-bold uppercase tracking-wide text-text-muted">Contraparte</p>
                        {resumenEntrega.contraparte ? (
                          <>
                            <p className="mt-1 font-bold text-text-main">#{resumenEntrega.contraparte.id} · {resumenEntrega.contraparte.titulo}</p>
                            <p className="mt-2 text-sm text-text-muted">{resumenEntrega.contraparte.estado} · {resumenEntrega.contraparte.campus} · {resumenEntrega.contraparte.fecha_incidente}</p>
                            <p className="text-sm text-text-muted">{resumenEntrega.contraparte.ubicacion ?? 'Ubicación no especificada'} · también se archivará.</p>
                          </>
                        ) : (
                          <>
                            <p className="mt-1 font-bold text-text-main">Cierre sin enlace</p>
                            <p className="mt-2 text-sm text-text-muted">Motivo: {resumenEntrega.motivoSinContraparte}</p>
                          </>
                        )}
                      </div>
                    </div>
                    <dl className="rounded-card border border-border-ui bg-paper p-4 text-sm">
                      <div className="flex flex-wrap justify-between gap-2 border-b border-border-ui pb-2"><dt className="font-bold text-text-muted">Reclamo</dt><dd className="text-right text-text-main">{resumenEntrega.reclamo ? `#${resumenEntrega.reclamo.id} · ${resumenEntrega.reclamo.estado}` : 'Sin reclamo previo'}</dd></div>
                      <div className="flex flex-wrap justify-between gap-2 border-b border-border-ui py-2"><dt className="font-bold text-text-muted">Receptor</dt><dd className="text-right text-text-main">{resumenEntrega.nombreReceptor}</dd></div>
                      <div className="flex flex-wrap justify-between gap-2 border-b border-border-ui py-2"><dt className="font-bold text-text-muted">Referencia</dt><dd className="max-w-[70%] text-right text-text-main">{resumenEntrega.referenciaComprobante}</dd></div>
                      {resumenEntrega.observacion && <div className="flex flex-wrap justify-between gap-2 border-b border-border-ui py-2"><dt className="font-bold text-text-muted">Observación</dt><dd className="max-w-[70%] text-right text-text-main">{resumenEntrega.observacion}</dd></div>}
                      {resumenEntrega.usuarioId !== null && <div className="flex flex-wrap justify-between gap-2 pt-2"><dt className="font-bold text-text-muted">Cuenta interna</dt><dd className="text-right text-text-main">#{resumenEntrega.usuarioId}</dd></div>}
                    </dl>
                    <p className="rounded-xl border border-warning/30 bg-warning-soft p-3 text-sm text-text-main">La confirmación registrará la entrega y archivará el reporte{resumenEntrega.contraparte ? ' y su contraparte' : ''}.</p>
                    <div className="flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
                      <button type="button" onClick={invalidarResumenEntrega} disabled={enviando} className="inline-flex min-h-11 items-center justify-center rounded-full border border-border-ui bg-paper px-5 font-bold text-text-main hover:bg-page disabled:opacity-50">Volver a editar</button>
                      <button type="button" onClick={() => void confirmarEntrega()} disabled={enviando} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-brand px-5 font-bold text-ink disabled:opacity-50">
                        {enviando && <Loader2 className="animate-spin" size={16} />} Confirmar entrega
                      </button>
                    </div>
                  </>
                )}
              </section>
            )}
          </article>
        )}
        {esSuperadmin && <p className="h-fit rounded-card border border-blue-200 bg-blue-50 p-4 text-sm text-blue-900">Solo lectura: este rol no puede iniciar una devolución ni cargar sugerencias operativas.</p>}
      </div>
    </section>
  );
};

export default DetalleReporteView;
