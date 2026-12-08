import React from 'react';
import {
  ActivityIndicator,
  Platform,
  Pressable,
  Text,
  type GestureResponderEvent,
  View,
} from 'react-native';
import MaterialSymbolIcon from '@/components/MaterialSymbolIcon';
import {
  createBottomTabNavigator,
  type BottomTabBarButtonProps,
} from '@react-navigation/bottom-tabs';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { NavigationContainer } from '@react-navigation/native';

import HomeScreen from '@/screens/HomeScreen';
import ReportScreen from '@/screens/ReportScreen';
import ProfileScreen from '@/screens/ProfileScreen';
import LoginScreen from '@/screens/LoginScreen';
import ItemDetailsScreen from '@/screens/ItemDetailsScreen';
import ChatbotScreen from '@/screens/ChatbotScreen';
import NotificationScreen from '@/screens/NotificationScreen';
import { useAuth } from '@/context/AuthContext';
import { finduTheme } from '@/theme/finduTheme';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { obtenerEstadoReporte } from '@/navigation/reportExitRegistry';

const Tab = createBottomTabNavigator();
const Stack = createNativeStackNavigator();

const TAB_LABELS = {
  Home: 'Inicio',
  Report: 'Reportar',
  Chatbot: 'Asistente',
  Profile: 'Perfil',
} as const;

type TabBarButtonProps = BottomTabBarButtonProps & {
  'aria-label'?: string;
  'aria-selected'?: boolean;
  role?: string;
};

type TabPressEvent = React.MouseEvent<HTMLAnchorElement, MouseEvent> | GestureResponderEvent;

function TabBarButton({
  'aria-label': ariaLabel,
  'aria-selected': ariaSelected,
  accessibilityLabel,
  accessibilityState,
  children,
  href,
  onLongPress,
  onPress,
  role,
  style,
  testID,
  ...rest
}: TabBarButtonProps) {
  const TabPressable = Pressable as React.ComponentType<
    Omit<React.ComponentProps<typeof Pressable>, 'ref'> & {
      'aria-label'?: string;
      'aria-selected'?: boolean;
      href?: string;
      role?: string;
    }
  >;
  const { ref: _ref, ...pressableRest } = rest;
  void _ref;
  const selected = Boolean(ariaSelected ?? accessibilityState?.selected);
  const handlePress = (event: TabPressEvent) => {
    if (Platform.OS === 'web' && href != null) {
      const hasModifierKey =
        ('metaKey' in event && event.metaKey) ||
        ('altKey' in event && event.altKey) ||
        ('ctrlKey' in event && event.ctrlKey) ||
        ('shiftKey' in event && event.shiftKey);
      const isLeftClick = 'button' in event ? event.button == null || event.button === 0 : true;
      const isSelfTarget =
        event.currentTarget && 'target' in event.currentTarget
          ? [undefined, null, '', 'self'].includes(event.currentTarget.target)
          : true;

      if (!hasModifierKey && isLeftClick && isSelfTarget) {
        event.preventDefault();
        onPress?.(event);
      }
      return;
    }

    onPress?.(event);
  };

  return (
    <TabPressable
      {...pressableRest}
      accessibilityLabel={ariaLabel ?? accessibilityLabel}
      accessibilityRole="tab"
      accessibilityState={{ ...accessibilityState, selected }}
      aria-label={ariaLabel ?? accessibilityLabel}
      aria-selected={selected}
      href={href}
      onLongPress={onLongPress}
      onPress={handlePress}
      role={role ?? 'tab'}
      testID={testID}
      style={[
        style,
        {
          alignItems: 'center',
          alignSelf: 'center',
          borderRadius: 12,
          flexBasis: 'auto',
          flex: 0,
          flexGrow: 0,
          flexShrink: 0,
          gap: 2,
          justifyContent: 'center',
          minHeight: 44,
          minWidth: 64,
          paddingHorizontal: 12,
          paddingVertical: 6,
          backgroundColor: selected ? finduTheme.colors.brandSoft : 'transparent',
        },
      ]}>
      {children}
    </TabPressable>
  );
}

function MyTabs() {
  const insets = useSafeAreaInsets();

  return (
    <Tab.Navigator
      screenOptions={({ route }) => ({
        headerShown: false,
        tabBarShowLabel: true,
        tabBarLabelPosition: 'below-icon',
        tabBarAccessibilityLabel: TAB_LABELS[route.name as keyof typeof TAB_LABELS],
        tabBarButton: (props) => <TabBarButton {...props} />,
        tabBarStyle: {
          backgroundColor: finduTheme.colors.card,
          borderTopWidth: 1,
          borderTopColor: finduTheme.colors.border,
          height: 70 + insets.bottom,
          paddingBottom: Math.max(8, insets.bottom),
          paddingTop: 8,
          paddingHorizontal: 8,
          width: '100%',
        },
        tabBarItemStyle: {
          alignItems: 'center',
          flex: 1,
          minWidth: 64,
        },
        tabBarIcon: ({ focused }) => {
          let iconName = 'home';

          if (route.name === 'Home') {
            iconName = 'home';
          } else if (route.name === 'Report') {
            iconName = 'add_circle';
          } else if (route.name === 'Profile') {
            iconName = 'person';
          } else if (route.name === 'Chatbot') {
            iconName = 'smart_toy';
          }

          return (
            <MaterialSymbolIcon
              name={iconName}
              size={22}
              color={focused ? finduTheme.colors.brand : finduTheme.colors.muted}
              variant={
                focused && (route.name === 'Home' || route.name === 'Chatbot')
                  ? 'filled'
                  : 'outlined'
              }
              style={{
                includeFontPadding: false,
                textAlign: 'center',
                textAlignVertical: 'center',
              }}
              accessible={false}
            />
          );
        },
        tabBarLabel: ({ focused }) => (
          <Text
            style={{
              color: focused ? finduTheme.colors.brand : finduTheme.colors.muted,
              fontSize: 11,
              fontWeight: focused ? '600' : '500',
              includeFontPadding: false,
              lineHeight: 14,
              textAlign: 'center',
            }}>
            {TAB_LABELS[route.name as keyof typeof TAB_LABELS]}
          </Text>
        ),
      })}
      screenListeners={({ route }) => ({
        tabPress: (event) => {
          if (route.name === 'Report') return;
          const estadoReporte = obtenerEstadoReporte();
          if (!estadoReporte?.enfocado || !estadoReporte.dirty) return;
          event.preventDefault();
          estadoReporte.onConfirmarDescarte(route.name);
        },
      })}>
      <Tab.Screen name="Home" component={HomeScreen} />
      <Tab.Screen name="Report" component={ReportScreen} />
      <Tab.Screen name="Chatbot" component={ChatbotScreen} />
      <Tab.Screen name="Profile" component={ProfileScreen} />
    </Tab.Navigator>
  );
}

export default function AppNavigator() {
  const { user, loading } = useAuth();

  if (loading) {
    return (
      <View className="flex-1 items-center justify-center">
        <ActivityIndicator size="large" color={finduTheme.colors.brand} />
      </View>
    );
  }

  return (
    <NavigationContainer>
      {user ? (
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          <Stack.Screen name="AppTabs" component={MyTabs} />
          <Stack.Screen name="Notifications" component={NotificationScreen} />
          <Stack.Screen name="ItemDetails" component={ItemDetailsScreen} />
        </Stack.Navigator>
      ) : (
        <Stack.Navigator screenOptions={{ headerShown: false }}>
          <Stack.Screen name="Login" component={LoginScreen} />
        </Stack.Navigator>
      )}
    </NavigationContainer>
  );
}
