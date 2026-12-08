import React from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { finduTheme } from '@/theme/finduTheme';

interface PrimaryButtonColors {
  brand: string;
  brandHover: string;
  onBrand: string;
  disabledBackground?: string;
  disabledText?: string;
}

interface PrimaryButtonProps {
  title: string;
  onPress: () => void;
  disabled?: boolean;
  loading?: boolean;
  colors?: PrimaryButtonColors;
  borderRadius?: number;
  fontSize?: number;
  lineHeight?: number;
  fontWeight?: '400' | '500' | '600' | '700';
  rightIcon?: React.ReactNode;
}

export default function PrimaryButton({
  title,
  onPress,
  disabled = false,
  loading = false,
  colors = {
    brand: finduTheme.colors.brand,
    brandHover: finduTheme.colors.brandHover,
    onBrand: finduTheme.colors.dark,
  },
  borderRadius = finduTheme.radius.pill,
  fontSize = 16,
  lineHeight,
  fontWeight = '700',
  rightIcon,
}: PrimaryButtonProps) {
  const inactive = disabled || loading;
  const disabledBackground = colors.disabledBackground ?? colors.brand;
  const disabledText = colors.disabledText ?? colors.onBrand;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={title}
      accessibilityState={{ disabled: inactive, busy: loading }}
      disabled={inactive}
      onPress={onPress}
      style={({ pressed }) => ({
        minHeight: 48,
        paddingHorizontal: 20,
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius,
        backgroundColor: loading
          ? colors.brand
          : disabled
            ? disabledBackground
            : pressed
              ? colors.brandHover
              : colors.brand,
      })}>
      {loading ? (
        <ActivityIndicator color={colors.onBrand} />
      ) : (
        <View style={{ flexDirection: 'row', alignItems: 'center' }}>
          <Text
            style={{
              color: inactive ? disabledText : colors.onBrand,
              fontSize,
              lineHeight,
              fontWeight,
            }}>
            {title}
          </Text>
          {rightIcon ? <View style={{ marginLeft: 8 }}>{rightIcon}</View> : null}
        </View>
      )}
    </Pressable>
  );
}
