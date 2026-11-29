import React from 'react';
import { View, Text, TouchableOpacity } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';

interface HeaderProps {
  onNotificationsPress: () => void;
}

const Header: React.FC<HeaderProps> = ({ onNotificationsPress }) => {
  return (
    <View className="bg-white px-4 pb-4 pt-4 shadow-sm">
      <View className="flex-row items-center justify-between">
        <Text className="text-2xl font-bold text-gray-900">FindU Campus</Text>
        <TouchableOpacity
          accessibilityRole="button"
          accessibilityLabel="Abrir notificaciones"
          onPress={onNotificationsPress}
          className="h-12 w-12 items-center justify-center rounded-full bg-orange-50">
          <Icon name="bell" size={25} color="#0B0C0E" />
        </TouchableOpacity>
      </View>
    </View>
  );
};

export default Header;
