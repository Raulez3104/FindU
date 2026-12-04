import { clienteHttp, ErrorApi, obtenerBaseUrl } from './api';
import type { InformePeriodo, TipoPeriodoInforme } from '../types/api';

function consulta(tipo: TipoPeriodoInforme, fecha: string): string {
  const parametros = new URLSearchParams({ tipo, fecha });
  return `/administradores/reportes/informes?${parametros.toString()}`;
}

export function obtenerInformePeriodo(
  tipo: TipoPeriodoInforme,
  fecha: string,
  token: string,
  signal?: AbortSignal,
): Promise<InformePeriodo> {
  return clienteHttp.get<InformePeriodo>(consulta(tipo, fecha), token, signal);
}

async function descargar(
  tipo: TipoPeriodoInforme,
  fecha: string,
  token: string,
  extension: 'pdf' | 'xlsx',
): Promise<Blob> {
  const segmento = extension === 'xlsx' ? 'excel' : 'pdf';
  const ruta = `/administradores/reportes/informes/${segmento}?${new URLSearchParams({ tipo, fecha }).toString()}`;
  let respuesta: Response;
  try {
    respuesta = await fetch(`${obtenerBaseUrl()}${ruta}`, {
      headers: {
        Accept: extension === 'pdf' ? 'application/pdf' : 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        Authorization: `Bearer ${token}`,
      },
    });
  } catch {
    throw new ErrorApi(0, 'No fue posible conectar con el servidor');
  }
  if (!respuesta.ok) {
    throw new ErrorApi(respuesta.status, respuesta.status === 401 || respuesta.status === 403
      ? 'No tienes permiso para exportar informes'
      : 'No fue posible exportar el informe');
  }
  return respuesta.blob();
}

export function descargarInformePdf(tipo: TipoPeriodoInforme, fecha: string, token: string): Promise<Blob> {
  return descargar(tipo, fecha, token, 'pdf');
}

export function descargarInformeExcel(tipo: TipoPeriodoInforme, fecha: string, token: string): Promise<Blob> {
  return descargar(tipo, fecha, token, 'xlsx');
}
