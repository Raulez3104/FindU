import { api } from './api';

export interface Notificacion {
  id: number;
  titulo: string;
  mensaje: string;
  tipo: string;
  reporte_relacionado_id: number | null;
  leido: boolean;
  fecha_creacion: string;
}

export interface CursorNotificaciones {
  fecha: string;
  id: number;
}

export interface PaginaNotificaciones {
  notificaciones: Notificacion[];
  siguiente_cursor: CursorNotificaciones | null;
}

export async function listarNotificaciones(
  cursor?: CursorNotificaciones,
  limite = 20
): Promise<PaginaNotificaciones> {
  const { data } = await api.get<PaginaNotificaciones>('/notificaciones', {
    params: {
      limite,
      ...(cursor
        ? {
            cursor_fecha: cursor.fecha,
            cursor_id: cursor.id,
          }
        : {}),
    },
  });
  return data;
}

export async function marcarNotificacionLeida(id: number): Promise<{ id: number; leido: true }> {
  const { data } = await api.patch<{ id: number; leido: true }>(`/notificaciones/${id}/leida`, {});
  return data;
}
