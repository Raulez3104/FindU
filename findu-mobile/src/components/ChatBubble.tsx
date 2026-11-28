import React from 'react';
import { Text, View } from 'react-native';

interface ChatBubbleProps {
  rol: 'usuario' | 'asistente';
  contenido: string;
  esError?: boolean;
}

export default function ChatBubble({ rol, contenido, esError = false }: ChatBubbleProps) {
  const esUsuario = rol === 'usuario';

  return (
    <View
      className={`mb-3 max-w-[86%] rounded-2xl px-4 py-3 ${
        esUsuario
          ? 'self-end rounded-br-md bg-[#FF4B00]'
          : esError
            ? 'self-start rounded-bl-md border border-red-200 bg-red-50'
            : 'self-start rounded-bl-md border border-[#E9ECEF] bg-white'
      }`}
      accessibilityLabel={`${esUsuario ? 'Tú' : 'Asistente'}: ${contenido}`}>
      <Text
        className={`text-base leading-6 ${
          esError ? 'text-red-800' : esUsuario ? 'text-[#0B0C0E]' : 'text-[#111215]'
        }`}>
        {contenido}
      </Text>
    </View>
  );
}
