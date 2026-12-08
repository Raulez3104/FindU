// src/screens/LoginScreen.tsx
import React, { useCallback, useEffect, useState } from 'react';
import { View, Text, TouchableOpacity, Image, ActivityIndicator, Platform } from 'react-native';
import * as Google from 'expo-auth-session/providers/google';
import * as WebBrowser from 'expo-web-browser';
import { SafeAreaView } from 'react-native-safe-area-context';
import '../../global.css';
import { useAuth } from '../context/AuthContext';
import { GOOGLE_CLIENT_IDS, getGoogleClientId } from '../config/env';
import { iniciarSesionGoogle } from '../services/userService';
import { finduTheme } from '@/theme/finduTheme';

WebBrowser.maybeCompleteAuthSession();

const GOOGLE_ICON =
  'https://lh3.googleusercontent.com/COxitqgJr1sJnIDe8-jiKhxDx1FrYbtRHKJ9z_hELisAlapwE9LUPh6fcXIfb5vwpbMl4xl9H9TRFPc5NOO8Sb3VSgIBrfRYvW6cUA';

interface BotonGoogleProps {
  cargando: boolean;
  onInicio: () => void;
  onIdToken: (idToken: string) => void;
  onError: (mensaje: string) => void;
}

function BotonGoogle({ cargando, onInicio, onIdToken, onError }: BotonGoogleProps) {
  const [request, response, promptAsync] = Google.useIdTokenAuthRequest({
    clientId: GOOGLE_CLIENT_IDS.expo || undefined,
    webClientId: GOOGLE_CLIENT_IDS.web || undefined,
    iosClientId: GOOGLE_CLIENT_IDS.ios || undefined,
    androidClientId: GOOGLE_CLIENT_IDS.android || undefined,
    scopes: ['openid', 'profile', 'email'],
  });

  useEffect(() => {
    if (response?.type === 'success') {
      const idToken = response.params?.id_token ?? response.authentication?.idToken;
      if (!idToken) {
        onError('Google no devolvió un identificador válido.');
        return;
      }
      onIdToken(idToken);
    } else if (response?.type === 'error') {
      onError('No se pudo autenticar con Google.');
    } else if (response?.type === 'cancel' || response?.type === 'dismiss') {
      onError('Inicio de sesión cancelado.');
    }
  }, [response, onIdToken, onError]);

  const handlePress = async () => {
    onInicio();

    if (!request) {
      onError('Google todavía no está listo. Intenta de nuevo.');
      return;
    }

    try {
      await promptAsync();
    } catch (fallo) {
      console.error('Error al iniciar Google Auth:', fallo);
      onError('No se pudo iniciar la autenticación.');
    }
  };

  return (
    <TouchableOpacity
      onPress={handlePress}
      disabled={cargando || !request}
      accessibilityRole="button"
      accessibilityLabel="Continuar con Google"
      style={{
        minHeight: 48,
        flexDirection: 'row',
        alignItems: 'center',
        justifyContent: 'center',
        borderRadius: 12,
        backgroundColor: finduTheme.colors.dark,
        paddingHorizontal: 24,
        opacity: cargando || !request ? 0.55 : 1,
      }}>
      {cargando ? (
        <ActivityIndicator color={finduTheme.colors.onDark} />
      ) : (
        <>
          <Image source={{ uri: GOOGLE_ICON }} className="mr-3 h-6 w-6" />
          <Text
            style={{
              color: finduTheme.colors.onDark,
              fontSize: 14,
              lineHeight: 20,
              fontWeight: '600',
            }}>
            Continuar con Google
          </Text>
        </>
      )}
    </TouchableOpacity>
  );
}

function LogoMark() {
  return (
    <View
      accessibilityElementsHidden
      importantForAccessibility="no"
      style={{ width: 28, height: 28 }}>
      <View
        style={{
          position: 'absolute',
          left: 2,
          top: 2,
          width: 24,
          height: 24,
          borderRadius: 6,
          backgroundColor: finduTheme.colors.brand,
        }}
      />
      <View
        style={{
          position: 'absolute',
          left: 9,
          top: 9,
          width: 10,
          height: 3,
          backgroundColor: finduTheme.colors.dark,
        }}
      />
      <View
        style={{
          position: 'absolute',
          left: 9,
          top: 9,
          width: 3,
          height: 11,
          backgroundColor: finduTheme.colors.dark,
        }}
      />
      <View
        style={{
          position: 'absolute',
          left: 12,
          top: 14,
          width: 5,
          height: 3,
          backgroundColor: finduTheme.colors.dark,
        }}
      />
      <View
        style={{
          position: 'absolute',
          left: 16.5,
          top: 17,
          width: 3,
          height: 3,
          borderRadius: 1.5,
          backgroundColor: finduTheme.colors.dark,
        }}
      />
    </View>
  );
}

function IlustracionEditorial() {
  const [width, setWidth] = React.useState(340);
  const scale = Math.min(width, 340) / 340;
  const s = (value: number) => value * scale;

  return (
    <View
      accessibilityLabel="Ilustración geométrica de objetos perdidos"
      onLayout={(event) => setWidth(Math.min(event.nativeEvent.layout.width, 340))}
      style={{
        width: '100%',
        maxWidth: 340,
        aspectRatio: 340 / 220,
        alignSelf: 'center',
        position: 'relative',
      }}>
      <View
        style={{
          position: 'absolute',
          left: s(16),
          top: s(16),
          width: s(308),
          height: s(188),
          borderRadius: s(20),
          borderWidth: s(2),
          borderStyle: 'dashed',
          borderColor: '#2C3038',
          backgroundColor: finduTheme.colors.darkCard,
        }}
      />
      <View
        style={{
          position: 'absolute',
          left: s(46 + 24),
          top: s(44),
          width: s(44),
          height: s(22),
          borderTopLeftRadius: s(14),
          borderTopRightRadius: s(14),
          borderWidth: s(3),
          borderBottomWidth: 0,
          borderColor: '#F8F9FA',
        }}
      />
      <View
        style={{
          position: 'absolute',
          left: s(46 + 10),
          top: s(44 + 20),
          width: s(72),
          height: s(96),
          borderRadius: s(18),
          backgroundColor: '#FFFFFF',
        }}
      />
      <View
        style={{
          position: 'absolute',
          left: s(46 + 22),
          top: s(44 + 64),
          width: s(48),
          height: s(36),
          borderRadius: s(8),
          backgroundColor: finduTheme.colors.brand,
        }}
      />
      <View
        style={{
          position: 'absolute',
          left: s(46 + 30),
          top: s(44 + 72),
          width: s(32),
          height: s(4),
          borderRadius: s(2),
          backgroundColor: '#FFFFFF',
        }}
      />
      <View
        style={{
          position: 'absolute',
          left: s(46 + 40),
          top: s(44 + 34),
          width: s(12),
          height: s(12),
          borderRadius: s(6),
          backgroundColor: finduTheme.colors.dark,
        }}
      />
      <View
        style={{
          position: 'absolute',
          left: s(176),
          top: s(36),
          width: s(76),
          height: s(56),
          borderTopLeftRadius: s(12),
          borderBottomLeftRadius: s(12),
          backgroundColor: '#FFFFFF',
        }}
      />
      <View
        style={{
          position: 'absolute',
          left: s(252),
          top: s(36),
          width: 0,
          height: 0,
          borderTopWidth: s(28),
          borderBottomWidth: s(28),
          borderLeftWidth: s(28),
          borderTopColor: 'transparent',
          borderBottomColor: 'transparent',
          borderLeftColor: '#FFFFFF',
        }}
      />
      <View
        style={{
          position: 'absolute',
          left: s(176 + 76),
          top: s(36 + 22),
          width: s(12),
          height: s(12),
          borderRadius: s(6),
          backgroundColor: finduTheme.colors.brand,
        }}
      />
      <View
        style={{
          position: 'absolute',
          left: s(176 + 16),
          top: s(36 + 18),
          width: s(42),
          height: s(5),
          borderRadius: s(2.5),
          backgroundColor: finduTheme.colors.dark,
        }}
      />
      <View
        style={{
          position: 'absolute',
          left: s(176 + 16),
          top: s(36 + 31),
          width: s(28),
          height: s(5),
          borderRadius: s(2.5),
          backgroundColor: finduTheme.colors.brand,
        }}
      />
      <View
        style={{
          position: 'absolute',
          left: s(168 + 6),
          top: s(118 + 6),
          width: s(44),
          height: s(44),
          borderRadius: s(22),
          backgroundColor: '#FFFFFF',
        }}
      />
      <View
        style={{
          position: 'absolute',
          left: s(168 + 20),
          top: s(118 + 20),
          width: s(16),
          height: s(16),
          borderRadius: s(8),
          backgroundColor: finduTheme.colors.brand,
        }}
      />
      <View
        style={{
          position: 'absolute',
          left: s(168 + 46),
          top: s(118 + 22),
          width: s(68),
          height: s(12),
          borderRadius: s(4),
          backgroundColor: '#FFFFFF',
        }}
      />
      <View
        style={{
          position: 'absolute',
          left: s(168 + 86),
          top: s(118 + 34),
          width: s(10),
          height: s(14),
          borderRadius: s(2),
          backgroundColor: '#FFFFFF',
        }}
      />
      <View
        style={{
          position: 'absolute',
          left: s(168 + 102),
          top: s(118 + 34),
          width: s(10),
          height: s(10),
          borderRadius: s(2),
          backgroundColor: '#FFFFFF',
        }}
      />
    </View>
  );
}

const LoginScreen: React.FC = () => {
  const { login, mensajeSesion, limpiarMensajeSesion } = useAuth();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const clienteGoogle = getGoogleClientId();
  const googleConfigurado =
    Platform.OS === 'web'
      ? Boolean(GOOGLE_CLIENT_IDS.web)
      : Boolean(clienteGoogle || GOOGLE_CLIENT_IDS.expo);

  const informarError = useCallback((mensaje: string) => {
    setError(mensaje);
    setLoading(false);
  }, []);

  const iniciarGoogle = useCallback(() => {
    limpiarMensajeSesion();
    setError(null);
    setLoading(true);
  }, [limpiarMensajeSesion]);

  const canjearIdToken = useCallback(
    async (idToken: string) => {
      setError(null);
      try {
        const sesion = await iniciarSesionGoogle(idToken);
        await login(sesion);
      } catch (fallo) {
        console.error('Error al iniciar sesión con Google:', fallo);
        informarError('No se pudo completar el inicio de sesión.');
      }
    },
    [informarError, login]
  );

  const aviso = error ?? mensajeSesion;

  return (
    <SafeAreaView style={{ flex: 1, backgroundColor: finduTheme.colors.page }}>
      <Image
        source={require('../../assets/images/fondo-login.png')}
        resizeMode="stretch"
        style={{
          position: 'absolute',
          top: 0,
          right: 0,
          bottom: 0,
          left: 0,
          width: '100%',
          height: '100%',
        }}
        accessible={false}
      />
      <View
        className="flex-1 justify-between px-4"
        style={{
          paddingTop: 16,
          paddingBottom: 24,
        }}>
        <View className="flex-row items-center justify-between">
          <View className="flex-row items-center">
            <View className="mr-2.5">
              <LogoMark />
            </View>
            <Text
              style={{
                color: finduTheme.colors.text,
                fontSize: 22,
                lineHeight: 28,
                fontWeight: '800',
              }}>
              FindU
            </Text>
          </View>
          <View
            style={{
              borderWidth: 1,
              borderColor: finduTheme.colors.border,
              borderRadius: 9999,
              backgroundColor: finduTheme.colors.page,
              paddingHorizontal: 12,
              paddingVertical: 4,
            }}>
            <Text
              style={{
                color: finduTheme.colors.text,
                fontSize: 11,
                lineHeight: 14,
                fontWeight: '500',
                letterSpacing: 0.22,
              }}>
              UNIFRANZ
            </Text>
          </View>
        </View>

        <View className="flex-1 justify-center">
          <View className="mx-auto mb-6 w-full max-w-[340px]">
            <IlustracionEditorial />
          </View>
          <Text
            style={{
              color: finduTheme.colors.text,
              fontSize: 28,
              lineHeight: 34,
              fontWeight: '800',
            }}>
            Tu campus. Tus objetos. FindU.
          </Text>
          <Text
            className="mt-3 max-w-[340px]"
            style={{ color: finduTheme.colors.muted, fontSize: 14, lineHeight: 20 }}>
            Acceso institucional exclusivo para reportar y recuperar objetos dentro del campus
            universitario.
          </Text>
        </View>

        {googleConfigurado ? (
          <BotonGoogle
            cargando={loading}
            onInicio={iniciarGoogle}
            onIdToken={canjearIdToken}
            onError={informarError}
          />
        ) : (
          <>
            <View
              style={{
                minHeight: 48,
                flexDirection: 'row',
                alignItems: 'center',
                justifyContent: 'center',
                borderRadius: 12,
                backgroundColor: finduTheme.colors.dark,
                paddingHorizontal: 24,
              }}>
              <Image source={{ uri: GOOGLE_ICON }} className="mr-3 h-6 w-6" />
              <Text className="text-sm font-semibold" style={{ color: finduTheme.colors.onDark }}>
                Continuar con Google
              </Text>
            </View>
            <Text className="mt-4 text-center text-sm text-amber-700">
              Falta configurar el client ID de Google para esta plataforma. Define
              {Platform.OS === 'web'
                ? ' EXPO_PUBLIC_GOOGLE_WEB_CLIENT_ID'
                : ' EXPO_PUBLIC_GOOGLE_ANDROID_CLIENT_ID/IOS_CLIENT_ID'}{' '}
              en el archivo `.env` de FindU y reinicia Expo.
            </Text>
          </>
        )}

        {loading && (
          <Text
            accessibilityLiveRegion="polite"
            className="mt-3 text-center"
            style={{ color: finduTheme.colors.muted }}>
            Autenticando con Google...
          </Text>
        )}
        {aviso && (
          <Text
            accessibilityLiveRegion="polite"
            accessibilityRole="alert"
            className="mt-3 text-center"
            style={{ color: finduTheme.colors.error }}>
            {aviso}
          </Text>
        )}
      </View>
    </SafeAreaView>
  );
};

export default LoginScreen;
