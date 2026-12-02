import { isAxiosError } from 'axios';
import { api } from './api';

export type EstadoReclamo = 'pendiente' | 'aprobado' | 'rechazado' | 'cancelado';

export interface ReclamoPropio {
  id: number;
  reporte_id: number;
  estado: EstadoReclamo;
  fecha_creacion: string;
  fecha_actualizacion: string;
}

export interface ProyeccionReclamoPropio {
  reclamos: ReclamoPropio[];
  reclamable: boolean;
  motivo_no_reclamable: 'limite_pendientes' | null;
}

interface RespuestaCrearReclamo {
  reclamo: ReclamoPropio;
  existente?: true;
}

export async function obtenerReclamoPropio(reporteId: number): Promise<ProyeccionReclamoPropio> {
  const { data } = await api.get<ProyeccionReclamoPropio>(`/reportes/${reporteId}/reclamos`);
  return data;
}

export async function crearReclamo(reporteId: number): Promise<RespuestaCrearReclamo> {
  const { data } = await api.post<RespuestaCrearReclamo>(`/reportes/${reporteId}/reclamar`, {});
  return data;
}

export function esConflictoReclamo(error: unknown): boolean {
  return isAxiosError(error) && error.response?.status === 409;
}

export function mensajeErrorReclamo(error: unknown): string {
  if (isAxiosError(error)) {
    const respuesta = error.response?.data as { message?: unknown } | undefined;
    if (typeof respuesta?.message === 'string' && respuesta.message.trim()) {
      return respuesta.message.trim();
    }
  }
  return 'No pudimos actualizar tu reclamo. Intenta de nuevo.';
}
