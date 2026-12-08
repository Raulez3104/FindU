import React from 'react';
import { Text, View } from 'react-native';
import { finduTheme } from '@/theme/finduTheme';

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
        esUsuario ? 'self-end rounded-br-md' : 'self-start rounded-bl-md'
      }`}
      style={{
        backgroundColor: esUsuario
          ? finduTheme.colors.brandSoft
          : esError
            ? finduTheme.colors.errorSoft
            : finduTheme.colors.card,
        borderColor: !esUsuario
          ? esError
            ? finduTheme.colors.error
            : finduTheme.colors.border
          : undefined,
        borderWidth: !esUsuario ? 1 : 0,
      }}
      accessibilityLabel={`${esUsuario ? 'Tú' : 'Asistente'}: ${contenido}`}>
      <Text
        className="text-base leading-6"
        style={{
          color: esError ? finduTheme.colors.error : finduTheme.colors.text,
        }}>
        {contenido}
      </Text>
    </View>
  );
}
