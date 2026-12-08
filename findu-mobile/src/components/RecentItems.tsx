import React from 'react';
import { View, Text, TouchableOpacity, Image } from 'react-native';
import MaterialSymbolIcon from '@/components/MaterialSymbolIcon';
import { LostItem } from '@/types';
import StatusBadge from '@/components/StatusBadge';
import { finduTheme } from '@/theme/finduTheme';
import { formatearFechaPublicacionInicio, hoyCivilLaPaz } from '@/utils/calendar';

interface RecentItemsProps {
  items: LostItem[];
  onItemPress?: (id: number, item?: LostItem) => void;
  onClearFilters?: () => void;
  loading?: boolean;
}

const ESTADOS_CANONICOS = new Set(['perdido', 'encontrado', 'en_servicios', 'devuelto', 'donado']);

function normalizarEstadoInicio(estado: string | null | undefined): string | null {
  if (typeof estado !== 'string') return null;
  const normalizado = estado.trim().toLowerCase().replace(/\s+/g, '_');
  return ESTADOS_CANONICOS.has(normalizado) ? normalizado : null;
}

function estadoVisibleInicio(item: LostItem): string {
  return (
    normalizarEstadoInicio(item.estado) ??
    normalizarEstadoInicio(item.tipo) ??
    'Estado no disponible'
  );
}

const RecentItems: React.FC<RecentItemsProps> = ({
  items,
  onItemPress,
  onClearFilters,
  loading = false,
}) => {
  const hoyCivil = hoyCivilLaPaz();

  return (
    <View className="px-4 pb-24">
      {!loading && items.length === 0 && (
        <View className="items-center py-8">
          <Text className="text-center" style={{ color: finduTheme.colors.muted }}>
            No hay reportes para este filtro.
          </Text>
          {onClearFilters ? (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Limpiar búsqueda y filtros"
              onPress={onClearFilters}
              className="mt-4 min-h-12 items-center justify-center rounded-full border px-5"
              style={{ borderColor: finduTheme.colors.dark }}>
              <Text className="font-bold" style={{ color: finduTheme.colors.dark }}>
                Limpiar búsqueda y filtros
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>
      )}

      {items.map((item) => (
        <TouchableOpacity
          key={item.id}
          onPress={() => (onItemPress ? onItemPress(Number(item.id), item) : undefined)}
          accessibilityLabel={`${item.name}, ${item.categoria}, ${item.ubicacion}`}
          className="mb-4 overflow-hidden rounded-2xl border"
          style={{
            backgroundColor: finduTheme.colors.card,
            borderColor: finduTheme.colors.border,
            borderRadius: finduTheme.radius.cardIncremento2,
          }}>
          <View
            className="aspect-[4/3] w-full items-center justify-center overflow-hidden"
            style={{ backgroundColor: finduTheme.colors.imagePlaceholder }}>
            {item.imageUrl ? (
              <Image source={{ uri: item.imageUrl }} className="h-full w-full" resizeMode="cover" />
            ) : null}
          </View>

          <View className="gap-2.5 p-4">
            <View className="flex-row items-center justify-between gap-2">
              <Text
                className="flex-1 text-xs font-semibold uppercase tracking-wide"
                style={{ color: finduTheme.colors.muted }}
                numberOfLines={1}>
                {item.categoria}
              </Text>
              <View className="flex-row items-center gap-1.5">
                <StatusBadge
                  estado={estadoVisibleInicio(item)}
                  fontWeight="600"
                  paddingHorizontal={10}
                  paddingVertical={2}
                />
              </View>
            </View>
            <Text
              className="text-[17px] font-bold leading-[23px]"
              style={{ color: finduTheme.colors.text }}
              numberOfLines={2}>
              {item.name}
            </Text>
            <View className="flex-row items-center gap-1.5">
              <MaterialSymbolIcon name="location_on" size={16} color={finduTheme.colors.muted} />
              <Text
                className="flex-1 text-[13px]"
                style={{ color: finduTheme.colors.muted }}
                numberOfLines={1}>
                {item.ubicacion} · {formatearFechaPublicacionInicio(item.fechaCreacion, hoyCivil)}
              </Text>
            </View>
          </View>
        </TouchableOpacity>
      ))}
    </View>
  );
};

export default RecentItems;
