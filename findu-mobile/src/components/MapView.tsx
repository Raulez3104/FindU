import React from 'react';
import { View, Text, Image, StyleProp, ViewStyle } from 'react-native';

interface Location {
  name: string;
  x: number;
  y: number;
  color: 'red' | 'green';
}

const locations: Location[] = [
  { name: 'Mochila', x: 100, y: 80, color: 'red' },
  { name: 'Gafas', x: 180, y: 180, color: 'red' },
  { name: 'Llaves', x: 220, y: 140, color: 'green' },
];

const MapView: React.FC = () => {
  return (
    <View className="relative mx-4 mb-6 h-80 overflow-hidden rounded-3xl">
      <Image
        source={require('../../assets/images/piso3.jpg')}
        className="h-full w-full"
        resizeMode="cover"
      />

      {/* Location Markers */}
      {locations.map((loc, idx) => {
        const markerStyle: StyleProp<ViewStyle> = {
          position: 'absolute',
          left: loc.x,
          top: loc.y,
        };

        return (
          <View key={idx} style={markerStyle}>
            <View className="mb-1 rounded-full bg-white px-3 py-1">
              <Text
                className={`text-sm font-semibold ${
                  loc.color === 'red' ? 'text-red-500' : 'text-green-500'
                }`}>
                {loc.name}
              </Text>
            </View>
            <View
              className={`h-4 w-4 ${
                loc.color === 'red' ? 'bg-red-500' : 'bg-green-500'
              } self-center rounded-full shadow-lg`}
            />
          </View>
        );
      })}
    </View>
  );
};

export default MapView;
