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
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useFocusEffect } from '@react-navigation/native';

import ChatBubble from '@/components/ChatBubble';
import {
  enviarMensajeChatbot,
  obtenerMensajeErrorChatbot,
  type MensajeHistorialChatbot,
  type PosibleCoincidencia,
} from '@/services/chatbotService';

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
            className="min-h-24 rounded-[20px] border border-[#E9ECEF] bg-white p-4"
            style={({ pressed }) => ({ opacity: pressed ? 0.72 : 1 })}>
            <View className="self-start rounded-full bg-[#FFF0E8] px-3 py-1">
              <Text className="text-xs font-bold uppercase tracking-wide text-[#111215]">
                Posible coincidencia
              </Text>
            </View>
            <Text className="mt-3 text-lg font-bold text-[#111215]">{reporte.titulo}</Text>
            <Text className="mt-1 text-sm text-[#5E6472]">
              {reporte.categoria_nombre} · {reporte.campus}
            </Text>
            <Text className="mt-2 text-sm leading-5 text-[#111215]" numberOfLines={3}>
              {reporte.descripcion}
            </Text>
            <View className="mt-3 min-h-11 flex-row items-center">
              <Text className="font-bold text-[#E04000]">Ver detalle público</Text>
              <Ionicons name="arrow-forward" size={18} color="#E04000" />
            </View>
          </Pressable>
        ))}
      </View>
    );
  };

  const caracteresRestantes = 500 - entrada.length;

  return (
    <SafeAreaView className="flex-1 bg-[#F8F9FA]">
      <KeyboardAvoidingView
        className="flex-1"
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
        <View className="bg-[#0B0C0E] px-5 pb-5 pt-4">
          <View className="flex-row items-center">
            <View className="mr-3 h-11 w-11 items-center justify-center rounded-full bg-[#FF4B00]">
              <Ionicons name="chatbubble-ellipses" size={23} color="#0B0C0E" />
            </View>
            <View className="flex-1">
              <Text className="text-2xl font-extrabold text-white">Asistente FindU</Text>
              <Text className="mt-1 text-sm text-[#C5CAD3]">
                Orientación y posibles coincidencias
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
                className="mb-3 flex-row items-center self-start rounded-2xl border border-[#E9ECEF] bg-white px-4 py-3"
                accessibilityLabel="El asistente está analizando">
                <ActivityIndicator size="small" color="#FF4B00" />
                <Text className="ml-2 text-sm text-[#5E6472]">Analizando…</Text>
              </View>
            ) : null
          }
        />

        <View className="border-t border-[#E9ECEF] bg-white px-4 pb-3 pt-3">
          <View className="flex-row items-end">
            <TextInput
              value={entrada}
              onChangeText={(texto) => setEntrada(texto.slice(0, 500))}
              placeholder="Describe el objeto o pregunta sobre FindU"
              placeholderTextColor="#5E6472"
              multiline
              maxLength={500}
              editable={!enviando}
              accessibilityLabel="Mensaje para el asistente FindU"
              className="mr-3 max-h-28 min-h-12 flex-1 rounded-xl border border-[#E9ECEF] bg-[#F8F9FA] px-4 py-3 text-base text-[#111215]"
              onSubmitEditing={() => void enviar()}
              blurOnSubmit={false}
            />
            <Pressable
              onPress={() => void enviar()}
              disabled={enviando || entrada.trim().length === 0}
              accessibilityRole="button"
              accessibilityLabel="Enviar mensaje"
              accessibilityState={{ disabled: enviando || entrada.trim().length === 0 }}
              className="h-12 w-12 items-center justify-center rounded-full bg-[#FF4B00]"
              style={({ pressed }) => ({
                opacity: enviando || entrada.trim().length === 0 ? 0.45 : pressed ? 0.72 : 1,
              })}>
              <Ionicons name="send" size={21} color="#0B0C0E" />
            </Pressable>
          </View>
          <Text
            className={`mt-1 text-right text-xs ${caracteresRestantes < 40 ? 'text-red-700' : 'text-[#5E6472]'}`}>
            {caracteresRestantes} caracteres
          </Text>
          <Text className="mt-1 text-xs leading-4 text-[#5E6472]">
            Las sugerencias no confirman propiedad. La conversación se limpia al salir.
          </Text>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}
