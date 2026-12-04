import {
  ipKeyGenerator,
  rateLimit,
  type Options,
  type RateLimitRequestHandler,
} from 'express-rate-limit';
import type { Request, Response } from 'express';

const MENSAJE_LIMITE = 'Demasiadas solicitudes. Inténtalo de nuevo más tarde.';
const QUINCE_MINUTOS = 15 * 60 * 1000;

type OpcionesBase = Partial<Pick<Options, 'limit' | 'windowMs'>> & {
  readonly omitirEnTest?: boolean;
  readonly keyGenerator?: (req: Request) => string;
  readonly soloFallos?: boolean;
};

type AjustesLimitador = Partial<Pick<Options, 'limit' | 'windowMs'>>;
type AjustesDobles = {
  readonly primero?: AjustesLimitador;
  readonly segundo?: AjustesLimitador;
};

function handlerLimite(_req: Request, res: Response) {
  const resetTime = (_req as Request & {
    rateLimit?: { resetTime?: Date };
  }).rateLimit?.resetTime;
  const restante = resetTime
    ? Math.max(1, Math.ceil((resetTime.getTime() - Date.now()) / 1000))
    : 3600;
  res.status(429).setHeader('Retry-After', String(restante))
    .json({ message: MENSAJE_LIMITE });
}

function crearLimitador(
  opciones: OpcionesBase,
): RateLimitRequestHandler {
  const omitirEnTest = opciones.omitirEnTest ?? process.env.NODE_ENV === 'test';
  return rateLimit({
    windowMs: opciones.windowMs ?? QUINCE_MINUTOS,
    limit: opciones.limit ?? 100,
    standardHeaders: true,
    legacyHeaders: false,
    skip: () => omitirEnTest,
    keyGenerator: opciones.keyGenerator,
    skipSuccessfulRequests: opciones.soloFallos ?? false,
    handler: handlerLimite,
  });
}

function correoDeSolicitud(req: Request) {
  const cuerpo = req.body as { correo?: unknown } | undefined;
  return typeof cuerpo?.correo === 'string'
    ? cuerpo.correo.trim().toLowerCase()
    : 'correo-invalido';
}

function claveCorreo(req: Request) {
  return correoDeSolicitud(req);
}

function claveIp(req: Request) {
  return ipKeyGenerator(req.ip || 'ip-desconocida');
}

function claveUsuario(req: Request) {
  const actor = req.actor;
  if (actor) return `${actor.ambito}:${actor.id}`;
  if (req.usuario) return `estudiante:${req.usuario.id}`;
  return 'usuario-no-autenticado';
}

function claveAdministrador(req: Request) {
  const administradorId = req.administrador?.id;
  if (
    typeof administradorId !== 'number' ||
    !Number.isSafeInteger(administradorId) ||
    administradorId <= 0
  ) {
    return 'administrador-sin-identidad';
  }
  return `administrador:${administradorId}`;
}

function limitadorSugerenciaReceptores(
  omitirEnTest = false,
  ajustes: AjustesLimitador = {},
) {
  return crearLimitador({
    limit: 60,
    windowMs: 60 * 1000,
    ...ajustes,
    omitirEnTest,
    keyGenerator: claveAdministrador,
  });
}

function limitadorLoginCorreo(
  omitirEnTest?: boolean,
  ajustes: AjustesLimitador = {},
) {
  return crearLimitador({
    limit: 5,
    windowMs: QUINCE_MINUTOS,
    ...ajustes,
    omitirEnTest,
    keyGenerator: correoDeSolicitud,
    soloFallos: true,
  });
}

function limitadorLoginIp(
  omitirEnTest?: boolean,
  ajustes: AjustesLimitador = {},
) {
  return crearLimitador({
    limit: 15,
    windowMs: QUINCE_MINUTOS,
    ...ajustes,
    omitirEnTest,
    keyGenerator: claveIp,
  });
}

function limitadorLoginGoogle(
  omitirEnTest?: boolean,
  ajustes: AjustesLimitador = {},
) {
  return crearLimitador({
    limit: 20,
    windowMs: QUINCE_MINUTOS,
    ...ajustes,
    omitirEnTest,
    keyGenerator: claveIp,
  });
}

function limitadorLecturaPublica(
  omitirEnTest?: boolean,
  ajustes: AjustesLimitador = {},
) {
  return crearLimitador({
    limit: 120,
    windowMs: 60 * 1000,
    ...ajustes,
    omitirEnTest,
    keyGenerator: claveIp,
  });
}

function limitadorCrearReporte(
  omitirEnTest?: boolean,
  ajustes: AjustesDobles = {},
) {
  return combinarLimitadores(
    crearLimitador({
      limit: 10,
      windowMs: 60 * 60 * 1000,
      ...ajustes.primero,
      omitirEnTest,
      keyGenerator: claveUsuario,
    }),
    crearLimitador({
      limit: 30,
      windowMs: 24 * 60 * 60 * 1000,
      ...ajustes.segundo,
      omitirEnTest,
      keyGenerator: claveUsuario,
    }),
  );
}

function limitadorReclamar(
  omitirEnTest?: boolean,
  ajustes: AjustesLimitador = {},
) {
  return crearLimitador({
    limit: 10,
    windowMs: 60 * 60 * 1000,
    ...ajustes,
    omitirEnTest,
    keyGenerator: claveUsuario,
  });
}

function limitadorChatbot(
  omitirEnTest?: boolean,
  ajustes: AjustesDobles = {},
) {
  return combinarLimitadores(
    crearLimitador({
      limit: 20,
      windowMs: 60 * 1000,
      ...ajustes.primero,
      omitirEnTest,
      keyGenerator: claveUsuario,
    }),
    crearLimitador({
      limit: 200,
      windowMs: 24 * 60 * 60 * 1000,
      ...ajustes.segundo,
      omitirEnTest,
      keyGenerator: claveUsuario,
    }),
  );
}

function limitadorCoincidencias(
  omitirEnTest?: boolean,
  ajustes: AjustesLimitador = {},
) {
  return crearLimitador({
    limit: 30,
    windowMs: 60 * 1000,
    ...ajustes,
    omitirEnTest,
    keyGenerator: claveUsuario,
  });
}

function crearLimitadorVisibilidadEstudiante(
  omitirEnTest = process.env.NODE_ENV === 'test',
) {
  return crearLimitador({
    limit: 10,
    windowMs: 60 * 60 * 1000,
    omitirEnTest,
    keyGenerator: claveUsuario,
  });
}

const limitadorLecturaPublicaCompartido = limitadorLecturaPublica();
const limitadorVisibilidadEstudianteCompartido =
  crearLimitadorVisibilidadEstudiante();

function combinarLimitadores(
  primero: RateLimitRequestHandler,
  segundo: RateLimitRequestHandler,
): RateLimitRequestHandler {
  const combinado = ((req: Request, res: Response, next: (error?: unknown) => void) => {
    primero(req, res, error => {
      if (error) return next(error);
      return segundo(req, res, next);
    });
  }) as RateLimitRequestHandler;
  return combinado;
}

export {
  MENSAJE_LIMITE,
  limitadorLoginCorreo,
  limitadorLoginIp,
  limitadorLoginGoogle,
  limitadorLecturaPublica,
  limitadorLecturaPublicaCompartido,
  limitadorCrearReporte,
  limitadorReclamar,
  limitadorChatbot,
  limitadorCoincidencias,
  claveCorreo,
  claveIp,
  claveAdministrador,
  limitadorSugerenciaReceptores,
  limitadorVisibilidadEstudianteCompartido,
  crearLimitadorVisibilidadEstudiante,
};
