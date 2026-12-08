import React from 'react';
import { Text, type TextProps } from 'react-native';

const CODEPOINTS = {
  add_a_photo: 0xe439,
  add_circle: 0xe990,
  apartment: 0xea40,
  arrow_back: 0xe5c4,
  arrow_forward: 0xe5c8,
  assignment: 0xe85d,
  calendar_today: 0xe935,
  category: 0xe72c,
  check_circle: 0xf0be,
  chevron_left: 0xe5cb,
  chevron_right: 0xe5cc,
  cloud_off: 0xe2c1,
  close: 0xe5cd,
  edit: 0xf097,
  error_outline: 0xf8b6,
  expand_more: 0xe5cf,
  image: 0xe3f4,
  home: 0xe9b2,
  location_on: 0xf1db,
  lock: 0xe899,
  radio_button_checked: 0xe837,
  radio_button_unchecked: 0xe836,
  search: 0xef7a,
  shopping_bag: 0xf1cc,
  notifications: 0xe7f5,
  notifications_off: 0xe7f6,
  refresh: 0xe5d5,
  info: 0xe88e,
  person: 0xf0d3,
  send: 0xe163,
  settings: 0xe8b8,
  smart_toy: 0xf06c,
  tune: 0xe429,
  logout: 0xe9ba,
  more_horiz: 0xe5d3,
  share: 0xe80d,
  task_alt: 0xe2e6,
  visibility: 0xe8f4,
  visibility_off: 0xe8f5,
  zoom_in: 0xe8ff,
} as const;

const ALIASES = {
  'add-circle-outline': 'add_a_photo',
  'arrow-back': 'arrow_back',
  'camera-outline': 'add_a_photo',
  'checkmark-circle': 'check_circle',
  'checkmark-circle-outline': 'check_circle',
  'chevron-back': 'chevron_left',
  'chevron-forward': 'chevron_right',
  'chevron-down': 'expand_more',
  'chevron-up': 'expand_more',
  'cloud-off': 'cloud_off',
  'map-pin': 'location_on',
  'alert-circle-outline': 'error_outline',
  'share-2': 'share',
  x: 'close',
} as const;

type MaterialSymbolName = keyof typeof CODEPOINTS | keyof typeof ALIASES;

interface MaterialSymbolIconProps extends Omit<TextProps, 'children'> {
  name: MaterialSymbolName | string;
  size?: number;
  color?: string;
  variant?: 'outlined' | 'filled';
}

export default function MaterialSymbolIcon({
  name,
  size = 24,
  color,
  variant = 'outlined',
  style,
  ...props
}: MaterialSymbolIconProps) {
  const canonicalName = (
    name in ALIASES ? ALIASES[name as keyof typeof ALIASES] : name
  ) as keyof typeof CODEPOINTS;
  const codepoint = CODEPOINTS[canonicalName];
  if (!codepoint) {
    return null;
  }
  return (
    <Text
      {...props}
      accessibilityRole="image"
      style={[
        {
          color,
          fontFamily:
            variant === 'filled'
              ? 'MaterialSymbolsOutlined_400_FILL1'
              : 'MaterialSymbolsOutlined_400_FILL0',
          fontSize: size,
          lineHeight: size,
        },
        style,
      ]}>
      {String.fromCodePoint(codepoint)}
    </Text>
  );
}
