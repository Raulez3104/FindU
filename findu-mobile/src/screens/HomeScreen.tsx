import React, { useCallback, useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View, ScrollView } from 'react-native';
import MaterialSymbolIcon from '@/components/MaterialSymbolIcon';
import { useFocusEffect, useNavigation } from '@react-navigation/native';
import Header from '@/components/Header';
import SearchBar from '@/components/SearchBar';
import CategoryTabs from '@/components/CategoryTabs';
import RecentItems from '@/components/RecentItems';
import { listarReportes, type ReportePublico } from '@/services/reportService';
import { TabType, LostItem } from '@/types';
import { obtenerUbicaciones, type Ubicacion } from '@/services/catalogService';
import FiltrosUbicacionSheet from '@/components/FiltrosUbicacionSheet';
import { finduTheme } from '@/theme/finduTheme';
import {
  coincideUbicacion,
  esAulaReal,
  normalizarSeleccionAplicada,
  normalizarTexto,
} from '@/utils/locationFilters';
import '../../global.css';

function reporteALostItem(reporte: ReportePublico): LostItem {
  const ubicacion = reporte.ubicacion_nombre || reporte.ubicacion_otro || 'Sin ubicación';
  return {
    id: reporte.id,
    name: reporte.titulo,
    status: reporte.estado,
    statusColor: '',
    imageUrl: reporte.imageUrl,
    categoria: reporte.categoria_nombre || 'Sin categoría',
    fechaIncidente: reporte.fecha_incidente,
    fechaCreacion: reporte.fecha,
    campus: reporte.campus,
    ubicacion,
    ubicacionId: reporte.ubicacion_id,
    tipo: reporte.tipo_reporte,
    estado: reporte.estado,
    autor: reporte.administrador_nombre || reporte.usuario_nombre || null,
  };
}

const HomeScreen: React.FC = () => {
  const [selectedTab, setSelectedTab] = useState<TabType>('Todos');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [reports, setReports] = useState<LostItem[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [ubicacionesAplicadas, setUbicacionesAplicadas] = useState<Ubicacion[]>([]);
  const [filtrosAbiertos, setFiltrosAbiertos] = useState(false);
  const [avisoFiltros, setAvisoFiltros] = useState<string | null>(null);
  const [catalogoUbicaciones, setCatalogoUbicaciones] = useState<Ubicacion[] | null>(null);
  const [catalogoEstado, setCatalogoEstado] = useState<'cargando' | 'exito' | 'error'>('cargando');
  const normalizacionInicial = useRef(false);

  const handleNormalizedApplied = useCallback(
    (locations: Ubicacion[], removedPartialAulas: boolean) => {
      setUbicacionesAplicadas((current) => {
        const currentIds = current.map((location) => location.id).sort((a, b) => a - b);
        const normalizedIds = locations.map((location) => location.id).sort((a, b) => a - b);
        return currentIds.join(',') === normalizedIds.join(',') ? current : locations;
      });
      if (removedPartialAulas) {
        setAvisoFiltros(
          'Se quitaron filtros de aula parciales; solo se puede filtrar por el grupo completo Aulas o por áreas.'
        );
      }
    },
    []
  );

  useEffect(() => {
    let mounted = true;
    obtenerUbicaciones('principal')
      .then((catalog) => {
        if (mounted) {
          setCatalogoUbicaciones(catalog);
          setCatalogoEstado('exito');
        }
      })
      .catch(() => {
        if (mounted) setCatalogoEstado('error');
      });
    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (catalogoEstado !== 'exito' || catalogoUbicaciones === null || normalizacionInicial.current)
      return;
    if (catalogoUbicaciones.length === 0) return;
    const { normalized, removedPartialAulas } = normalizarSeleccionAplicada(
      ubicacionesAplicadas,
      catalogoUbicaciones
    );
    setUbicacionesAplicadas(normalized);
    normalizacionInicial.current = true;
    if (removedPartialAulas) {
      setAvisoFiltros(
        'Se quitaron filtros de aula parciales; solo se puede filtrar por el grupo completo Aulas o por áreas.'
      );
    }
  }, [catalogoEstado, catalogoUbicaciones, ubicacionesAplicadas]);

  const fetchReports = useCallback(async () => {
    try {
      setError(null);
      setLoading(true);
      const reportes = await listarReportes();
      setReports(reportes.map(reporteALostItem));
    } catch (fallo) {
      console.error('Error al obtener reportes:', fallo);
      setError('No se pudieron cargar los reportes. Revisa tu conexión.');
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void fetchReports();
    }, [fetchReports])
  );

  const busqueda = normalizarTexto(searchQuery.trim());
  const appliedForView =
    catalogoEstado === 'exito' && catalogoUbicaciones !== null
      ? normalizarSeleccionAplicada(ubicacionesAplicadas, catalogoUbicaciones).normalized
      : [];
  const filteredReports = reports.filter((reporte) => {
    const coincideTipo =
      selectedTab === 'Todos' ||
      (selectedTab === 'Perdidos' ? reporte.tipo === 'perdido' : reporte.tipo === 'encontrado');
    const coincidePorUbicacion = coincideUbicacion(reporte.ubicacionId, appliedForView);
    const coincideTexto =
      !busqueda ||
      [
        reporte.name,
        reporte.categoria,
        reporte.ubicacion,
        reporte.autor ?? '',
        reporte.estado,
      ].some((valor) => normalizarTexto(valor).includes(busqueda));
    return coincideTipo && coincidePorUbicacion && coincideTexto;
  });
  const aulasAplicadas = appliedForView.filter((ubicacion) => esAulaReal(ubicacion.nombre));
  const areasAplicadas = appliedForView.filter((ubicacion) => !esAulaReal(ubicacion.nombre));
  const cantidadChips = (aulasAplicadas.length > 0 ? 1 : 0) + areasAplicadas.length;
  const tieneFiltrosActivos =
    searchQuery.trim().length > 0 || selectedTab !== 'Todos' || cantidadChips > 0;

  const navigation = useNavigation();

  const handleItemPress = (id: number, item?: LostItem) => {
    // @ts-ignore
    navigation.navigate('ItemDetails', { id, preview: item });
  };

  const limpiarBusquedaYFiltros = () => {
    setSearchQuery('');
    setUbicacionesAplicadas([]);
    setSelectedTab('Todos');
    setAvisoFiltros(null);
  };

  return (
    <View className="flex-1" style={{ backgroundColor: finduTheme.colors.page }}>
      <Header
        onNotificationsPress={() => {
          // @ts-ignore La navegación raíz contiene la pantalla fuera de las pestañas.
          navigation.navigate('Notifications');
        }}
      />
      <ScrollView className="flex-1" contentContainerStyle={{ paddingTop: 16 }}>
        <SearchBar
          value={searchQuery}
          onChangeText={setSearchQuery}
          onClear={() => setSearchQuery('')}
          onFiltersPress={() => setFiltrosAbiertos(true)}
        />

        <CategoryTabs selected={selectedTab} onSelect={setSelectedTab} />
        {error ? <Text className="px-4 pb-2 text-red-600">{error}</Text> : null}
        {loading ? (
          <View className="items-center py-8">
            <ActivityIndicator color={finduTheme.colors.brand} />
            <Text className="mt-2" style={{ color: finduTheme.colors.muted }}>
              Cargando reportes…
            </Text>
          </View>
        ) : null}
        {!loading && error ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Reintentar carga de reportes"
            onPress={() => void fetchReports()}
            className="mx-4 min-h-12 items-center justify-center rounded-full border"
            style={{ borderColor: finduTheme.colors.dark }}>
            <Text className="font-bold" style={{ color: finduTheme.colors.dark }}>
              Reintentar
            </Text>
          </Pressable>
        ) : null}
        {avisoFiltros ? (
          <View
            accessibilityRole="alert"
            className="mx-4 mb-3 rounded-xl border px-4 py-3"
            style={{
              borderColor: finduTheme.colors.warning,
              backgroundColor: finduTheme.colors.brandSoft,
            }}>
            <Text className="text-sm leading-5" style={{ color: finduTheme.colors.dark }}>
              {avisoFiltros}
            </Text>
          </View>
        ) : null}
        {cantidadChips > 0 ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 8 }}>
            {aulasAplicadas.length > 0 ? (
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Quitar filtro Aulas"
                onPress={() =>
                  setUbicacionesAplicadas((current) =>
                    current.filter((item) => !esAulaReal(item.nombre))
                  )
                }
                className="mr-2 min-h-11 flex-row items-center rounded-full border px-4"
                style={{
                  backgroundColor: finduTheme.colors.brandSoft,
                  borderColor: finduTheme.colors.brand,
                }}>
                <Text className="font-bold" style={{ color: finduTheme.colors.dark }}>
                  Aulas
                </Text>
                <MaterialSymbolIcon
                  name="close"
                  size={16}
                  color={finduTheme.colors.dark}
                  style={{ marginLeft: 8 }}
                />
              </Pressable>
            ) : null}
            {areasAplicadas.map((ubicacion) => (
              <Pressable
                key={ubicacion.id}
                accessibilityRole="button"
                accessibilityLabel={`Quitar filtro ${ubicacion.nombre}`}
                onPress={() =>
                  setUbicacionesAplicadas((current) =>
                    current.filter((item) => item.id !== ubicacion.id)
                  )
                }
                className="mr-2 min-h-11 flex-row items-center rounded-full border px-4"
                style={{
                  backgroundColor: finduTheme.colors.card,
                  borderColor: finduTheme.colors.border,
                }}>
                <Text className="font-semibold" style={{ color: finduTheme.colors.text }}>
                  {ubicacion.nombre}
                </Text>
                <MaterialSymbolIcon
                  name="close"
                  size={16}
                  color={finduTheme.colors.muted}
                  style={{ marginLeft: 8 }}
                />
              </Pressable>
            ))}
          </ScrollView>
        ) : null}
        {tieneFiltrosActivos && filteredReports.length > 0 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="Limpiar búsqueda y filtros activos"
            onPress={limpiarBusquedaYFiltros}
            className="mx-4 mb-3 min-h-12 flex-row items-center justify-center rounded-full border px-4"
            style={{ borderColor: finduTheme.colors.dark }}>
            <MaterialSymbolIcon name="close" size={18} color={finduTheme.colors.dark} />
            <Text className="ml-2 font-bold" style={{ color: finduTheme.colors.dark }}>
              Limpiar búsqueda y filtros
            </Text>
          </Pressable>
        ) : null}
        <RecentItems
          items={filteredReports}
          onItemPress={handleItemPress}
          onClearFilters={limpiarBusquedaYFiltros}
          loading={loading}
        />
      </ScrollView>
      <FiltrosUbicacionSheet
        visible={filtrosAbiertos}
        applied={appliedForView}
        onApply={(locations) => {
          setUbicacionesAplicadas(locations);
          setAvisoFiltros(null);
          setFiltrosAbiertos(false);
        }}
        onNormalizedApplied={handleNormalizedApplied}
        onClose={() => setFiltrosAbiertos(false)}
      />
    </View>
  );
};

export default HomeScreen;
