import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  RefreshControl,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useAuth } from '@/context/AuthContext';
import {
  listarNotificaciones,
  marcarNotificacionLeida,
  type CursorNotificaciones,
  type Notificacion,
} from '@/services/notificationService';
import { formatearFechaHoraVisible } from '@/utils/calendar';

const BRAND = '#FF4B00';
const INK = '#0B0C0E';
const MUTED = '#5E6472';

function etiquetaTipo(tipo: string): string {
  if (tipo === 'coincidencia') {
    return 'Posible coincidencia';
  }
  if (tipo === 'cambio_estado') {
    return 'Cambio de estado';
  }
  if (tipo === 'reclamo') {
    return 'Reclamo';
  }
  return tipo.replace(/_/g, ' ');
}

const NotificationScreen = ({ navigation }: any) => {
  const { user } = useAuth();
  const [notificaciones, setNotificaciones] = useState<Notificacion[]>([]);
  const [cursor, setCursor] = useState<CursorNotificaciones | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [aviso, setAviso] = useState<string | null>(null);
  const [abriendoId, setAbriendoId] = useState<number | null>(null);
  const requestId = useRef(0);

  const cargar = useCallback(async (esRefresco = false) => {
    const actual = ++requestId.current;
    if (esRefresco) {
      setRefreshing(true);
    } else {
      setLoading(true);
    }
    setError(null);
    setAviso(null);

    try {
      const pagina = await listarNotificaciones();
      if (actual !== requestId.current) {
        return;
      }
      setNotificaciones(pagina.notificaciones);
      setCursor(pagina.siguiente_cursor);
    } catch (fallo) {
      console.error('Error al cargar las notificaciones:', fallo);
      if (actual === requestId.current) {
        setError('No pudimos cargar tus notificaciones. Revisa tu conexión e intenta de nuevo.');
      }
    } finally {
      if (actual === requestId.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useEffect(() => {
    void cargar();
    return () => {
      requestId.current += 1;
    };
  }, [cargar]);

  const cargarMas = async () => {
    if (!cursor || loadingMore || loading || refreshing) {
      return;
    }

    setLoadingMore(true);
    setError(null);
    try {
      const pagina = await listarNotificaciones(cursor);
      setNotificaciones((actuales) => {
        const ids = new Set(actuales.map((notificacion) => notificacion.id));
        return [
          ...actuales,
          ...pagina.notificaciones.filter((notificacion) => !ids.has(notificacion.id)),
        ];
      });
      setCursor(pagina.siguiente_cursor);
    } catch (fallo) {
      console.error('Error al cargar más notificaciones:', fallo);
      setError('No pudimos cargar más notificaciones. Puedes intentarlo de nuevo.');
    } finally {
      setLoadingMore(false);
    }
  };

  const abrirNotificacion = async (notificacion: Notificacion) => {
    if (abriendoId !== null) {
      return;
    }

    setAbriendoId(notificacion.id);
    setAviso(null);
    try {
      await marcarNotificacionLeida(notificacion.id);
      setNotificaciones((actuales) =>
        actuales.map((actual) =>
          actual.id === notificacion.id ? { ...actual, leido: true } : actual
        )
      );

      if (notificacion.reporte_relacionado_id === null) {
        setAviso('El reporte relacionado ya no está disponible.');
        return;
      }

      if (notificacion.tipo === 'cambio_estado') {
        navigation.navigate('ItemDetails', {
          id: notificacion.reporte_relacionado_id,
          modo: 'propio',
          usuarioId: user?.id,
        });
        return;
      }

      if (notificacion.tipo === 'coincidencia') {
        navigation.navigate('ItemDetails', { id: notificacion.reporte_relacionado_id });
        return;
      }

      if (notificacion.tipo === 'reclamo') {
        navigation.navigate('ItemDetails', { id: notificacion.reporte_relacionado_id });
        return;
      }

      setAviso('Esta notificación no tiene un detalle disponible.');
    } catch (fallo) {
      console.error('Error al abrir la notificación:', fallo);
      setAviso('No pudimos marcar la notificación como leída. Intenta de nuevo.');
    } finally {
      setAbriendoId(null);
    }
  };

  const renderNotificacion = ({ item }: { item: Notificacion }) => {
    const abriendo = abriendoId === item.id;
    return (
      <TouchableOpacity
        accessibilityRole="button"
        accessibilityLabel={`${item.leido ? 'Leída' : 'No leída'}. ${item.titulo}`}
        accessibilityHint="Marca la notificación como leída y abre el reporte relacionado"
        disabled={abriendo}
        onPress={() => void abrirNotificacion(item)}
        activeOpacity={0.75}
        className="mb-3 rounded-2xl border bg-white p-4"
        style={{
          borderColor: item.leido ? '#E9ECEF' : BRAND,
          borderLeftWidth: item.leido ? 1 : 4,
        }}>
        <View className="flex-row items-start">
          <View
            className="mr-3 h-11 w-11 items-center justify-center rounded-full"
            style={{ backgroundColor: item.leido ? '#F1F3F5' : '#FFF0E8' }}>
            {abriendo ? (
              <ActivityIndicator size="small" color={BRAND} />
            ) : (
              <Ionicons
                name={
                  item.tipo === 'coincidencia' ? 'git-compare-outline' : 'notifications-outline'
                }
                size={22}
                color={item.leido ? MUTED : BRAND}
              />
            )}
          </View>
          <View className="flex-1">
            <View className="flex-row items-start">
              <Text className="flex-1 pr-2 text-base font-bold" style={{ color: INK }}>
                {item.titulo}
              </Text>
              {!item.leido ? (
                <View
                  accessibilityLabel="No leída"
                  className="mt-1 h-3 w-3 rounded-full"
                  style={{ backgroundColor: BRAND }}
                />
              ) : null}
            </View>
            <Text className="mt-1 text-sm leading-5" style={{ color: MUTED }}>
              {item.mensaje}
            </Text>
            <View className="mt-3 flex-row flex-wrap items-center">
              <Text
                className="mr-2 rounded-full px-3 py-1 text-xs font-semibold capitalize"
                style={{ backgroundColor: '#FFF0E8', color: INK }}>
                {etiquetaTipo(item.tipo)}
              </Text>
              <Text className="py-1 text-xs" style={{ color: MUTED }}>
                {formatearFechaHoraVisible(item.fecha_creacion)}
              </Text>
            </View>
            <Text className="mt-2 text-xs font-semibold" style={{ color: INK }}>
              {item.leido ? 'Leída' : 'No leída'}
            </Text>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  return (
    <View className="flex-1 bg-gray-50">
      <View className="flex-row items-center border-b border-gray-200 bg-white px-4 py-3">
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Volver"
          onPress={() => navigation.goBack()}
          className="h-12 w-12 items-center justify-center rounded-full">
          <Ionicons name="chevron-back" size={24} color={INK} />
        </TouchableOpacity>
        <View className="flex-1">
          <Text className="text-2xl font-extrabold" style={{ color: INK }}>
            Notificaciones
          </Text>
          <Text className="text-sm" style={{ color: MUTED }}>
            Actualizaciones de tus reportes
          </Text>
        </View>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Actualizar notificaciones"
          accessibilityState={{ disabled: loading || refreshing }}
          disabled={loading || refreshing}
          onPress={() => void cargar(true)}
          className="h-12 w-12 items-center justify-center rounded-full">
          {refreshing ? (
            <ActivityIndicator size="small" color={BRAND} />
          ) : (
            <Ionicons name="refresh-outline" size={23} color={INK} />
          )}
        </TouchableOpacity>
      </View>

      {aviso ? (
        <View
          accessibilityRole="alert"
          className="mx-4 mt-4 flex-row items-center rounded-xl border border-amber-200 bg-amber-50 p-3">
          <Ionicons name="information-circle-outline" size={22} color="#B45309" />
          <Text className="ml-2 flex-1 text-sm text-amber-900">{aviso}</Text>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Cerrar aviso"
            onPress={() => setAviso(null)}
            className="h-11 w-11 items-center justify-center">
            <Ionicons name="close" size={20} color="#B45309" />
          </TouchableOpacity>
        </View>
      ) : null}

      {loading ? (
        <View className="flex-1 items-center justify-center px-6">
          <ActivityIndicator size="large" color={BRAND} />
          <Text className="mt-4 text-center text-base" style={{ color: MUTED }}>
            Cargando tus notificaciones…
          </Text>
        </View>
      ) : error && notificaciones.length === 0 ? (
        <View className="flex-1 items-center justify-center px-6">
          <Ionicons name="cloud-offline-outline" size={52} color={MUTED} />
          <Text className="mt-4 text-center text-base" style={{ color: MUTED }}>
            {error}
          </Text>
          <TouchableOpacity
            accessibilityRole="button"
            onPress={() => void cargar()}
            className="mt-6 min-h-12 items-center justify-center rounded-full px-6"
            style={{ backgroundColor: BRAND }}>
            <Text className="font-bold" style={{ color: INK }}>
              Reintentar
            </Text>
          </TouchableOpacity>
        </View>
      ) : (
        <FlatList
          data={notificaciones}
          keyExtractor={(item) => String(item.id)}
          renderItem={renderNotificacion}
          contentContainerStyle={{
            padding: 16,
            flexGrow: notificaciones.length === 0 ? 1 : undefined,
          }}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={() => void cargar(true)}
              tintColor={BRAND}
              colors={[BRAND]}
            />
          }
          ListEmptyComponent={
            <View className="flex-1 items-center justify-center px-6">
              <Ionicons name="notifications-off-outline" size={52} color={MUTED} />
              <Text className="mt-4 text-center text-lg font-bold" style={{ color: INK }}>
                No tienes notificaciones
              </Text>
              <Text className="mt-2 text-center text-sm" style={{ color: MUTED }}>
                Aquí aparecerán las novedades relacionadas con tus reportes.
              </Text>
            </View>
          }
          ListFooterComponent={
            notificaciones.length > 0 ? (
              <View className="items-center pb-4 pt-2">
                {error ? (
                  <Text accessibilityRole="alert" className="mb-3 text-center text-sm text-red-700">
                    {error}
                  </Text>
                ) : null}
                {cursor ? (
                  <TouchableOpacity
                    accessibilityRole="button"
                    disabled={loadingMore}
                    onPress={() => void cargarMas()}
                    className="min-h-12 min-w-40 items-center justify-center rounded-full border px-5"
                    style={{ borderColor: INK }}>
                    {loadingMore ? (
                      <ActivityIndicator size="small" color={INK} />
                    ) : (
                      <Text className="font-bold" style={{ color: INK }}>
                        Cargar más
                      </Text>
                    )}
                  </TouchableOpacity>
                ) : (
                  <Text className="text-xs" style={{ color: MUTED }}>
                    No hay más notificaciones.
                  </Text>
                )}
              </View>
            ) : null
          }
        />
      )}
    </View>
  );
};

export default NotificationScreen;
