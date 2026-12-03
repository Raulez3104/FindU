import type { CorsOptions } from 'cors';

const ORIGENES_LOCALES = [
  'http://localhost:5173',
  'http://127.0.0.1:5173',
  'http://localhost:8081',
  'http://127.0.0.1:8081',
  'http://localhost:19006',
  'http://127.0.0.1:19006',
] as const;

function origenExacto(origen: string) {
  try {
    const url = new URL(origen);
    return `${url.protocol}//${url.host}` === origen &&
      (url.protocol === 'http:' || url.protocol === 'https:');
  } catch (_error) {
    return false;
  }
}

function leerOrigenesProduccion() {
  return (process.env.CORS_ORIGINS || '')
    .split(',')
    .map(origen => origen.trim())
    .filter(origen => {
      if (!origenExacto(origen)) return false;
      const hostname = new URL(origen).hostname;
      return hostname !== 'localhost' && hostname !== '127.0.0.1';
    });
}

function opcionesCors(): CorsOptions {
  const permitidos = process.env.NODE_ENV === 'production'
    ? leerOrigenesProduccion()
    : [...ORIGENES_LOCALES];

  return {
    origin: (origen, callback) => {
      if (origen && permitidos.includes(origen)) {
        return callback(null, true);
      }
      return callback(null, false);
    },
    methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
    allowedHeaders: ['Authorization', 'Content-Type', 'Accept'],
    optionsSuccessStatus: 204,
  };
}

export { ORIGENES_LOCALES, opcionesCors };
