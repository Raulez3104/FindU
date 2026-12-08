import React, { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  SafeAreaView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';

import ChatBubble from '@/components/ChatBubble';
import MaterialSymbolIcon from '@/components/MaterialSymbolIcon';
import {
  enviarMensajeChatbot,
  obtenerMensajeErrorChatbot,
  type MensajeHistorialChatbot,
  type PosibleCoincidencia,
} from '@/services/chatbotService';
import { finduTheme } from '@/theme/finduTheme';

type ElementoConversacion =
  | {
      id: string;
      tipo: 'mensaje';
      rol: 'usuario' | 'asistente';
      contenido: string;
      esError?: boolean;
    }
  | {
      id: string;
      tipo: 'resultados';
      resultados: PosibleCoincidencia[];
    };

const MENSAJE_INICIAL =
  'Hola. Puedo orientarte para usar FindU o buscar posibles coincidencias. Cuéntame si perdiste o encontraste un objeto y descríbelo.';
const LIMITE_ENTRADA_HISTORIAL = 500;
const LIMITE_ACUMULADO_HISTORIAL = 2000;
const LIMITE_MENSAJES_HISTORIAL = 6;

function normalizarEntradaHistorial(contenido: string): string {
  const normalizado = contenido.normalize('NFKC').trim().replace(/\s+/gu, ' ');
  if (normalizado.length <= LIMITE_ENTRADA_HISTORIAL) return normalizado;
  const truncado = normalizado.slice(0, LIMITE_ENTRADA_HISTORIAL);
  return /[\uD800-\uDBFF]$/u.test(truncado) ? truncado.slice(0, -1) : truncado;
}

function historialAcotado(elementos: ElementoConversacion[]): MensajeHistorialChatbot[] {
  const mensajes = elementos
    .filter(
      (elemento): elemento is Extract<ElementoConversacion, { tipo: 'mensaje' }> =>
        elemento.tipo === 'mensaje' && !elemento.esError
    )
    .map(({ rol, contenido }) => ({ rol, contenido: normalizarEntradaHistorial(contenido) }))
    .filter(({ contenido }) => contenido.length > 0)
    .slice(-LIMITE_MENSAJES_HISTORIAL);

  let acumulado = 0;
  return mensajes
    .reverse()
    .filter(({ contenido }) => {
      if (acumulado + contenido.length > LIMITE_ACUMULADO_HISTORIAL) return false;
      acumulado += contenido.length;
      return true;
    })
    .reverse();
}

export default function ChatbotScreen({ navigation }: { navigation: any }) {
  const [entrada, setEntrada] = useState('');
  const [enviando, setEnviando] = useState(false);
  const [elementos, setElementos] = useState<ElementoConversacion[]>([]);
  const solicitudActiva = useRef(false);
  const ciclo = useRef(0);
  const controlador = useRef<AbortController | null>(null);

  const limpiarConversacion = useCallback(() => {
    ciclo.current += 1;
    controlador.current?.abort();
    controlador.current = null;
    solicitudActiva.current = false;
    setEnviando(false);
    setEntrada('');
    setElementos([
      {
        id: `inicio-${ciclo.current}`,
        tipo: 'mensaje',
        rol: 'asistente',
        contenido: MENSAJE_INICIAL,
      },
    ]);
  }, []);

  useFocusEffect(
    useCallback(() => {
      limpiarConversacion();
      return limpiarConversacion;
    }, [limpiarConversacion])
  );

  const enviar = useCallback(async () => {
    const mensaje = entrada.normalize('NFKC').trim().replace(/\s+/gu, ' ');
    if (!mensaje || mensaje.length > 500 || solicitudActiva.current) return;

    const historial = historialAcotado(elementos);
    const cicloSolicitud = ciclo.current;
    const abortController = new AbortController();
    controlador.current = abortController;
    solicitudActiva.current = true;
    setEntrada('');
    setEnviando(true);
    setElementos((actuales) => [
      ...actuales,
      { id: `usuario-${Date.now()}`, tipo: 'mensaje', rol: 'usuario', contenido: mensaje },
    ]);

    try {
      const respuesta = await enviarMensajeChatbot(mensaje, historial, abortController.signal);
      if (ciclo.current !== cicloSolicitud) return;
      setElementos((actuales) => [
        ...actuales,
        {
          id: `asistente-${Date.now()}`,
          tipo: 'mensaje',
          rol: 'asistente',
          contenido: respuesta.respuesta,
        },
        ...(respuesta.estado === 'resultados'
          ? [
              {
                id: `resultados-${Date.now()}`,
                tipo: 'resultados' as const,
                resultados: respuesta.posibles_coincidencias,
              },
            ]
          : []),
      ]);
    } catch (error) {
      if (abortController.signal.aborted || ciclo.current !== cicloSolicitud) return;
      setElementos((actuales) => [
        ...actuales,
        {
          id: `error-${Date.now()}`,
          tipo: 'mensaje',
          rol: 'asistente',
          contenido: obtenerMensajeErrorChatbot(error),
          esError: true,
        },
      ]);
    } finally {
      if (ciclo.current === cicloSolicitud) {
        solicitudActiva.current = false;
        controlador.current = null;
        setEnviando(false);
      }
    }
  }, [elementos, entrada]);

  const renderizar = ({ item }: { item: ElementoConversacion }) => {
    if (item.tipo === 'mensaje') {
      return <ChatBubble rol={item.rol} contenido={item.contenido} esError={item.esError} />;
    }

    return (
      <View className="mb-4 gap-3">
        {item.resultados.map((reporte) => (
          <Pressable
            key={reporte.id}
            onPress={() => navigation.navigate('ItemDetails', { id: reporte.id })}
            accessibilityRole="button"
            accessibilityLabel={`Posible coincidencia: ${reporte.titulo}. Ver detalle público`}
            className="min-h-24 rounded-2xl border p-4"
            style={({ pressed }) => ({
              borderColor: finduTheme.colors.border,
              backgroundColor: finduTheme.colors.card,
              opacity: pressed ? 0.72 : 1,
            })}>
            <View
              className="self-start rounded-full px-3 py-1"
              style={{ backgroundColor: finduTheme.colors.brandSoft }}>
              <Text
                className="text-xs font-bold uppercase tracking-wide"
                style={{ color: finduTheme.colors.brand }}>
                Posible coincidencia
              </Text>
            </View>
            <Text className="mt-3 text-lg font-bold" style={{ color: finduTheme.colors.text }}>
              {reporte.titulo}
            </Text>
            <Text className="mt-1 text-sm" style={{ color: finduTheme.colors.muted }}>
              {reporte.categoria_nombre} · {reporte.campus}
            </Text>
            <Text
              className="mt-2 text-sm leading-5"
              style={{ color: finduTheme.colors.text }}
              numberOfLines={3}>
              {reporte.descripcion}
            </Text>
            <View className="mt-3 min-h-11 flex-row items-center">
              <Text className="font-bold" style={{ color: finduTheme.colors.brandHover }}>
                Ver detalle público
              </Text>
              <MaterialSymbolIcon name="chevron_right" size={20} color={finduTheme.colors.muted} />
            </View>
          </Pressable>
        ))}
      </View>
    );
  };

  const caracteresRestantes = 500 - entrada.length;

  return (
    <SafeAreaView className="flex-1" style={{ backgroundColor: finduTheme.colors.page }}>
      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View
          className="border-b px-4 py-3"
          style={{
            borderColor: finduTheme.colors.border,
            backgroundColor: finduTheme.colors.card,
          }}>
          <View className="flex-row items-center">
            <View
              className="mr-3 h-10 w-10 items-center justify-center rounded-xl"
              style={{ backgroundColor: finduTheme.colors.brand }}>
              <MaterialSymbolIcon name="smart_toy" size={22} color={finduTheme.colors.onDark} />
            </View>
            <View className="flex-1">
              <Text
                className="text-[18px] font-bold leading-6"
                style={{ color: finduTheme.colors.text }}>
                Asistente
              </Text>
              <Text
                className="mt-0.5 text-[13px] leading-[18px]"
                style={{ color: finduTheme.colors.muted }}>
                Guía para encontrar tus objetos
              </Text>
            </View>
          </View>
        </View>

        <FlatList
          data={elementos}
          renderItem={renderizar}
          keyExtractor={(item) => item.id}
          className="flex-1"
          contentContainerStyle={{ padding: 16, paddingBottom: 8 }}
          keyboardShouldPersistTaps="handled"
          ListFooterComponent={
            enviando ? (
              <View
                className="mb-3 flex-row items-center self-start rounded-2xl border px-4 py-3"
                style={{
                  borderColor: finduTheme.colors.border,
                  backgroundColor: finduTheme.colors.card,
                }}
                accessibilityLabel="El asistente está analizando">
                <ActivityIndicator size="small" color={finduTheme.colors.brand} />
                <Text className="ml-2 text-sm" style={{ color: finduTheme.colors.muted }}>
                  Analizando…
                </Text>
              </View>
            ) : null
          }
        />

        <View
          style={{
            width: '100%',
            flexShrink: 0,
            borderTopWidth: 1,
            borderTopColor: finduTheme.colors.border,
            paddingHorizontal: 16,
            paddingTop: 12,
            paddingBottom: 12,
            backgroundColor: finduTheme.colors.card,
          }}>
          <View
            style={{
              alignItems: 'flex-end',
              flexDirection: 'row',
              gap: 8,
              minWidth: 0,
              width: '100%',
            }}>
            <TextInput
              value={entrada}
              onChangeText={(texto) => setEntrada(texto.slice(0, 500))}
              placeholder="Describe el objeto"
              placeholderTextColor={finduTheme.colors.muted}
              multiline
              maxLength={500}
              editable={!enviando}
              accessibilityLabel="Mensaje para el asistente FindU"
              style={{
                width: 0,
                minWidth: 0,
                minHeight: 48,
                maxHeight: 112,
                flexBasis: 0,
                flexGrow: 1,
                flexShrink: 1,
                borderColor: finduTheme.colors.border,
                borderWidth: 1,
                borderRadius: finduTheme.radius.input,
                backgroundColor: finduTheme.colors.page,
                color: finduTheme.colors.text,
                fontSize: 16,
                lineHeight: 20,
                paddingHorizontal: 16,
                paddingVertical: 12,
                textAlignVertical: 'top',
              }}
              onSubmitEditing={() => void enviar()}
              blurOnSubmit={false}
            />
            <TouchableOpacity
              onPress={() => void enviar()}
              disabled={enviando || entrada.trim().length === 0}
              activeOpacity={0.72}
              accessibilityRole="button"
              accessibilityLabel="Enviar mensaje"
              accessibilityState={{ disabled: enviando || entrada.trim().length === 0 }}
              style={{
                width: 96,
                minWidth: 96,
                height: 48,
                flexShrink: 0,
                flexGrow: 0,
                alignItems: 'center',
                justifyContent: 'center',
                flexDirection: 'row',
                gap: 8,
                paddingHorizontal: 12,
                borderRadius: finduTheme.radius.input,
                backgroundColor: finduTheme.colors.brand,
              }}>
              <Text
                style={{
                  color: finduTheme.colors.onDark,
                  fontSize: 14,
                  lineHeight: 20,
                  fontWeight: '600',
                }}>
                Enviar
              </Text>
              <MaterialSymbolIcon
                name="send"
                size={20}
                color={finduTheme.colors.onDark}
                accessible={false}
              />
            </TouchableOpacity>
          </View>
          <Text
            className="mt-1 text-right text-xs"
            style={{
              color: caracteresRestantes < 40 ? finduTheme.colors.error : finduTheme.colors.muted,
            }}>
            {caracteresRestantes} caracteres
          </Text>
          <Text className="mt-1 text-xs leading-4" style={{ color: finduTheme.colors.muted }}>
            Las sugerencias no confirman propiedad. La conversación se limpia al salir.
          </Text>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
