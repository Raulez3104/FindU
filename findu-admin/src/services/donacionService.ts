import { clienteHttp, ErrorApi, obtenerBaseUrl } from './api';
import type {
  DetalleProcesoDonacion,
  ElegibleDonacion,
  ProcesoDonacion,
} from '../types/api';

export interface PayloadDonacion {
  readonly destinatario: string;
  readonly fecha_entrega: string;
  readonly reporte_ids: readonly number[];
  readonly idempotencia_clave: string;
}

export function listarProcesosDonacion(
  token: string,
  desde?: string,
  hasta?: string,
): Promise<readonly ProcesoDonacion[]> {
  const parametros = new URLSearchParams();
  if (desde !== undefined) parametros.set('desde', desde);
  if (hasta !== undefined) parametros.set('hasta', hasta);
  const consulta = parametros.toString() ? `?${parametros.toString()}` : '';
  return clienteHttp.get<readonly ProcesoDonacion[]>(
    `/administradores/donaciones${consulta}`,
    token,
  );
}

export function listarElegiblesDonacion(token: string): Promise<readonly ElegibleDonacion[]> {
  return clienteHttp.get<readonly ElegibleDonacion[]>(
    '/administradores/donaciones/elegibles',
    token,
  );
}

export function obtenerDetalleProcesoDonacion(
  token: string,
  id: number,
): Promise<DetalleProcesoDonacion> {
  return clienteHttp.get<DetalleProcesoDonacion>(
    `/administradores/donaciones/${id}`,
    token,
  );
}

export function crearProcesoDonacion(
  token: string,
  payload: PayloadDonacion,
): Promise<{ readonly cambiado: boolean; readonly proceso: ProcesoDonacion }> {
  return clienteHttp.post('/administradores/donaciones', payload, token);
}

async function descargarPdf(token: string, ruta: string): Promise<Blob> {
  const respuesta = await fetch(
    `${obtenerBaseUrl()}${ruta}`,
    {
      headers: {
        Accept: 'application/pdf',
        Authorization: `Bearer ${token}`,
      },
    },
  );
  if (respuesta.status === 401 || respuesta.status === 403) {
    throw new ErrorApi(respuesta.status, 'No tienes permiso para exportar donaciones');
  }
  if (!respuesta.ok) {
    throw new ErrorApi(respuesta.status, 'No fue posible exportar las donaciones');
  }
  return respuesta.blob();
}

export function descargarTodosProcesosDonacionPdf(token: string): Promise<Blob> {
  return descargarPdf(token, '/administradores/donaciones/pdf');
}

export function descargarProcesoDonacionPdf(token: string, id: number): Promise<Blob> {
  return descargarPdf(token, `/administradores/donaciones/${id}/pdf`);
}
