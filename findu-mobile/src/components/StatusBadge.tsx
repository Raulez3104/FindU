import React from 'react';
import { Text, View } from 'react-native';
import MaterialSymbolIcon from '@/components/MaterialSymbolIcon';
import { finduTheme, type EstadoReporte } from '@/theme/finduTheme';

interface StatusPalette {
  colors: {
    muted: string;
    border: string;
  };
  radius: {
    pill: number;
  };
  states: Record<string, { label: string; color: string; background: string }>;
}

interface StatusBadgeProps {
  estado: string;
  palette?: StatusPalette;
  iconName?: string;
  borderRadius?: number;
  fontWeight?: '400' | '500' | '600' | '700';
  iconSize?: number;
  paddingHorizontal?: number;
  paddingVertical?: number;
}

export default function StatusBadge({
  estado,
  palette,
  iconName,
  borderRadius,
  fontWeight = '700',
  iconSize = 16,
  paddingHorizontal = 10,
  paddingVertical = 5,
}: StatusBadgeProps) {
  const tema = palette ?? finduTheme;
  const key = estado.trim().toLowerCase().replace(/\s+/g, '_') as EstadoReporte;
  const presentation = tema.states[key] ?? {
    label: estado,
    color: tema.colors.muted,
    background: tema.colors.border,
  };
  return (
    <View
      accessible
      accessibilityLabel={`${presentation.label}: estado del reporte`}
      style={[
        {
          alignSelf: 'flex-start',
          backgroundColor: presentation.background,
          borderRadius: borderRadius ?? tema.radius.pill,
          paddingHorizontal,
          paddingVertical,
        },
        iconName ? { flexDirection: 'row', alignItems: 'center', gap: 6 } : null,
      ]}>
      {iconName ? (
        <MaterialSymbolIcon name={iconName} size={iconSize} color={presentation.color} />
      ) : null}
      <Text
        style={{
          color: presentation.color,
          fontSize: 12,
          lineHeight: 16,
          fontWeight,
        }}>
        {presentation.label}
      </Text>
    </View>
  );
}
