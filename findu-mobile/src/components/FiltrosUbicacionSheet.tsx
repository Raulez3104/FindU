import React, { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  SafeAreaView,
  ScrollView,
  Text,
  View,
} from 'react-native';
import Icon from 'react-native-vector-icons/Feather';
import { obtenerUbicaciones, type Ubicacion } from '@/services/catalogService';
import { finduTheme } from '@/theme/finduTheme';
import PrimaryButton from '@/components/PrimaryButton';
import { clasificarUbicaciones, normalizarSeleccionAplicada } from '@/utils/locationFilters';

interface Props {
  visible: boolean;
  applied: Ubicacion[];
  onApply: (locations: Ubicacion[]) => void;
  onClose: () => void;
  onNormalizedApplied?: (locations: Ubicacion[], removedPartialAulas: boolean) => void;
}

export default function FiltrosUbicacionSheet({
  visible,
  applied,
  onApply,
  onClose,
  onNormalizedApplied,
}: Props) {
  const [locations, setLocations] = useState<Ubicacion[]>([]);
  const [draft, setDraft] = useState<number[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [reload, setReload] = useState(0);
  useEffect(() => {
    if (!visible) return;
    setDraft(applied.map((location) => location.id));
    setLoading(true);
    setError(false);
    obtenerUbicaciones('principal')
      .then((catalog) => {
        setLocations(catalog);
        if (catalog.length > 0) {
          const { normalized, removedPartialAulas } = normalizarSeleccionAplicada(applied, catalog);
          setDraft(normalized.map((location) => location.id));
          onNormalizedApplied?.(normalized, removedPartialAulas);
        }
      })
      .catch(() => setError(true))
      .finally(() => setLoading(false));
  }, [visible, applied, onNormalizedApplied, reload]);

  const classification = useMemo(() => clasificarUbicaciones(locations), [locations]);

  const toggleMany = (ids: number[]) => {
    setDraft((current) => {
      const next = new Set(current);
      const allSelected = ids.length > 0 && ids.every((id) => next.has(id));
      ids.forEach((id) => (allSelected ? next.delete(id) : next.add(id)));
      return [...next];
    });
  };

  const isSelected = (id: number) => draft.includes(id);
  const clearDraft = () => setDraft([]);
  const apply = () => {
    const selectedIds = new Set(draft);
    const unique = new Map<number, Ubicacion>();
    locations.forEach((location) => {
      if (selectedIds.has(location.id)) unique.set(location.id, location);
    });
    onApply([...unique.values()]);
  };

  const renderLocation = (location: Ubicacion) => {
    const selected = isSelected(location.id);
    return (
      <Pressable
        key={location.id}
        accessibilityRole="checkbox"
        accessibilityState={{ checked: selected }}
        accessibilityLabel={location.nombre}
        onPress={() => toggleMany([location.id])}
        className="mb-2 flex-row items-center rounded-xl border px-4 py-3"
        style={{
          borderColor: selected ? finduTheme.colors.brand : finduTheme.colors.border,
          backgroundColor: selected ? finduTheme.colors.brandSoft : finduTheme.colors.card,
        }}>
        <View
          className="mr-3 h-6 w-6 items-center justify-center rounded-md border"
          style={{
            borderColor: selected ? finduTheme.colors.brand : finduTheme.colors.muted,
            backgroundColor: selected ? finduTheme.colors.brand : 'transparent',
          }}>
          {selected ? <Icon name="check" size={16} color={finduTheme.colors.dark} /> : null}
        </View>
        <Text className="flex-1 text-base" style={{ color: finduTheme.colors.text }}>
          {location.nombre}
        </Text>
      </Pressable>
    );
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <View className="flex-1 justify-end" style={{ backgroundColor: 'rgba(11,12,14,0.4)' }}>
        <SafeAreaView
          style={{
            backgroundColor: finduTheme.colors.card,
            borderTopLeftRadius: finduTheme.radius.panel,
            borderTopRightRadius: finduTheme.radius.panel,
            maxHeight: '82%',
          }}>
          <View className="px-5 pb-2 pt-5">
            <View className="mb-4 flex-row items-center justify-between">
              <Text className="text-xl font-bold" style={{ color: finduTheme.colors.text }}>
                Filtrar por ubicación
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Cerrar filtros sin aplicar"
                onPress={onClose}
                className="h-11 w-11 items-center justify-center">
                <Icon name="x" size={22} color={finduTheme.colors.muted} />
              </Pressable>
            </View>
            {loading ? (
              <View className="items-center py-10">
                <ActivityIndicator color={finduTheme.colors.brand} />
                <Text className="mt-3" style={{ color: finduTheme.colors.muted }}>
                  Cargando ubicaciones…
                </Text>
              </View>
            ) : error ? (
              <View className="items-center py-8">
                <Text className="text-center" style={{ color: finduTheme.colors.error }}>
                  No se pudieron cargar las ubicaciones.
                </Text>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel="Reintentar carga de ubicaciones"
                  onPress={() => setReload((value) => value + 1)}
                  className="mt-3 min-h-12 justify-center">
                  <Text className="font-bold" style={{ color: finduTheme.colors.dark }}>
                    Reintentar
                  </Text>
                </Pressable>
              </View>
            ) : locations.length === 0 ? (
              <Text className="py-8 text-center" style={{ color: finduTheme.colors.muted }}>
                No hay ubicaciones disponibles.
              </Text>
            ) : (
              <ScrollView style={{ maxHeight: 340 }}>
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{
                    checked:
                      classification.aulas.length > 0 &&
                      classification.aulas.every((aula) => isSelected(aula.id)),
                  }}
                  accessibilityLabel="Seleccionar todas las aulas"
                  onPress={() => toggleMany(classification.aulas.map((aula) => aula.id))}
                  className="mb-3 flex-row items-center rounded-xl border px-4 py-3"
                  style={{
                    borderColor:
                      classification.aulas.length > 0 &&
                      classification.aulas.every((aula) => isSelected(aula.id))
                        ? finduTheme.colors.brand
                        : finduTheme.colors.border,
                    backgroundColor:
                      classification.aulas.length > 0 &&
                      classification.aulas.every((aula) => isSelected(aula.id))
                        ? finduTheme.colors.brandSoft
                        : finduTheme.colors.card,
                  }}>
                  <View
                    className="mr-3 h-6 w-6 items-center justify-center rounded-md border"
                    style={{
                      borderColor: finduTheme.colors.brand,
                      backgroundColor:
                        classification.aulas.length > 0 &&
                        classification.aulas.every((aula) => isSelected(aula.id))
                          ? finduTheme.colors.brand
                          : 'transparent',
                    }}>
                    {classification.aulas.length > 0 &&
                    classification.aulas.every((aula) => isSelected(aula.id)) ? (
                      <Icon name="check" size={16} color={finduTheme.colors.dark} />
                    ) : null}
                  </View>
                  <View className="flex-1">
                    <Text className="text-base font-bold" style={{ color: finduTheme.colors.text }}>
                      Aulas
                    </Text>
                    <Text className="text-xs" style={{ color: finduTheme.colors.muted }}>
                      Todas las aulas disponibles
                    </Text>
                  </View>
                </Pressable>
                {classification.otrasAreas.map(renderLocation)}
              </ScrollView>
            )}
            <View className="flex-row gap-3 pb-2 pt-4">
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Limpiar selección de ubicaciones"
                onPress={clearDraft}
                className="min-h-12 flex-1 items-center justify-center rounded-full border"
                style={{ borderColor: finduTheme.colors.dark }}>
                <Text className="font-bold" style={{ color: finduTheme.colors.dark }}>
                  Limpiar
                </Text>
              </Pressable>
              <View className="flex-1">
                <PrimaryButton
                  title="Aplicar filtros"
                  onPress={apply}
                  disabled={loading || error}
                />
              </View>
            </View>
          </View>
        </SafeAreaView>
      </View>
    </Modal>
  );
}
