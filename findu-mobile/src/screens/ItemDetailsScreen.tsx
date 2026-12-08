import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  Image,
  Modal,
  ScrollView,
  Share,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import MaterialSymbolIcon from '@/components/MaterialSymbolIcon';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  esReporteNoEncontrado,
  esEstadoOperativoElegible,
  desactivarReporte,
  reactivarReporte,
  obtenerReporte,
  obtenerReportePropio,
  type ReportePublico,
  type ReportePropio,
} from '@/services/reportService';
import {
  crearReclamo,
  esConflictoReclamo,
  mensajeErrorReclamo,
  obtenerReclamoPropio as obtenerProyeccionReclamo,
  type EstadoReclamo,
  type ProyeccionReclamoPropio,
} from '@/services/reclamoService';
import { formatearFechaVisible } from '@/utils/calendar';
import StatusBadge from '@/components/StatusBadge';
import PrimaryButton from '@/components/PrimaryButton';
import { reportFlowTheme } from '@/theme/reportFlowTheme';
import { useReducedMotion } from '@/hooks/useReducedMotion';
import { useAuth } from '@/context/AuthContext';

const finduTheme = {
  colors: {
    ...reportFlowTheme.colors,
    brandHover: reportFlowTheme.colors.primaryText,
  },
  states: reportFlowTheme.states,
};

function esReporteDelActor(
  reporte: ReportePublico | ReportePropio,
  actorId: number | null
): boolean {
  return (
    actorId !== null &&
    reporte.usuario_id !== null &&
    Number.isSafeInteger(Number(reporte.usuario_id)) &&
    Number(reporte.usuario_id) === actorId
  );
}

const ItemDetailsScreen: React.FC<any> = ({ route, navigation }) => {
  const { id, modo, usuarioId } = (route && route.params) || {};
  const { user } = useAuth();
  const esModoPropio = modo === 'propio';
  const actorId =
    user?.id !== undefined && Number.isSafeInteger(Number(user.id)) && Number(user.id) > 0
      ? Number(user.id)
      : null;
  const [loading, setLoading] = useState(true);
  const [dataRaw, setDataRaw] = useState<ReportePublico | ReportePropio | null>(null);
  const [dataIdentidad, setDataIdentidad] = useState<string | null>(null);
  const [noEncontrado, setNoEncontrado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showImageModal, setShowImageModal] = useState(false);
  const [proyeccionReclamo, setProyeccionReclamo] = useState<ProyeccionReclamoPropio | null>(null);
  const [reclamoLoading, setReclamoLoading] = useState(true);
  const [reclamoEnviando, setReclamoEnviando] = useState(false);
  const [reclamoError, setReclamoError] = useState<string | null>(null);
  const [reclamoAviso, setReclamoAviso] = useState<string | null>(null);
  const [visibilidadEnviando, setVisibilidadEnviando] = useState(false);
  const [visibilidadError, setVisibilidadError] = useState<string | null>(null);
  const [visibilidadIntento, setVisibilidadIntento] = useState<{
    reporteId: number;
    reactivar: boolean;
  } | null>(null);
  const montado = React.useRef(true);
  const solicitudRef = React.useRef(0);
  const movimientoReducido = useReducedMotion();
  const progresoImagen = React.useRef(new Animated.Value(0)).current;

  useEffect(() => {
    return () => {
      montado.current = false;
    };
  }, []);

  useEffect(() => {
    setVisibilidadIntento(null);
    setVisibilidadError(null);
    setVisibilidadEnviando(false);
  }, [id]);

  useEffect(() => {
    progresoImagen.stopAnimation();
    const valorFinal = showImageModal ? 1 : 0;
    if (movimientoReducido === null || movimientoReducido) {
      progresoImagen.setValue(valorFinal);
      return;
    }

    const animacion = Animated.timing(progresoImagen, {
      toValue: showImageModal ? 1 : 0,
      duration: movimientoReducido ? 0 : 180,
      useNativeDriver: true,
    });
    animacion.start();
    return () => {
      animacion.stop();
      progresoImagen.stopAnimation();
    };
  }, [movimientoReducido, progresoImagen, showImageModal]);

  const cargarReclamo = useCallback(async (reporteId: number, solicitud = solicitudRef.current) => {
    setReclamoLoading(true);
    setReclamoError(null);
    try {
      const proyeccion = await obtenerProyeccionReclamo(reporteId);
      if (!montado.current || solicitudRef.current !== solicitud) return;
      setProyeccionReclamo(proyeccion);
    } catch (fallo) {
      if (!montado.current || solicitudRef.current !== solicitud) return;
      console.error('Error al obtener el reclamo propio:', fallo);
      setReclamoError('No pudimos consultar tu reclamo para este reporte.');
    } finally {
      if (montado.current && solicitudRef.current === solicitud) {
        setReclamoLoading(false);
      }
    }
  }, []);

  const cargarReporte = useCallback(async () => {
    const solicitud = ++solicitudRef.current;
    const identidad = `${String(id)}:${esModoPropio ? 'propio' : 'publico'}`;
    setDataRaw(null);
    setDataIdentidad(null);
    setProyeccionReclamo(null);
    setReclamoError(null);
    setReclamoLoading(true);
    if (id === undefined || id === null) {
      setNoEncontrado(true);
      setLoading(false);
      return;
    }

    setLoading(true);
    setNoEncontrado(false);
    setError(null);
    try {
      const reporte =
        esModoPropio && Number.isSafeInteger(Number(usuarioId))
          ? await obtenerReportePropio(Number(usuarioId), Number(id))
          : await obtenerReporte(Number(id));
      if (!reporte) {
        setNoEncontrado(true);
        return;
      }
      if (!montado.current || solicitudRef.current !== solicitud) return;
      setDataRaw(reporte);
      setDataIdentidad(identidad);
      if (!esModoPropio && !esReporteDelActor(reporte, actorId)) {
        await cargarReclamo(Number(id), solicitud);
      } else {
        setProyeccionReclamo(null);
        setReclamoLoading(false);
        setReclamoError(null);
      }
    } catch (fallo) {
      if (!montado.current || solicitudRef.current !== solicitud) return;
      console.error('Error al obtener el reporte:', fallo);
      if (esReporteNoEncontrado(fallo)) {
        setNoEncontrado(true);
      } else {
        setError('No se pudo cargar el reporte. Revisa tu conexión.');
      }
    } finally {
      if (montado.current && solicitudRef.current === solicitud) {
        setLoading(false);
      }
    }
  }, [actorId, cargarReclamo, esModoPropio, id, usuarioId]);

  useEffect(() => {
    void cargarReporte();
  }, [cargarReporte]);

  const identidadActual = `${String(id)}:${esModoPropio ? 'propio' : 'publico'}`;
  const data = dataIdentidad === identidadActual && dataRaw !== null ? dataRaw : null;

  const ubicacion = data ? data.ubicacion_nombre || data.ubicacion_otro || 'Sin ubicación' : '';
  const visibilidadActiva = Boolean(
    data &&
      (data.visibilidad === 'activo' ||
        (data.activo === true &&
          data.visibilidad !== 'desactivado' &&
          data.visibilidad !== 'archivado'))
  );
  const campusVisible = data
    ? data.campus
      ? `${data.campus.charAt(0).toUpperCase()}${data.campus.slice(1)}`
      : 'Sin campus'
    : '';
  const esAutorDelReporte = Boolean(data && esReporteDelActor(data, actorId));

  const handleShare = async () => {
    if (!data) {
      return;
    }
    try {
      await Share.share({
        message: `${data.titulo} - ${ubicacion} - ${data.estado}`,
      });
    } catch (fallo) {
      console.error('Error al compartir:', fallo);
    }
  };

  const handleCrearReclamo = async () => {
    if (reclamoEnviando || !data) return;
    setReclamoEnviando(true);
    setReclamoError(null);
    setReclamoAviso(null);
    try {
      const respuesta = await crearReclamo(data.id);
      setProyeccionReclamo({
        reclamos: [respuesta.reclamo],
        reclamable: false,
        motivo_no_reclamable: null,
      });
      setReclamoAviso(
        respuesta.existente
          ? 'Ya tenías un reclamo registrado para este objeto.'
          : 'Reclamo registrado. Revisa las instrucciones en tus notificaciones.'
      );
    } catch (fallo) {
      if (esConflictoReclamo(fallo)) {
        await cargarReclamo(data.id);
        setReclamoAviso('La disponibilidad cambió. Actualizamos el estado de tu reclamo.');
      } else {
        setReclamoError(mensajeErrorReclamo(fallo));
      }
    } finally {
      setReclamoEnviando(false);
    }
  };

  const abrirConfirmacionVisibilidad = () => {
    if (
      !esModoPropio ||
      !data ||
      visibilidadEnviando ||
      data.visibilidad === 'archivado' ||
      !esEstadoOperativoElegible(data.estado)
    ) {
      return;
    }
    setVisibilidadError(null);
    setVisibilidadIntento({
      reporteId: data.id,
      reactivar: data.visibilidad === 'desactivado',
    });
  };

  const cerrarConfirmacionVisibilidad = () => {
    if (visibilidadEnviando) return;
    setVisibilidadIntento(null);
    setVisibilidadError(null);
  };

  const confirmarVisibilidad = async () => {
    const intento = visibilidadIntento;
    if (
      !intento ||
      !data ||
      data.id !== intento.reporteId ||
      Number(id) !== intento.reporteId ||
      !esModoPropio ||
      data.visibilidad === 'archivado' ||
      !esEstadoOperativoElegible(data.estado)
    ) {
      cerrarConfirmacionVisibilidad();
      return;
    }

    setVisibilidadEnviando(true);
    setVisibilidadError(null);
    const operacion = intento.reactivar ? reactivarReporte : desactivarReporte;
    try {
      await operacion(intento.reporteId);
      if (!montado.current || Number(id) !== intento.reporteId) return;
      await cargarReporte();
      if (montado.current && Number(id) === intento.reporteId) {
        setVisibilidadIntento(null);
      }
    } catch {
      if (montado.current && Number(id) === intento.reporteId) {
        setVisibilidadError('No se pudo cambiar la visibilidad del reporte.');
      }
    } finally {
      if (montado.current) {
        setVisibilidadEnviando(false);
      }
    }
  };

  const reclamo = proyeccionReclamo?.reclamos[0];
  const presentacionReclamo: Record<
    EstadoReclamo,
    { etiqueta: string; descripcion: string; fondo: string; texto: string }
  > = {
    pendiente: {
      etiqueta: 'Pendiente',
      descripcion:
        'Apersónate en Servicios Estudiantiles con comprobantes de propiedad para continuar.',
      fondo: finduTheme.colors.brandSoft,
      texto: finduTheme.colors.warning,
    },
    aprobado: {
      etiqueta: 'Aprobado',
      descripcion:
        'Servicios Estudiantiles aprobó tu reclamo. Esto no confirma una devolución automática.',
      fondo: finduTheme.colors.successSoft,
      texto: finduTheme.colors.success,
    },
    rechazado: {
      etiqueta: 'Rechazado',
      descripcion: 'Este reclamo es definitivo y no puede reactivarse.',
      fondo: finduTheme.colors.errorSoft,
      texto: finduTheme.colors.error,
    },
    cancelado: {
      etiqueta: 'Cancelado',
      descripcion: 'El reporte fue archivado. Este reclamo no puede reactivarse.',
      fondo: finduTheme.colors.neutralSoft,
      texto: finduTheme.colors.muted,
    },
  };

  if (loading || (dataIdentidad !== identidadActual && !noEncontrado && !error)) {
    return (
      <SafeAreaView
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: finduTheme.colors.page,
        }}>
        <ActivityIndicator size="large" color={finduTheme.colors.brand} />
      </SafeAreaView>
    );
  }

  if (noEncontrado) {
    return (
      <SafeAreaView
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: finduTheme.colors.page,
          paddingHorizontal: 24,
        }}>
        <MaterialSymbolIcon name="search" size={48} color={finduTheme.colors.muted} />
        <Text className="mt-4 text-lg font-semibold" style={{ color: finduTheme.colors.text }}>
          Reporte no encontrado
        </Text>
        <Text className="mt-2 text-center" style={{ color: finduTheme.colors.muted }}>
          El reporte no existe o ya no está disponible.
        </Text>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Volver al listado"
          onPress={() => navigation.goBack()}
          className="mt-6 min-h-12 items-center justify-center rounded-full px-6"
          style={{ backgroundColor: finduTheme.colors.brand }}>
          <Text className="font-semibold" style={{ color: finduTheme.colors.onDark }}>
            Volver
          </Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  if (error || !data) {
    return (
      <SafeAreaView
        style={{
          flex: 1,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: finduTheme.colors.page,
          paddingHorizontal: 24,
        }}>
        <MaterialSymbolIcon name="cloud-off" size={48} color={finduTheme.colors.muted} />
        <Text className="mt-4 text-center" style={{ color: finduTheme.colors.text }}>
          {error ?? 'No se encontraron detalles para este reporte.'}
        </Text>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Reintentar carga del reporte"
          onPress={() => void cargarReporte()}
          className="mt-6 min-h-12 items-center justify-center rounded-full px-6"
          style={{ backgroundColor: finduTheme.colors.brand }}>
          <Text className="font-semibold" style={{ color: finduTheme.colors.onDark }}>
            Reintentar
          </Text>
        </TouchableOpacity>
      </SafeAreaView>
    );
  }

  const estadoOperativo = data.tipo_reporte === 'perdido' ? 'perdido' : 'encontrado';
  const estadoIcono = data.tipo_reporte === 'perdido' ? 'error_outline' : 'check_circle';
  const estadoActual = data.estado.trim().toLowerCase().replace(/\s+/g, '_');
  const iconoEstadoActual =
    estadoActual === 'encontrado' || estadoActual === 'devuelto' ? 'check_circle' : undefined;
  const mostrarEstadoActual = Boolean(estadoActual && estadoActual !== estadoOperativo);
  const etiquetaFechaIncidente =
    data.tipo_reporte === 'perdido'
      ? 'Fecha de la pérdida'
      : data.tipo_reporte === 'encontrado'
        ? 'Fecha del hallazgo'
        : 'Fecha del incidente';
  const metadatos = [
    { icono: 'category', etiqueta: 'Categoría', valor: data.categoria_nombre },
    { icono: 'apartment', etiqueta: 'Campus', valor: campusVisible },
    { icono: 'location_on', etiqueta: 'Ubicación', valor: ubicacion },
    {
      icono: 'calendar_today',
      etiqueta: etiquetaFechaIncidente,
      valor: formatearFechaVisible(data.fecha_incidente),
    },
  ];

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: finduTheme.colors.page }}>
      <View style={{ backgroundColor: finduTheme.colors.card, height: 56 }}>
        <View
          style={{
            width: '100%',
            maxWidth: 576,
            height: 56,
            alignSelf: 'center',
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'space-between',
            paddingHorizontal: 16,
          }}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Volver"
            onPress={() => navigation.goBack()}
            style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
            <MaterialSymbolIcon name="arrow_back" size={24} color={finduTheme.colors.text} />
          </TouchableOpacity>
          <Text
            style={{
              color: finduTheme.colors.text,
              fontSize: 16,
              lineHeight: 22,
              fontWeight: '700',
            }}>
            Detalle de reporte
          </Text>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Compartir"
            onPress={handleShare}
            style={{ width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }}>
            <MaterialSymbolIcon name="share" size={24} color={finduTheme.colors.text} />
          </TouchableOpacity>
        </View>
      </View>

      <ScrollView style={{ flex: 1, backgroundColor: finduTheme.colors.page }}>
        <View
          style={{
            width: '100%',
            maxWidth: 576,
            alignSelf: 'center',
            paddingHorizontal: 16,
            paddingTop: 16,
            paddingBottom: 32,
          }}>
          <View
            style={{
              overflow: 'hidden',
              maxHeight: 288,
              borderWidth: 1,
              borderColor: finduTheme.colors.detailCard,
              borderRadius: 16,
              backgroundColor: finduTheme.colors.imagePlaceholder,
            }}>
            {data.imageUrl ? (
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={`Ampliar imagen de ${data.titulo}`}
                onPress={() => setShowImageModal(true)}
                style={{ height: 288, alignItems: 'center', justifyContent: 'center' }}>
                <Image
                  source={{ uri: data.imageUrl }}
                  style={{ width: '100%', height: '100%' }}
                  resizeMode="contain"
                  accessibilityLabel={data.titulo}
                />
                <View
                  style={{
                    position: 'absolute',
                    right: 12,
                    bottom: 12,
                    flexDirection: 'row',
                    alignItems: 'center',
                    borderRadius: 12,
                    paddingHorizontal: 12,
                    paddingVertical: 6,
                    backgroundColor: 'rgba(255,255,255,0.9)',
                  }}>
                  <MaterialSymbolIcon name="zoom_in" size={16} color={finduTheme.colors.text} />
                  <Text style={{ marginLeft: 6, color: finduTheme.colors.text, fontSize: 12 }}>
                    Tocar para ampliar
                  </Text>
                </View>
              </TouchableOpacity>
            ) : (
              <View style={{ height: 220, alignItems: 'center', justifyContent: 'center' }}>
                <MaterialSymbolIcon name="image" size={48} color={finduTheme.colors.muted} />
              </View>
            )}
          </View>

          <View style={{ marginTop: 24 }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: 8 }}>
              <StatusBadge
                estado={estadoOperativo}
                palette={reportFlowTheme}
                iconName={estadoIcono}
                borderRadius={12}
                fontWeight="600"
              />
              {mostrarEstadoActual ? (
                <StatusBadge
                  estado={data.estado}
                  palette={reportFlowTheme}
                  iconName={iconoEstadoActual}
                  borderRadius={12}
                  fontWeight="600"
                />
              ) : null}
              {visibilidadActiva ? (
                <View
                  accessibilityLabel="Activo"
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: 4,
                    backgroundColor: finduTheme.colors.activeDot,
                  }}
                />
              ) : null}
            </View>

            <Text
              style={{
                marginTop: 8,
                color: finduTheme.colors.text,
                fontSize: 22,
                lineHeight: 28,
                fontWeight: '700',
              }}>
              {data.titulo}
            </Text>

            <View
              style={{
                marginTop: 12,
                flexDirection: 'row',
                flexWrap: 'wrap',
                rowGap: 12,
                columnGap: 12,
              }}>
              {metadatos.map((metadato) => (
                <View
                  key={metadato.etiqueta}
                  style={{ width: '47%', flexDirection: 'row', alignItems: 'flex-start' }}>
                  <MaterialSymbolIcon
                    name={metadato.icono}
                    size={18}
                    color={finduTheme.colors.muted}
                  />
                  <View
                    accessible
                    accessibilityLabel={`${metadato.etiqueta}: ${metadato.valor}`}
                    style={{ minWidth: 0, flex: 1, marginLeft: 8 }}>
                    <Text
                      style={{
                        color: finduTheme.colors.muted,
                        fontSize: 11,
                        lineHeight: 14,
                        fontWeight: '500',
                      }}>
                      {metadato.etiqueta}
                    </Text>
                    <Text
                      style={{
                        color: finduTheme.colors.text,
                        fontSize: 13,
                        lineHeight: 18,
                        fontWeight: '500',
                        flexShrink: 1,
                      }}>
                      {metadato.valor}
                    </Text>
                  </View>
                </View>
              ))}
            </View>
          </View>

          <View
            style={{
              marginTop: 24,
              borderWidth: 1,
              borderColor: finduTheme.colors.detailCard,
              borderRadius: 16,
              padding: 16,
              backgroundColor: finduTheme.colors.card,
            }}>
            <Text
              style={{
                color: finduTheme.colors.text,
                fontSize: 16,
                lineHeight: 22,
                fontWeight: '600',
              }}>
              Descripción
            </Text>
            {data.descripcion ? (
              <Text
                style={{
                  marginTop: 8,
                  color: finduTheme.colors.textVariant,
                  fontSize: 14,
                  lineHeight: 20,
                }}>
                {data.descripcion}
              </Text>
            ) : null}
            {!esModoPropio && (data.administrador_nombre || data.usuario_nombre) ? (
              <Text
                style={{
                  marginTop: 12,
                  color: finduTheme.colors.textVariant,
                  fontSize: 14,
                  lineHeight: 20,
                }}>
                Publicado por: {data.administrador_nombre || data.usuario_nombre}
              </Text>
            ) : null}
          </View>

          {esModoPropio &&
          'contacto' in data &&
          typeof data.contacto === 'string' &&
          data.contacto.trim().length > 0 ? (
            <View
              style={{
                marginTop: 24,
                borderWidth: 1,
                borderColor: finduTheme.colors.detailCard,
                borderRadius: 16,
                padding: 16,
                backgroundColor: finduTheme.colors.card,
              }}>
              <Text
                style={{
                  color: finduTheme.colors.text,
                  fontSize: 16,
                  lineHeight: 22,
                  fontWeight: '600',
                }}>
                Contacto
              </Text>
              <Text
                style={{
                  marginTop: 8,
                  color: finduTheme.colors.textVariant,
                  fontSize: 14,
                  lineHeight: 20,
                }}>
                {data.contacto.trim()}
              </Text>
            </View>
          ) : null}

          <View
            accessibilityLabel={
              esModoPropio || esAutorDelReporte
                ? 'Acciones del reporte'
                : reclamo
                  ? 'Estado de mi reclamo'
                  : 'Reclamar objeto'
            }
            style={{
              marginTop: 24,
              borderWidth: 1,
              borderColor: finduTheme.colors.detailCard,
              borderRadius: 16,
              padding: 16,
              backgroundColor: finduTheme.colors.card,
            }}>
            {!esModoPropio && !esAutorDelReporte ? (
              <>
                <Text
                  style={{
                    color: finduTheme.colors.text,
                    fontSize: 16,
                    lineHeight: 22,
                    fontWeight: '600',
                  }}>
                  {reclamo ? 'Mi reclamo' : '¿Es tuyo?'}
                </Text>
                {reclamoLoading ? (
                  <View style={{ marginTop: 16, flexDirection: 'row', alignItems: 'center' }}>
                    <ActivityIndicator size="small" color={finduTheme.colors.brand} />
                    <Text style={{ marginLeft: 12, color: finduTheme.colors.muted, fontSize: 14 }}>
                      Consultando disponibilidad…
                    </Text>
                  </View>
                ) : reclamoError ? (
                  <View style={{ marginTop: 12 }}>
                    <Text
                      accessibilityRole="alert"
                      style={{ color: finduTheme.colors.error, fontSize: 14 }}>
                      {reclamoError}
                    </Text>
                    <TouchableOpacity
                      accessibilityRole="button"
                      accessibilityLabel="Reintentar consulta de mi reclamo"
                      onPress={() => void cargarReclamo(data.id)}
                      style={{
                        marginTop: 12,
                        minHeight: 48,
                        alignItems: 'center',
                        justifyContent: 'center',
                        borderRadius: 12,
                        borderWidth: 1,
                        borderColor: finduTheme.colors.dark,
                      }}>
                      <Text style={{ color: finduTheme.colors.dark, fontWeight: '600' }}>
                        Reintentar
                      </Text>
                    </TouchableOpacity>
                  </View>
                ) : reclamo ? (
                  <>
                    <View
                      style={{
                        alignSelf: 'flex-start',
                        marginTop: 12,
                        borderRadius: 12,
                        paddingHorizontal: 12,
                        paddingVertical: 6,
                        backgroundColor: presentacionReclamo[reclamo.estado].fondo,
                      }}>
                      <Text
                        style={{
                          color: presentacionReclamo[reclamo.estado].texto,
                          fontSize: 12,
                          fontWeight: '600',
                        }}>
                        {presentacionReclamo[reclamo.estado].etiqueta}
                      </Text>
                    </View>
                    <Text
                      style={{
                        marginTop: 12,
                        color: finduTheme.colors.textVariant,
                        fontSize: 14,
                        lineHeight: 20,
                      }}>
                      {presentacionReclamo[reclamo.estado].descripcion}
                    </Text>
                  </>
                ) : proyeccionReclamo?.reclamable ? (
                  <>
                    <View style={{ marginTop: 16 }}>
                      <PrimaryButton
                        title="Iniciar reclamo"
                        onPress={() => void handleCrearReclamo()}
                        disabled={reclamoEnviando}
                        loading={reclamoEnviando}
                        colors={{
                          brand: finduTheme.colors.brand,
                          brandHover: finduTheme.colors.primaryText,
                          onBrand: finduTheme.colors.onBrand,
                          disabledBackground: finduTheme.colors.border,
                          disabledText: finduTheme.colors.muted,
                        }}
                        borderRadius={12}
                        fontSize={14}
                        lineHeight={20}
                        fontWeight="600"
                      />
                    </View>
                    <Text
                      style={{
                        marginTop: 8,
                        textAlign: 'center',
                        color: finduTheme.colors.textVariant,
                        fontSize: 12,
                        lineHeight: 16,
                      }}>
                      No confirma que seas el propietario
                    </Text>
                  </>
                ) : (
                  <Text
                    style={{
                      marginTop: 12,
                      color: finduTheme.colors.muted,
                      fontSize: 14,
                      lineHeight: 20,
                    }}>
                    {proyeccionReclamo?.motivo_no_reclamable === 'limite_pendientes'
                      ? 'Este objeto alcanzó el límite de 10 reclamos pendientes.'
                      : 'Este reporte no admite un reclamo en este momento.'}
                  </Text>
                )}
                {reclamoAviso ? (
                  <Text
                    accessibilityRole="alert"
                    style={{ marginTop: 12, color: finduTheme.colors.success, fontSize: 14 }}>
                    {reclamoAviso}
                  </Text>
                ) : null}
              </>
            ) : null}
            <View style={{ marginTop: 16, flexDirection: 'row', gap: 12 }}>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Compartir reporte"
                onPress={handleShare}
                style={{
                  minHeight: 44,
                  flex: 1,
                  flexDirection: 'row',
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderRadius: 12,
                  backgroundColor: finduTheme.colors.neutralSoft,
                }}>
                <MaterialSymbolIcon name="share" size={18} color={finduTheme.colors.text} />
                <Text style={{ marginLeft: 8, color: finduTheme.colors.text, fontWeight: '600' }}>
                  Compartir
                </Text>
              </TouchableOpacity>
              {esModoPropio &&
              data.visibilidad !== 'archivado' &&
              esEstadoOperativoElegible(data.estado) ? (
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel={
                    data.visibilidad === 'desactivado' ? 'Reactivar reporte' : 'Desactivar reporte'
                  }
                  accessibilityState={{ disabled: visibilidadEnviando }}
                  onPress={abrirConfirmacionVisibilidad}
                  disabled={visibilidadEnviando}
                  style={{
                    minHeight: 44,
                    flex: 1,
                    flexDirection: 'row',
                    alignItems: 'center',
                    justifyContent: 'center',
                    borderRadius: 12,
                    backgroundColor: finduTheme.colors.neutralSoft,
                  }}>
                  {visibilidadEnviando ? (
                    <ActivityIndicator size="small" color={finduTheme.colors.text} />
                  ) : (
                    <>
                      <MaterialSymbolIcon
                        name={data.visibilidad === 'desactivado' ? 'visibility' : 'visibility_off'}
                        size={18}
                        color={finduTheme.colors.text}
                      />
                      <Text
                        style={{ marginLeft: 8, color: finduTheme.colors.text, fontWeight: '600' }}>
                        {data.visibilidad === 'desactivado' ? 'Reactivar' : 'Desactivar'}
                      </Text>
                    </>
                  )}
                </TouchableOpacity>
              ) : null}
            </View>
          </View>
        </View>
      </ScrollView>

      <Modal
        visible={visibilidadIntento !== null}
        transparent
        animationType="fade"
        onRequestClose={cerrarConfirmacionVisibilidad}>
        <View
          style={{
            flex: 1,
            alignItems: 'center',
            justifyContent: 'center',
            paddingHorizontal: 24,
            backgroundColor: 'rgba(11,12,14,0.5)',
          }}>
          <View
            style={{
              width: '100%',
              maxWidth: 390,
              borderRadius: 16,
              padding: 20,
              backgroundColor: finduTheme.colors.card,
            }}>
            <Text
              style={{
                color: finduTheme.colors.text,
                fontSize: 18,
                lineHeight: 24,
                fontWeight: '700',
              }}>
              {visibilidadIntento?.reactivar
                ? '¿Reactivar este reporte?'
                : '¿Desactivar este reporte?'}
            </Text>
            <Text
              style={{
                marginTop: 8,
                color: finduTheme.colors.textVariant,
                fontSize: 14,
                lineHeight: 20,
              }}>
              {visibilidadIntento?.reactivar
                ? 'Volverá a estar visible para la comunidad.'
                : 'Dejará de estar visible públicamente.'}
            </Text>
            {visibilidadError ? (
              <Text
                accessibilityRole="alert"
                style={{
                  marginTop: 12,
                  color: finduTheme.colors.error,
                  fontSize: 14,
                  lineHeight: 20,
                }}>
                {visibilidadError}
              </Text>
            ) : null}
            <View
              style={{ marginTop: 20, flexDirection: 'row', justifyContent: 'flex-end', gap: 8 }}>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Cancelar cambio de visibilidad"
                onPress={cerrarConfirmacionVisibilidad}
                disabled={visibilidadEnviando}
                style={{
                  minHeight: 44,
                  justifyContent: 'center',
                  borderRadius: 12,
                  paddingHorizontal: 14,
                }}>
                <Text style={{ color: finduTheme.colors.muted, fontWeight: '600' }}>Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel={
                  visibilidadIntento?.reactivar
                    ? 'Confirmar reactivación'
                    : 'Confirmar desactivación'
                }
                onPress={() => void confirmarVisibilidad()}
                disabled={visibilidadEnviando}
                style={{
                  minHeight: 44,
                  minWidth: 112,
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderRadius: 12,
                  paddingHorizontal: 14,
                  backgroundColor: finduTheme.colors.brand,
                }}>
                {visibilidadEnviando ? (
                  <ActivityIndicator size="small" color={finduTheme.colors.onDark} />
                ) : (
                  <Text style={{ color: finduTheme.colors.onDark, fontWeight: '600' }}>
                    {visibilidadIntento?.reactivar ? 'Reactivar' : 'Desactivar'}
                  </Text>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <Modal
        visible={showImageModal}
        transparent={false}
        onRequestClose={() => setShowImageModal(false)}>
        <SafeAreaView
          edges={['top', 'bottom']}
          style={{ flex: 1, backgroundColor: finduTheme.colors.overlay }}>
          <Animated.View
            style={{
              flex: 1,
              opacity: progresoImagen,
              transform: [
                {
                  scale: progresoImagen.interpolate({
                    inputRange: [0, 1],
                    outputRange: [0.98, 1],
                  }),
                },
              ],
            }}>
            <View style={{ flexDirection: 'row', justifyContent: 'flex-end', padding: 16 }}>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Cerrar imagen ampliada"
                onPress={() => setShowImageModal(false)}
                style={{ width: 48, height: 48, alignItems: 'center', justifyContent: 'center' }}>
                <MaterialSymbolIcon name="close" size={28} color={finduTheme.colors.onDark} />
              </TouchableOpacity>
            </View>
            {data.imageUrl ? (
              <Image
                source={{ uri: data.imageUrl }}
                style={{ width: '100%', height: '80%' }}
                resizeMode="contain"
              />
            ) : null}
          </Animated.View>
        </SafeAreaView>
      </Modal>
    </SafeAreaView>
  );
};

export default ItemDetailsScreen;
