import React, { useCallback, useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Image,
  Modal,
  ScrollView,
  Share,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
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
import { formatearFechaHoraVisible, formatearFechaVisible } from '@/utils/calendar';

const ItemDetailsScreen: React.FC<any> = ({ route, navigation }) => {
  const { id, modo, usuarioId } = (route && route.params) || {};
  const esModoPropio = modo === 'propio';
  const [loading, setLoading] = useState(true);
  const [data, setData] = useState<ReportePublico | ReportePropio | null>(null);
  const [noEncontrado, setNoEncontrado] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [showImageModal, setShowImageModal] = useState(false);
  const [proyeccionReclamo, setProyeccionReclamo] = useState<ProyeccionReclamoPropio | null>(null);
  const [reclamoLoading, setReclamoLoading] = useState(true);
  const [reclamoEnviando, setReclamoEnviando] = useState(false);
  const [reclamoError, setReclamoError] = useState<string | null>(null);
  const [reclamoAviso, setReclamoAviso] = useState<string | null>(null);
  const [visibilidadEnviando, setVisibilidadEnviando] = useState(false);

  const cargarReclamo = useCallback(async (reporteId: number) => {
    setReclamoLoading(true);
    setReclamoError(null);
    try {
      setProyeccionReclamo(await obtenerProyeccionReclamo(reporteId));
    } catch (fallo) {
      console.error('Error al obtener el reclamo propio:', fallo);
      setReclamoError('No pudimos consultar tu reclamo para este reporte.');
    } finally {
      setReclamoLoading(false);
    }
  }, []);

  const cargarReporte = useCallback(async () => {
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
      setData(reporte);
      await cargarReclamo(Number(id));
    } catch (fallo) {
      console.error('Error al obtener el reporte:', fallo);
      if (esReporteNoEncontrado(fallo)) {
        setNoEncontrado(true);
      } else {
        setError('No se pudo cargar el reporte. Revisa tu conexión.');
      }
    } finally {
      setLoading(false);
    }
  }, [cargarReclamo, esModoPropio, id, usuarioId]);

  useEffect(() => {
    void cargarReporte();
  }, [cargarReporte]);

  const ubicacion = data ? data.ubicacion_nombre || data.ubicacion_otro || 'Sin ubicación' : '';
  const esAutorDelReporte = Boolean(
    data &&
      data.usuario_id !== null &&
      Number.isSafeInteger(Number(usuarioId)) &&
      Number(data.usuario_id) === Number(usuarioId)
  );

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

  const cambiarVisibilidad = () => {
    if (!esModoPropio || !data || visibilidadEnviando || !esEstadoOperativoElegible(data.estado)) {
      return;
    }
    const reactivar = data.visibilidad === 'desactivado';
    setVisibilidadEnviando(true);
    const operacion = reactivar ? reactivarReporte : desactivarReporte;
    void operacion(data.id)
      .then(() => cargarReporte())
      .catch(() => setError('No se pudo cambiar la visibilidad del reporte.'))
      .finally(() => setVisibilidadEnviando(false));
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
      fondo: '#FFF7ED',
      texto: '#9A3412',
    },
    aprobado: {
      etiqueta: 'Aprobado',
      descripcion:
        'Servicios Estudiantiles aprobó tu reclamo. Esto no confirma una devolución automática.',
      fondo: '#ECFDF3',
      texto: '#15803D',
    },
    rechazado: {
      etiqueta: 'Rechazado',
      descripcion: 'Este reclamo es definitivo y no puede reactivarse.',
      fondo: '#FEF2F2',
      texto: '#B91C1C',
    },
    cancelado: {
      etiqueta: 'Cancelado',
      descripcion: 'El reporte fue archivado. Este reclamo no puede reactivarse.',
      fondo: '#F1F3F5',
      texto: '#5E6472',
    },
  };

  if (loading) {
    return (
      <View className="flex-1 items-center justify-center">
        <ActivityIndicator size="large" color="#fb8500" />
      </View>
    );
  }

  if (noEncontrado) {
    return (
      <View className="flex-1 items-center justify-center bg-gray-50 px-6">
        <Ionicons name="search-outline" size={48} color="#9CA3AF" />
        <Text className="mt-4 text-lg font-semibold text-gray-800">Reporte no encontrado</Text>
        <Text className="mt-2 text-center text-gray-500">
          El reporte no existe o ya no está disponible.
        </Text>
        <TouchableOpacity
          onPress={() => navigation.goBack()}
          className="mt-6 rounded-xl bg-[#fb8500] px-6 py-3">
          <Text className="font-semibold text-white">Volver</Text>
        </TouchableOpacity>
      </View>
    );
  }

  if (error || !data) {
    return (
      <View className="flex-1 items-center justify-center bg-gray-50 px-6">
        <Ionicons name="cloud-offline-outline" size={48} color="#9CA3AF" />
        <Text className="mt-4 text-center text-gray-700">
          {error ?? 'No se encontraron detalles para este reporte.'}
        </Text>
        <TouchableOpacity
          onPress={() => void cargarReporte()}
          className="mt-6 rounded-xl bg-[#fb8500] px-6 py-3">
          <Text className="font-semibold text-white">Reintentar</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <ScrollView className="flex-1 bg-gray-50">
      <View className="px-4 pb-8 pt-6">
        <View className="flex-row items-center justify-start">
          <TouchableOpacity onPress={() => navigation.goBack()} className="p-2">
            <Ionicons name="chevron-back" size={24} color="#111827" />
          </TouchableOpacity>
        </View>

        <View className="mt-4 overflow-hidden rounded-2xl bg-white shadow-md">
          {data.imageUrl ? (
            <TouchableOpacity onPress={() => setShowImageModal(true)} activeOpacity={0.9}>
              <Image
                source={{ uri: data.imageUrl }}
                style={{
                  width: '100%',
                  height: 220,
                  backgroundColor: '#f3f4f6',
                }}
                resizeMode="contain"
                accessibilityLabel={data.titulo}
              />
            </TouchableOpacity>
          ) : (
            <View className="h-64 w-full items-center justify-center bg-gray-100">
              <Ionicons name="image" size={48} color="#9CA3AF" />
            </View>
          )}

          <Modal
            visible={showImageModal}
            transparent={false}
            onRequestClose={() => setShowImageModal(false)}>
            <View className="flex-1 bg-black">
              <View className="flex-row justify-end p-4">
                <TouchableOpacity onPress={() => setShowImageModal(false)} className="p-2">
                  <Ionicons name="close" size={28} color="#fff" />
                </TouchableOpacity>
              </View>
              {data.imageUrl ? (
                <Image
                  source={{ uri: data.imageUrl }}
                  style={{ width: '100%', height: '80%' }}
                  resizeMode="contain"
                />
              ) : null}
            </View>
          </Modal>

          <View className="p-5">
            <View className="flex-row items-start justify-between">
              <View className="flex-1 pr-4">
                <Text className="text-2xl font-semibold text-gray-900">{data.titulo}</Text>
                <Text className="mt-2 text-sm text-gray-500">{ubicacion}</Text>
              </View>

              <View className="items-end">
                <View
                  className={`rounded-full px-3 py-1 ${
                    data.tipo_reporte === 'perdido' ? 'bg-red-100' : 'bg-green-100'
                  }`}>
                  <Text
                    className={`text-sm font-semibold capitalize ${
                      data.tipo_reporte === 'perdido' ? 'text-red-600' : 'text-green-700'
                    }`}>
                    {data.tipo_reporte}
                  </Text>
                </View>
                <View className="mt-2 rounded-full bg-gray-100 px-3 py-1">
                  <Text className="text-sm font-semibold text-gray-700">{data.estado}</Text>
                </View>
                <View className="mt-2 rounded-full bg-orange-50 px-3 py-1">
                  <Text className="text-sm font-semibold text-orange-700">
                    {data.visibilidad === 'desactivado'
                      ? 'Desactivado'
                      : data.visibilidad === 'archivado' || !data.activo
                        ? 'Archivado'
                        : 'Activo'}
                  </Text>
                </View>
              </View>
            </View>

            {data.descripcion ? (
              <View className="mt-4">
                <Text className="text-base leading-7 text-gray-700">{data.descripcion}</Text>
              </View>
            ) : null}

            <View className="mt-6 border-t border-gray-100 pt-4">
              <Text className="text-sm text-gray-500">Información</Text>
              <View className="mt-2">
                <Text className="mt-1 text-sm text-gray-700">
                  Categoría:{' '}
                  <Text className="font-medium text-gray-900">{data.categoria_nombre}</Text>
                </Text>
                <Text className="mt-1 text-sm text-gray-700">
                  Fecha del incidente:{' '}
                  <Text className="font-medium text-gray-900">
                    {formatearFechaVisible(data.fecha_incidente)}
                  </Text>
                </Text>
                <Text className="mt-1 text-sm text-gray-700">
                  Publicado:{' '}
                  <Text className="font-medium text-gray-900">
                    {formatearFechaHoraVisible(data.fecha)}
                  </Text>
                </Text>
                <Text className="mt-1 text-sm text-gray-700">
                  Campus: <Text className="font-medium text-gray-900">{data.campus}</Text>
                </Text>
                <Text className="mt-1 text-sm text-gray-700">
                  Ubicación: <Text className="font-medium text-gray-900">{ubicacion}</Text>
                </Text>
                {(data.administrador_nombre || data.usuario_nombre) && (
                  <Text className="mt-1 text-sm text-gray-700">
                    Publicado por:{' '}
                    <Text className="font-medium text-gray-900">
                      {data.administrador_nombre || data.usuario_nombre}
                    </Text>
                  </Text>
                )}
                <Text className="mt-1 text-sm text-gray-700">
                  ID: <Text className="font-medium text-gray-900">{data.id}</Text>
                </Text>
                {esModoPropio && 'contacto' in data && data.contacto ? (
                  <Text className="mt-1 text-sm text-gray-700">
                    Contacto: <Text className="font-medium text-gray-900">{data.contacto}</Text>
                  </Text>
                ) : null}
              </View>
            </View>

            <View
              accessibilityLabel={reclamo ? 'Estado de mi reclamo' : 'Reclamar objeto'}
              className="mt-6 rounded-2xl border border-gray-200 bg-white p-4">
              {reclamoLoading ? (
                <View className="mt-4 flex-row items-center">
                  <ActivityIndicator size="small" color="#FF4B00" />
                  <Text className="ml-3 text-sm text-gray-600">Consultando disponibilidad…</Text>
                </View>
              ) : reclamoError ? (
                <View className="mt-3">
                  <Text accessibilityRole="alert" className="text-sm text-red-700">
                    {reclamoError}
                  </Text>
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel="Reintentar consulta de mi reclamo"
                    onPress={() => void cargarReclamo(data.id)}
                    className="mt-3 min-h-12 items-center justify-center rounded-full border border-gray-900 px-5">
                    <Text className="font-bold text-gray-950">Reintentar</Text>
                  </TouchableOpacity>
                </View>
              ) : reclamo ? (
                <View className="mt-3">
                  <Text className="mb-3 text-lg font-bold text-gray-950">Mi reclamo</Text>
                  <View
                    className="self-start rounded-full px-3 py-1.5"
                    style={{ backgroundColor: presentacionReclamo[reclamo.estado].fondo }}>
                    <Text
                      className="text-sm font-bold"
                      style={{ color: presentacionReclamo[reclamo.estado].texto }}>
                      {presentacionReclamo[reclamo.estado].etiqueta}
                    </Text>
                  </View>
                  <Text className="mt-3 text-sm leading-5 text-gray-700">
                    {presentacionReclamo[reclamo.estado].descripcion}
                  </Text>
                </View>
              ) : !esAutorDelReporte && proyeccionReclamo?.reclamable ? (
                <View className="mt-3">
                  <Text className="text-base font-bold text-gray-950">¿Es tuyo?</Text>
                  <Text className="mt-2 text-sm leading-5 text-gray-600">
                    Registra tu interés sin confirmar propiedad. La validación es presencial.
                  </Text>
                  <TouchableOpacity
                    accessibilityRole="button"
                    accessibilityLabel="Registrar reclamo por este objeto"
                    accessibilityState={{ disabled: reclamoEnviando }}
                    disabled={reclamoEnviando}
                    onPress={() => void handleCrearReclamo()}
                    className="mt-4 min-h-12 items-center justify-center rounded-full px-5"
                    style={{
                      backgroundColor: '#FF4B00',
                      opacity: reclamoEnviando ? 0.55 : 1,
                    }}>
                    {reclamoEnviando ? (
                      <ActivityIndicator size="small" color="#0B0C0E" />
                    ) : (
                      <Text className="font-bold" style={{ color: '#0B0C0E' }}>
                        Es mío
                      </Text>
                    )}
                  </TouchableOpacity>
                </View>
              ) : proyeccionReclamo?.motivo_no_reclamable === 'limite_pendientes' ? (
                <Text className="mt-3 text-sm leading-5 text-amber-800">
                  Este objeto alcanzó el límite de 10 reclamos pendientes.
                </Text>
              ) : (
                <Text className="mt-3 text-sm leading-5 text-gray-600">
                  Este reporte no admite un reclamo en este momento.
                </Text>
              )}

              {reclamoAviso ? (
                <Text accessibilityRole="alert" className="mt-3 text-sm text-green-800">
                  {reclamoAviso}
                </Text>
              ) : null}
            </View>

            <View className="mt-6 flex-row">
              <TouchableOpacity
                onPress={handleShare}
                className="flex-1 flex-row items-center justify-center rounded-2xl bg-[#fb8500] py-3">
                <Ionicons name="share-social" size={18} color="#fff" />
                <Text className="font-semibold text-white">Compartir</Text>
              </TouchableOpacity>
            </View>
            {esModoPropio &&
            data.visibilidad !== 'archivado' &&
            esEstadoOperativoElegible(data.estado) ? (
              <TouchableOpacity
                onPress={cambiarVisibilidad}
                disabled={visibilidadEnviando}
                className="mt-3 min-h-12 items-center justify-center rounded-2xl border border-[#fb8500]">
                {visibilidadEnviando ? (
                  <ActivityIndicator size="small" color="#fb8500" />
                ) : (
                  <Text className="font-semibold text-[#fb8500]">
                    {data.visibilidad === 'desactivado'
                      ? 'Reactivar reporte'
                      : 'Desactivar reporte'}
                  </Text>
                )}
              </TouchableOpacity>
            ) : null}
          </View>
        </View>
      </View>
    </ScrollView>
  );
};

export default ItemDetailsScreen;
