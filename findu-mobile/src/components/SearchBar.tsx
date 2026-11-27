import React from 'react';
import { View, TextInput } from 'react-native';
import Icon from 'react-native-vector-icons/Feather';

interface SearchBarProps {
  value: string;
  onChangeText: (text: string) => void;
}

const SearchBar: React.FC<SearchBarProps> = ({ value, onChangeText }) => {
  return (
    <View className="bg-white px-4 pb-4">
      <View className="flex-row items-center rounded-full bg-gray-100 px-4 py-3">
        <Icon name="search" size={20} color="#9CA3AF" />
        <TextInput
          className="ml-2 flex-1 text-base text-gray-700"
          placeholder="Mochila en facultad de ingeniería..."
          value={value}
          onChangeText={onChangeText}
          placeholderTextColor="#9CA3AF"
        />
      </View>
    </View>
  );
};

export default SearchBar;
