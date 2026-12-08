import React from 'react';
import { View, TouchableOpacity, Text } from 'react-native';
import { TabType } from '@/types';
import { finduTheme } from '@/theme/finduTheme';

interface CategoryTabsProps {
  selected: TabType;
  onSelect: (tab: TabType) => void; // Cambiado de string a TabType
}

const CategoryTabs: React.FC<CategoryTabsProps> = ({ selected, onSelect }) => {
  const tabs: TabType[] = ['Todos', 'Perdidos', 'Encontrados'];

  return (
    <View style={{ marginBottom: 16, paddingHorizontal: 16 }}>
      <View className="flex-row border-b" style={{ borderColor: finduTheme.colors.border }}>
        {tabs.map((tab) => (
          <TouchableOpacity
            key={tab}
            onPress={() => onSelect(tab)}
            accessibilityRole="button"
            accessibilityState={{ selected: selected === tab }}
            accessibilityLabel={`Filtrar por ${tab}`}
            className="flex-1 items-center justify-center border-b-2 px-2"
            style={{
              minHeight: 44,
              borderBottomColor: selected === tab ? finduTheme.colors.brand : 'transparent',
            }}>
            <Text
              className={selected === tab ? 'font-semibold' : 'font-medium'}
              style={{
                color: selected === tab ? finduTheme.colors.brand : finduTheme.colors.muted,
                fontSize: 14,
                lineHeight: 20,
                fontWeight: selected === tab ? '600' : '500',
              }}>
              {tab}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
};

export default CategoryTabs;
