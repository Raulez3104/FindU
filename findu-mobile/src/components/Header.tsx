import React from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import MaterialSymbolIcon from '@/components/MaterialSymbolIcon';
import { finduTheme } from '@/theme/finduTheme';

interface HeaderProps {
  onNotificationsPress: () => void;
}

const Header: React.FC<HeaderProps> = ({ onNotificationsPress }) => {
  return (
    <View
      style={{
        backgroundColor: finduTheme.colors.card,
        paddingHorizontal: 16,
        height: 56,
        borderBottomWidth: 1,
        borderBottomColor: finduTheme.colors.border,
      }}>
      <View className="h-full flex-row items-center justify-between">
        <View className="flex-row items-center gap-2">
          <Text style={{ color: finduTheme.colors.text, fontSize: 19, fontWeight: '800' }}>
            FindU
          </Text>
          <View
            style={{
              paddingHorizontal: 8,
              paddingVertical: 2,
              borderRadius: 6,
              borderWidth: 1,
              borderColor: finduTheme.colors.border,
              backgroundColor: finduTheme.colors.page,
            }}>
            <Text
              style={{
                color: finduTheme.colors.muted,
                fontSize: 10,
                lineHeight: 14,
                fontWeight: '700',
                letterSpacing: 1,
              }}>
              UNIFRANZ
            </Text>
          </View>
        </View>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Abrir notificaciones"
          onPress={onNotificationsPress}
          className="h-11 w-11 items-center justify-center rounded-xl"
          style={{ backgroundColor: 'transparent' }}>
          <MaterialSymbolIcon name="notifications" size={22} color={finduTheme.colors.muted} />
        </TouchableOpacity>
      </View>
    </View>
  );
};

export default Header;
