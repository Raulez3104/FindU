import type {
  EstadoReclamo,
  PaginaReclamos,
  RespuestaResolverReclamo,
} from '../types/api';
import { clienteHttp } from './api';
import { restaurarSesion } from './authService';

interface ParametrosListado {
  readonly estado?: EstadoReclamo;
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
  estado = 'pendiente',
  limite = 20,
  cursorId,
}: ParametrosListado = {}): Promise<PaginaReclamos> {
  const parametros = new URLSearchParams({
    estado,
    limite: String(limite),
  });
  if (cursorId !== undefined) {
    parametros.set('cursor_id', String(cursorId));
  }
  return clienteHttp.get<PaginaReclamos>(
    `/administradores/reclamos?${parametros.toString()}`,
    resolverToken(),
  );
}

export async function resolverReclamo(
  id: number,
  estado: Extract<EstadoReclamo, 'aprobado' | 'rechazado'>,
): Promise<RespuestaResolverReclamo> {
  return clienteHttp.put<RespuestaResolverReclamo>(
    `/reclamos/${encodeURIComponent(String(id))}`,
    { estado },
    resolverToken(),
  );
}
