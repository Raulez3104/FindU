import { isAxiosError } from 'axios';

import { api } from './api';

export type RolChatbot = 'usuario' | 'asistente';

export interface MensajeHistorialChatbot {
  rol: RolChatbot;
  contenido: string;
}

export interface PosibleCoincidencia {
  id: number;
  titulo: string;
  categoria_nombre: string;
  descripcion: string;
  fecha_incidente: string;
  campus: string;
  ubicacion_nombre: string | null;
  ubicacion_otro: string | null;
  imagen: string | null;
  tipo_reporte: 'perdido' | 'encontrado';
  estado: string;
  puntuacion_similitud: number;
}

export interface RespuestaChatbot {
  estado: 'orientacion' | 'aclaracion' | 'resultados' | 'sin_resultados';
  respuesta: string;
  posibles_coincidencias: PosibleCoincidencia[];
}

export async function enviarMensajeChatbot(
  mensaje: string,
  historial: MensajeHistorialChatbot[],
  signal?: AbortSignal
): Promise<RespuestaChatbot> {
  const { data } = await api.post<RespuestaChatbot>(
    '/chatbot/mensaje',
    {
      mensaje,
      ...(historial.length > 0 ? { historial } : {}),
    },
    { signal }
  );
  return data;
}

export function obtenerMensajeErrorChatbot(error: unknown): string {
  if (isAxiosError(error)) {
    const cuerpo = error.response?.data as { code?: unknown } | undefined;
    if (cuerpo?.code === 'CHATBOT_NO_CONFIGURADO') {
      return 'El asistente no está configurado. Intenta más tarde.';
    }
    if (cuerpo?.code === 'CHATBOT_CUOTA_AGOTADA') {
      return 'El asistente alcanzó temporalmente su cuota. Intenta más tarde.';
    }
    if (cuerpo?.code === 'CHATBOT_NO_DISPONIBLE') {
      return 'El asistente no está disponible ahora. Puedes volver a intentarlo.';
    }
    if (cuerpo?.code === 'CHATBOT_MENSAJE_INVALIDO') {
      return 'Revisa que tu mensaje tenga entre 1 y 500 caracteres.';
    }
  }
  return 'No pudimos consultar el asistente. Revisa tu conexión e intenta de nuevo.';
}
