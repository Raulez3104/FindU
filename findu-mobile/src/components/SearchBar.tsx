import React from 'react';
import { View, TextInput, TouchableOpacity, Text } from 'react-native';
import MaterialSymbolIcon from '@/components/MaterialSymbolIcon';
import { finduTheme } from '@/theme/finduTheme';

interface SearchBarProps {
  value: string;
  onChangeText: (text: string) => void;
  onClear?: () => void;
  onFiltersPress?: () => void;
}

const SearchBar: React.FC<SearchBarProps> = ({ value, onChangeText, onClear, onFiltersPress }) => {
  return (
    <View
      style={{ backgroundColor: finduTheme.colors.page, paddingHorizontal: 16, paddingBottom: 16 }}>
      <View className="flex-row items-center">
        <View
          className="flex-1 flex-row items-center rounded-xl px-4"
          style={{
            minHeight: 48,
            backgroundColor: finduTheme.colors.card,
            borderColor: finduTheme.colors.border,
            borderWidth: 1,
            minWidth: 0,
          }}>
          <MaterialSymbolIcon name="search" size={20} color={finduTheme.colors.muted} />
          <TextInput
            className="ml-2 flex-1 text-sm text-gray-700"
            accessibilityLabel="Buscar por objeto, categoría o lugar"
            placeholder="Buscar por objeto, categoría o lugar..."
            value={value}
            onChangeText={onChangeText}
            placeholderTextColor={finduTheme.colors.muted}
          />
          {value && onClear ? (
            <TouchableOpacity
              accessibilityRole="button"
              accessibilityLabel="Limpiar búsqueda"
              onPress={onClear}
              className="h-11 w-11 items-center justify-center">
              <MaterialSymbolIcon name="close" size={20} color={finduTheme.colors.muted} />
            </TouchableOpacity>
          ) : null}
        </View>
        {onFiltersPress ? (
          <TouchableOpacity
            accessibilityRole="button"
            accessibilityLabel="Abrir filtros"
            onPress={onFiltersPress}
            className="ml-2 min-h-12 flex-row items-center justify-center rounded-xl border px-3.5"
            style={{ borderColor: finduTheme.colors.border }}>
            <MaterialSymbolIcon name="tune" size={18} color={finduTheme.colors.text} />
            <Text
              className="ml-1 text-[13px] font-semibold"
              style={{ color: finduTheme.colors.text }}>
              Filtros
            </Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </View>
  );
};

export default SearchBar;
