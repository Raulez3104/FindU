import type { ActorAutenticado, PerfilAdministrador, PerfilUsuario } from './modelos';

declare global {
  namespace Express {
    interface Request {
      usuario?: PerfilUsuario;
      administrador?: PerfilAdministrador;
      actor?: ActorAutenticado;
    }
  }

  interface Error {
    status?: number;
  }
}

export {};
