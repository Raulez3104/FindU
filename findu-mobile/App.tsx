import React, { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, Text, View } from 'react-native';
import { AuthProvider } from './src/context/AuthContext';
import AppNavigator from '@/navigation/AppNavigator';
import FlashMessage from 'react-native-flash-message';
import { loadReportFonts } from '@/fonts/reportFonts';
import { finduTheme } from '@/theme/finduTheme';

function FontLoader({ children }: { children: React.ReactNode }) {
  const [estadoFuentes, setEstadoFuentes] = useState<'cargando' | 'listo' | 'error'>('cargando');

  const cargarFuentes = useCallback(async () => {
    setEstadoFuentes('cargando');
    try {
      await loadReportFonts();
      setEstadoFuentes('listo');
    } catch {
      setEstadoFuentes('error');
    }
  }, []);

  useEffect(() => {
    void cargarFuentes();
  }, [cargarFuentes]);

  return (
    <View style={{ flex: 1 }}>
      {children}
      {estadoFuentes !== 'listo' ? (
        <View
          accessibilityLiveRegion="polite"
          style={{
            position: 'absolute',
            left: 16,
            right: 16,
            bottom: 24,
            padding: 16,
            borderRadius: 12,
            backgroundColor: finduTheme.colors.card,
            borderWidth: 1,
            borderColor: finduTheme.colors.border,
            shadowColor: '#000',
            shadowOpacity: 0.12,
            shadowRadius: 8,
            elevation: 4,
          }}>
          {estadoFuentes === 'cargando' ? (
            <View style={{ flexDirection: 'row', alignItems: 'center' }}>
              <ActivityIndicator color={finduTheme.colors.brand} />
              <Text style={{ marginLeft: 12, color: finduTheme.colors.text }}>
                Cargando iconos…
              </Text>
            </View>
          ) : (
            <>
              <Text style={{ color: finduTheme.colors.error }}>
                No se pudieron cargar los iconos.
              </Text>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel="Reintentar carga de iconos"
                onPress={() => void cargarFuentes()}
                style={{
                  marginTop: 12,
                  minHeight: 44,
                  alignItems: 'center',
                  justifyContent: 'center',
                  borderRadius: 12,
                  backgroundColor: finduTheme.colors.brand,
                }}>
                <Text style={{ color: finduTheme.colors.onDark, fontWeight: '700' }}>
                  Reintentar
                </Text>
              </Pressable>
            </>
          )}
        </View>
      ) : null}
    </View>
  );
}

export default function App() {
  return (
    <AuthProvider>
      <FontLoader>
        <AppNavigator />
      </FontLoader>
      <FlashMessage position="top" />
    </AuthProvider>
  );
}
