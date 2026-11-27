import React from 'react';
import { View, TouchableOpacity, Text } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';

const BottomNav: React.FC = () => {
  return (
    <View className="absolute bottom-0 left-0 right-0 border-t border-gray-200 bg-white px-4 py-2">
      <View className="flex-row items-center justify-around">
        <TouchableOpacity className="items-center">
          <View className="mb-1 rounded-full bg-[#fb8500] p-3">
            <Icon name="map" size={24} color="white" />
          </View>
          <Text className="text-xs font-semibold text-[#fb8500]">Mapa</Text>
        </TouchableOpacity>

        <TouchableOpacity className="items-center">
          <View className="mb-1 p-3">
            <Icon name="plus-square" size={24} color="#fb8500" />
          </View>
          <Text className="text-xs text-[#fb8500]">Reportar</Text>
        </TouchableOpacity>

        <TouchableOpacity className="items-center">
          <View className="mb-1 p-3">
            <Icon name="user" size={24} color="fb8500" />
          </View>
          <Text className="text-xs text-[#fb8500]">Perfil</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
};

export default BottomNav;
