import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Image,
  Modal,
  Platform,
  RefreshControl,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import MaterialSymbolIcon from '@/components/MaterialSymbolIcon';
import StatusBadge from '@/components/StatusBadge';
import { useAuth } from '../context/AuthContext';
import { obtenerPerfil, type UsuarioPerfil } from '../services/userService';
import { obtenerReportesUsuario, type ReportePropio } from '../services/reportService';
import {
  agruparReportesPorDia,
  cambiarSemana,
  DIAS_SEMANA,
  fechaISO,
  formatearFechaHoraVisible,
  MESES,
  semanaDeFecha,
} from '../utils/calendar';
import { finduTheme } from '../theme/finduTheme';

function fechaHoyLocal(): string {
  const hoy = new Date();
  return fechaISO(hoy.getFullYear(), hoy.getMonth() + 1, hoy.getDate());
}

function formatearMes(fecha: string): string {
  const [anio, mes] = fecha.split('-');
  const nombreMes = MESES[Number(mes) - 1] ?? '';
  return `${nombreMes.charAt(0).toUpperCase()}${nombreMes.slice(1)} ${anio}`;
}

function formatearDiaSeleccionado(fecha: string): string {
  const [, mes, dia] = fecha.split('-');
  const nombreMes = MESES[Number(mes) - 1] ?? '';
  return `Publicaciones del ${Number(dia)} ${nombreMes.slice(0, 3)}`;
}

function formatearHoraPublicacion(fecha: string): string {
  const coincidencia = /^(?:\d{4}-\d{2}-\d{2})[ T](\d{2}:\d{2})/.exec(fecha.trim());
  return coincidencia?.[1] ?? formatearFechaHoraVisible(fecha);
}

function estadoCanonico(estado: string, fallback?: string): string {
  const normalizado = estado.trim().toLowerCase().replace(/\s+/g, '_');
  if (['perdido', 'encontrado', 'en_servicios', 'devuelto', 'donado'].includes(normalizado)) {
    return normalizado;
  }
  const tipoNormalizado = fallback?.trim().toLowerCase().replace(/\s+/g, '_');
  return tipoNormalizado === 'perdido' || tipoNormalizado === 'encontrado'
    ? tipoNormalizado
    : 'Estado no disponible';
}

function resumenActivos(reportes: ReportePropio[]): string {
  const activos = reportes.filter((reporte) => reporte.activo);
  const desglose = [
    ['en_servicios', 'en servicios'],
    ['perdido', 'perdido'],
    ['encontrado', 'encontrado'],
    ['devuelto', 'devuelto'],
    ['donado', 'donado'],
  ]
    .map(([estado, etiqueta]) => {
      const cantidad = activos.filter(
        (reporte) => estadoCanonico(reporte.estado) === estado
      ).length;
      return cantidad > 0 ? `${cantidad} ${etiqueta}` : null;
    })
    .filter(Boolean);

  return desglose.join(' · ') || '0 reportes activos';
}

const ProfileScreen = ({ navigation }: any) => {
  const { user, logout } = useAuth();
  const [perfil, setPerfil] = useState<UsuarioPerfil | null>(null);
  const [reports, setReports] = useState<ReportePropio[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [logoutLoading, setLogoutLoading] = useState(false);
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [imagenesFallidas, setImagenesFallidas] = useState<Set<string>>(() => new Set());
  const [semanaBase, setSemanaBase] = useState(() => new Date());
  const [diaSeleccionado, setDiaSeleccionado] = useState(fechaHoyLocal);

  const cargarPerfilYReportes = useCallback(
    async (esRefresco = false) => {
      if (!user?.id) {
        setLoading(false);
        setRefreshing(false);
        return;
      }
      if (esRefresco) setRefreshing(true);
      else setLoading(true);
      setError(null);
      try {
        const [perfilCargado, reportesCargados] = await Promise.all([
          obtenerPerfil(user.id),
          obtenerReportesUsuario(user.id),
        ]);
        setPerfil(perfilCargado);
        setReports(reportesCargados);
      } catch (fallo) {
        console.error('Error al cargar el perfil:', fallo);
        setError('No se pudieron cargar tu perfil y tus reportes.');
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [user?.id]
  );

  useFocusEffect(
    useCallback(() => {
      void cargarPerfilYReportes(false);
    }, [cargarPerfilYReportes])
  );

  const cerrarSesion = async () => {
    setLogoutLoading(true);
    try {
      await logout();
    } catch (fallo) {
      console.error('Error al cerrar sesión:', fallo);
    } finally {
      setLogoutLoading(false);
    }
  };

  const handleLogout = () => {
    if (Platform.OS === 'web') {
      setShowConfirmModal(true);
      return;
    }
    Alert.alert('Cerrar sesión', '¿Estás seguro que deseas cerrar sesión?', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Cerrar sesión', style: 'destructive', onPress: () => void cerrarSesion() },
    ]);
  };

  const nombre = perfil?.nombre ?? user?.nombre ?? 'Estudiante';
  const correo = perfil?.correo ?? user?.correo ?? '';
  const foto = perfil?.foto ?? user?.foto ?? null;
  const semana = semanaDeFecha(semanaBase);
  const reportesPorDia = agruparReportesPorDia(reports);
  const reportesDelDia = reportesPorDia.get(diaSeleccionado) ?? [];
  const seleccionarSemana = (delta: number) => {
    const nueva = cambiarSemana(semanaBase, delta);
    setSemanaBase(new Date(`${nueva.inicio}T12:00:00`));
    setDiaSeleccionado(nueva.inicio);
  };
  const irADetalle = (reporte: ReportePropio) =>
    navigation?.navigate('ItemDetails', {
      id: reporte.id,
      modo: 'propio',
      usuarioId: user?.id,
    });

  return (
    <ScrollView
      className="flex-1"
      style={{ backgroundColor: finduTheme.colors.page }}
      contentContainerStyle={{ paddingBottom: 112 }}
      refreshControl={
        <RefreshControl
          refreshing={refreshing}
          onRefresh={() => void cargarPerfilYReportes(true)}
        />
      }>
      <Modal
        visible={showConfirmModal}
        transparent
        animationType="fade"
        onRequestClose={() => setShowConfirmModal(false)}>
        <View className="flex-1 items-center justify-center bg-black/50">
          <View className="w-11/12 max-w-md rounded-xl bg-white p-6">
            <Text className="mb-2 text-lg font-bold">Cerrar sesión</Text>
            <Text className="mb-4 text-gray-700">¿Estás seguro que deseas cerrar sesión?</Text>
            <View className="flex-row justify-end">
              <TouchableOpacity
                onPress={() => setShowConfirmModal(false)}
                className="mr-2 px-4 py-2">
                <Text className="text-gray-600">Cancelar</Text>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => {
                  setShowConfirmModal(false);
                  void cerrarSesion();
                }}
                className="rounded px-4 py-2"
                style={{ backgroundColor: finduTheme.colors.error }}>
                <Text className="text-white">Cerrar sesión</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <View
        className="border-b bg-white px-4"
        style={{ borderBottomColor: finduTheme.colors.border }}>
        <View className="h-14 flex-row items-center justify-between">
          <Text
            className="text-[16px] font-bold leading-[22px]"
            style={{ color: finduTheme.colors.text }}>
            Perfil
          </Text>
          <View className="w-11" />
        </View>
        <View className="flex-row items-center gap-3.5 pb-5 pt-2">
          {foto ? (
            <Image
              source={{ uri: foto }}
              className="h-12 w-12 rounded-full border"
              style={{ borderColor: finduTheme.colors.border }}
              resizeMode="cover"
            />
          ) : (
            <View
              className="h-12 w-12 items-center justify-center rounded-full border"
              style={{
                backgroundColor: finduTheme.colors.page,
                borderColor: finduTheme.colors.border,
              }}>
              <MaterialSymbolIcon name="person" size={24} color={finduTheme.colors.muted} />
            </View>
          )}
          <View className="min-w-0 flex-1">
            <Text
              className="text-[18px] font-semibold leading-6"
              style={{ color: finduTheme.colors.text }}
              numberOfLines={1}>
              {nombre}
            </Text>
            <Text
              className="text-[13px] leading-[18px]"
              style={{ color: finduTheme.colors.muted }}
              numberOfLines={1}>
              {correo}
            </Text>
          </View>
        </View>
      </View>

      <View className="gap-5 px-4 pt-5">
        <View className="flex-row gap-3">
          <View
            className="flex-1 gap-1 rounded-xl border bg-white p-3.5"
            style={{ borderColor: finduTheme.colors.border }}>
            <Text
              className="text-[16px] font-bold leading-[22px]"
              style={{ color: finduTheme.colors.text }}>
              {reports.length} reporte{reports.length === 1 ? '' : 's'}
            </Text>
            <Text className="text-xs leading-4" style={{ color: finduTheme.colors.muted }}>
              Registrados en FindU
            </Text>
          </View>
          <View
            className="flex-1 gap-1 rounded-xl border bg-white p-3.5"
            style={{ borderColor: finduTheme.colors.border }}>
            <Text
              className="text-[16px] font-bold leading-[22px]"
              style={{ color: finduTheme.colors.text }}>
              Activos
            </Text>
            <Text className="text-xs leading-4" style={{ color: finduTheme.colors.muted }}>
              {resumenActivos(reports)}
            </Text>
          </View>
        </View>

        <View>
          <View className="mb-2.5 flex-row items-center justify-between px-0.5">
            <Text className="text-[15px] font-semibold" style={{ color: finduTheme.colors.text }}>
              Mi actividad
            </Text>
            <View
              className="flex-row items-center gap-1.5 rounded-lg border bg-white px-2 py-1"
              style={{ borderColor: finduTheme.colors.border }}>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Semana anterior"
                onPress={() => seleccionarSemana(-1)}
                className="h-5 w-5 items-center justify-center">
                <MaterialSymbolIcon name="chevron_left" size={14} color={finduTheme.colors.muted} />
              </TouchableOpacity>
              <Text
                className="min-w-[110px] text-center text-xs font-semibold"
                style={{ color: finduTheme.colors.text }}>
                {formatearMes(semana.inicio)}
              </Text>
              <TouchableOpacity
                accessibilityRole="button"
                accessibilityLabel="Semana siguiente"
                onPress={() => seleccionarSemana(1)}
                className="h-5 w-5 items-center justify-center">
                <MaterialSymbolIcon
                  name="chevron_right"
                  size={14}
                  color={finduTheme.colors.muted}
                />
              </TouchableOpacity>
            </View>
          </View>
          <View
            className="gap-3.5 rounded-xl border bg-white p-3.5"
            style={{ borderColor: finduTheme.colors.border }}>
            <View className="flex-row">
              {DIAS_SEMANA.map((dia) => (
                <Text
                  key={dia}
                  className="flex-1 text-center text-[11px] font-medium"
                  style={{ color: finduTheme.colors.muted }}>
                  {dia.slice(0, 1)}
                </Text>
              ))}
            </View>
            <View className="flex-row gap-1">
              {semana.dias.map((dia) => {
                const seleccionado = dia === diaSeleccionado;
                const tieneReportes = (reportesPorDia.get(dia)?.length ?? 0) > 0;
                return (
                  <TouchableOpacity
                    key={dia}
                    accessibilityRole="button"
                    accessibilityLabel={`Seleccionar ${dia}`}
                    accessibilityState={{ selected: seleccionado }}
                    onPress={() => setDiaSeleccionado(dia)}
                    className="h-10 flex-1 items-center justify-center rounded-lg">
                    <View
                      className="absolute inset-0 rounded-lg"
                      style={{
                        backgroundColor: seleccionado ? finduTheme.colors.brand : 'transparent',
                      }}
                    />
                    <Text
                      className="text-[13px] font-semibold"
                      style={{
                        color: seleccionado ? finduTheme.colors.onDark : finduTheme.colors.text,
                      }}>
                      {Number(dia.slice(-2))}
                    </Text>
                    {tieneReportes ? (
                      <View
                        className="mt-1 h-1.5 w-1.5 rounded-full"
                        style={{
                          backgroundColor: seleccionado
                            ? finduTheme.colors.onDark
                            : finduTheme.colors.brand,
                        }}
                      />
                    ) : null}
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>
          <View className="flex-row items-center justify-between px-0.5 pt-1">
            <Text className="text-xs font-semibold" style={{ color: finduTheme.colors.muted }}>
              {formatearDiaSeleccionado(diaSeleccionado)}
            </Text>
            <Text className="text-xs font-medium" style={{ color: finduTheme.colors.muted }}>
              {reportesDelDia.length} registro{reportesDelDia.length === 1 ? '' : 's'}
            </Text>
          </View>

          <View
            className="mt-2 overflow-hidden rounded-xl border bg-white"
            style={{ borderColor: finduTheme.colors.border }}>
            {loading ? (
              <View className="items-center px-4 py-6">
                <ActivityIndicator color={finduTheme.colors.brand} />
              </View>
            ) : error ? (
              <View className="items-center gap-2 px-4 py-6">
                <Text className="text-center text-sm" style={{ color: finduTheme.colors.error }}>
                  {error}
                </Text>
                <TouchableOpacity
                  accessibilityRole="button"
                  accessibilityLabel="Reintentar carga del perfil"
                  onPress={() => void cargarPerfilYReportes(false)}
                  className="rounded-lg px-4 py-2"
                  style={{ backgroundColor: finduTheme.colors.brand }}>
                  <Text className="font-semibold" style={{ color: finduTheme.colors.onDark }}>
                    Reintentar
                  </Text>
                </TouchableOpacity>
              </View>
            ) : reportesDelDia.length === 0 ? (
              <View className="items-center px-4 py-6">
                <Text className="text-[13px] font-medium" style={{ color: finduTheme.colors.text }}>
                  Sin publicaciones
                </Text>
                <Text className="text-xs" style={{ color: finduTheme.colors.muted }}>
                  No registraste reportes en esta fecha.
                </Text>
              </View>
            ) : (
              reportesDelDia.map((reporte, indice) => {
                const ubicacion =
                  reporte.ubicacion_nombre ?? reporte.ubicacion_otro ?? 'Sin ubicación';
                const imageUrl = reporte.imageUrl?.trim() || null;
                const imageKey = `${reporte.id}:${reporte.imageUrl ?? ''}`;
                return (
                  <TouchableOpacity
                    key={reporte.id}
                    onPress={() => irADetalle(reporte)}
                    className={`flex-row items-center justify-between gap-3 px-3.5 py-3 ${
                      indice > 0 ? 'border-t' : ''
                    }`}
                    style={indice > 0 ? { borderTopColor: finduTheme.colors.border } : undefined}>
                    <View className="min-w-0 flex-1 flex-row items-center gap-3">
                      <View
                        className="h-9 w-9 items-center justify-center rounded-lg border"
                        style={{
                          backgroundColor: finduTheme.colors.page,
                          borderColor: finduTheme.colors.border,
                        }}>
                        {imageUrl && !imagenesFallidas.has(imageKey) ? (
                          <Image
                            source={{ uri: imageUrl }}
                            className="h-full w-full"
                            resizeMode="cover"
                            accessible={false}
                            onError={() => {
                              setImagenesFallidas((actuales) => {
                                const siguiente = new Set(actuales);
                                siguiente.add(imageKey);
                                return siguiente;
                              });
                            }}
                          />
                        ) : (
                          <MaterialSymbolIcon
                            name="shopping_bag"
                            size={16}
                            color={finduTheme.colors.text}
                            accessible={false}
                          />
                        )}
                      </View>
                      <View className="min-w-0 flex-1">
                        <Text
                          className="text-sm font-semibold"
                          style={{ color: finduTheme.colors.text }}
                          numberOfLines={1}>
                          {reporte.titulo}
                        </Text>
                        <Text
                          className="text-xs"
                          style={{ color: finduTheme.colors.muted }}
                          numberOfLines={1}>
                          {ubicacion} · {formatearHoraPublicacion(reporte.fecha)}
                        </Text>
                      </View>
                    </View>
                    <View className="items-end">
                      <StatusBadge
                        estado={estadoCanonico(reporte.estado, reporte.tipo_reporte)}
                        fontWeight="600"
                        paddingHorizontal={10}
                        paddingVertical={4}
                      />
                    </View>
                  </TouchableOpacity>
                );
              })
            )}
          </View>
        </View>

        <View
          className="overflow-hidden rounded-xl border bg-white"
          style={{ borderColor: finduTheme.colors.border }}>
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Configuración"
            onPress={() => Alert.alert('Configuración', 'Próximamente')}
            className="min-h-12 flex-row items-center justify-between px-4 py-3">
            <View className="flex-row items-center gap-3">
              <MaterialSymbolIcon name="settings" size={18} color={finduTheme.colors.muted} />
              <Text className="text-sm font-medium" style={{ color: finduTheme.colors.text }}>
                Configuración
              </Text>
            </View>
            <MaterialSymbolIcon name="chevron_right" size={18} color={finduTheme.colors.muted} />
          </TouchableOpacity>
          <View className="h-px" style={{ backgroundColor: finduTheme.colors.border }} />
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Cerrar sesión"
            onPress={handleLogout}
            disabled={logoutLoading}
            className="min-h-12 flex-row items-center px-4 py-3">
            {logoutLoading ? (
              <ActivityIndicator size="small" color={finduTheme.colors.error} />
            ) : (
              <MaterialSymbolIcon name="logout" size={18} color={finduTheme.colors.error} />
            )}
            <Text className="ml-3 text-sm font-medium" style={{ color: finduTheme.colors.error }}>
              Cerrar sesión
            </Text>
          </TouchableOpacity>
        </View>
      </View>
    </ScrollView>
  );
};

export default ProfileScreen;
