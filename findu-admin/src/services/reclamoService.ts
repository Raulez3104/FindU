import type {
  EstadoReclamo,
  PaginaReclamos,
  RespuestaResolverReclamo,
  ReclamoPorReporte,
} from '../types/api';
import { clienteHttp } from './api';
import { restaurarSesion } from './authService';

interface ParametrosListado {
  readonly estado?: EstadoReclamo;
  readonly reporteId?: number;
  readonly incluirAprobado?: boolean;
  readonly limite?: number;
  readonly cursorId?: number;
}

function resolverToken(): string {
  const sesion = restaurarSesion(Date.now());
  if (!sesion?.token) {
    throw new Error('No hay una sesión administrativa activa');
  }
  return sesion.token;
}

export async function listarReclamos({
  estado,
  reporteId,
  incluirAprobado,
  limite = 20,
  cursorId,
}: ParametrosListado = {}): Promise<PaginaReclamos> {
  const parametros = new URLSearchParams({ limite: String(limite) });
  if (estado !== undefined) parametros.set('estado', estado);
  if (cursorId !== undefined) {
    parametros.set('cursor_id', String(cursorId));
  }
  if (reporteId !== undefined) parametros.set('reporte_id', String(reporteId));
  if (incluirAprobado !== undefined) {
    parametros.set('incluir_aprobado', String(incluirAprobado));
  }
  return clienteHttp.get<PaginaReclamos>(
    `/administradores/reclamos?${parametros.toString()}`,
    resolverToken(),
  );
}

export async function resolverReclamo(
  id: number,
  estado: Extract<EstadoReclamo, 'rechazado'>,
): Promise<RespuestaResolverReclamo> {
  return clienteHttp.put<RespuestaResolverReclamo>(
    `/reclamos/${encodeURIComponent(String(id))}`,
    { estado },
    resolverToken(),
  );
}

export async function listarReclamosDeReporte(
  reporteId: number,
): Promise<readonly ReclamoPorReporte[]> {
  const pagina = await listarReclamos({
    reporteId,
    incluirAprobado: true,
    limite: 50,
  });
  return pagina.reclamos.filter(
    (reclamo): reclamo is ReclamoPorReporte =>
      reclamo.estado === 'pendiente' || reclamo.estado === 'aprobado',
  );
}
