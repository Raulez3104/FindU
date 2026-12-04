import express from 'express';
import request from 'supertest';

import {
  MENSAJE_LIMITE,
  limitadorChatbot,
  limitadorCoincidencias,
  limitadorCrearReporte,
  limitadorLecturaPublica,
  limitadorLoginGoogle,
  limitadorLoginCorreo,
  limitadorLoginIp,
  limitadorReclamar,
  limitadorSugerenciaReceptores,
  claveIp,
} from '../config/rateLimit';

function crearAppConLimitador(
  limitador: express.RequestHandler,
  estado = 200,
) {
  const app = express();
  app.use(express.json());
  app.post('/', limitador, (_req, res) => res.status(estado).json({ ok: true }));
  return app;
}

function crearAppLogin() {
  const porCorreo = limitadorLoginCorreo(false);
  const porIp = limitadorLoginIp(false);
  const app = express();
  app.use(express.json());
  app.post('/login', porCorreo, porIp, (req, res) => {
    const correcto = req.body?.correcto === true;
    if (correcto) {
      res.once('finish', () => {
        porCorreo.resetKey(
          typeof req.body.correo === 'string'
            ? req.body.correo.trim().toLowerCase()
            : 'correo-invalido',
        );
        porIp.resetKey(claveIp(req));
      });
    }
    return res.status(correcto ? 200 : 401).json({ ok: correcto });
  });
  return app;
}

describe('Spec 013: límites focales sin BD ni servicios externos', () => {
  it('responde 429 uniforme con Retry-After y RateLimit-* en login por correo', async () => {
    const app = crearAppConLimitador(limitadorLoginCorreo(false), 401);

    for (let intento = 0; intento < 5; intento += 1) {
      await request(app)
        .post('/')
        .send({ correo: 'correo-focal@example.invalid' });
    }

    const response = await request(app)
      .post('/')
      .send({ correo: 'correo-focal@example.invalid' });

    expect(response.status).toBe(429);
    expect(response.body).toEqual({ message: MENSAJE_LIMITE });
    expect(response.headers['retry-after']).toBeDefined();
    expect(response.headers['ratelimit-limit']).toBeDefined();
    expect(response.headers['ratelimit-remaining']).toBeDefined();
  });

  it('mantiene independientes correo e IP y reinicia ambos tras éxito', async () => {
    const app = crearAppLogin();

    for (let intento = 0; intento < 4; intento += 1) {
      await request(app)
        .post('/login')
        .send({ correo: 'reinicio@example.invalid' });
    }
    await request(app)
      .post('/login')
      .send({ correo: 'reinicio@example.invalid', correcto: true })
      .expect(200);
    for (let intento = 0; intento < 5; intento += 1) {
      await request(app)
        .post('/login')
        .send({ correo: 'reinicio@example.invalid' })
        .expect(401);
    }
    await request(app)
      .post('/login')
      .send({ correo: 'reinicio@example.invalid' })
      .expect(429);

    const appIp = crearAppLogin();
    for (let intento = 0; intento < 14; intento += 1) {
      await request(appIp)
        .post('/login')
        .send({ correo: `ip-${intento}@example.invalid` })
        .expect(401);
    }
    await request(appIp)
      .post('/login')
      .send({ correo: 'ip-reinicio@example.invalid', correcto: true })
      .expect(200);
    for (let intento = 0; intento < 15; intento += 1) {
      await request(appIp)
        .post('/login')
        .send({ correo: `ip-posterior-${intento}@example.invalid` })
        .expect(401);
    }
    await request(appIp)
      .post('/login')
      .send({ correo: 'ip-posterior-extra@example.invalid' })
      .expect(429);
  });

  it('limita Google a 20 peticiones por IP', async () => {
    const app = crearAppConLimitador(limitadorLoginGoogle(false), 401);
    for (let intento = 0; intento < 20; intento += 1) {
      await request(app).post('/').send({ token: 'ficticio' }).expect(401);
    }
    await request(app).post('/').send({ token: 'ficticio' }).expect(429);
  });

  it('comparte 120 lecturas por IP entre cinco rutas', async () => {
    const limitador = limitadorLecturaPublica(false);
    const app = express();
    for (const ruta of ['/reportes', '/reportes/1', '/reportes/stats', '/categorias', '/ubicaciones']) {
      app.get(ruta, limitador, (_req, res) => res.sendStatus(200));
    }

    for (let intento = 0; intento < 120; intento += 1) {
      const rutas = ['/reportes', '/reportes/1', '/reportes/stats', '/categorias', '/ubicaciones'];
      await request(app).get(rutas[intento % rutas.length]).expect(200);
    }
    await request(app).get('/categorias').expect(429);
  });

  it('restablece el contador al expirar la ventana sin esperar tiempo real', async () => {
    jest.useFakeTimers();
    try {
      const app = crearAppConLimitador(
        limitadorReclamar(false, { limit: 1, windowMs: 1000 }),
      );

      await request(app).post('/').send({}).expect(200);
      await request(app).post('/').send({}).expect(429);
      jest.advanceTimersByTime(1001);
      await request(app).post('/').send({}).expect(200);
    } finally {
      jest.useRealTimers();
    }
  });

  it('ejercita por separado las dos ventanas de alta y chatbot', async () => {
    jest.useFakeTimers();
    try {
      const casosDobles = [
        limitadorCrearReporte(false, {
          primero: { limit: 2, windowMs: 1000 },
          segundo: { limit: 3, windowMs: 5000 },
        }),
        limitadorChatbot(false, {
          primero: { limit: 2, windowMs: 1000 },
          segundo: { limit: 3, windowMs: 5000 },
        }),
      ];

      for (const limitador of casosDobles) {
        const app = crearAppConLimitador(limitador);
        await request(app).post('/').send({}).expect(200);
        await request(app).post('/').send({}).expect(200);
        await request(app).post('/').send({}).expect(429);

        jest.advanceTimersByTime(1001);
        await request(app).post('/').send({}).expect(200);
        await request(app).post('/').send({}).expect(429);

        jest.advanceTimersByTime(4000);
        await request(app).post('/').send({}).expect(200);
      }
    } finally {
      jest.useRealTimers();
    }
  });

  it('usa la ventana por defecto de 30 por minuto para matching', async () => {
    jest.useFakeTimers();
    try {
      const app = crearAppConLimitador(limitadorCoincidencias(false));
      for (let intento = 0; intento < 30; intento += 1) {
        await request(app).post('/').send({}).expect(200);
      }
      await request(app).post('/').send({}).expect(429);
      jest.advanceTimersByTime(60 * 1000);
      await request(app).post('/').send({}).expect(200);
    } finally {
      jest.useRealTimers();
    }
  });

  it('aplica los límites de alta, reclamo, chatbot y matching', async () => {
    const casos = [
      [limitadorCrearReporte(false), 10],
      [limitadorReclamar(false), 10],
      [limitadorChatbot(false), 20],
      [limitadorCoincidencias(false), 30],
    ] as const;

    for (const [limitador, limite] of casos) {
      const app = crearAppConLimitador(limitador);
      for (let intento = 0; intento < limite; intento += 1) {
        await request(app).post('/').send({}).expect(200);
      }
      await request(app).post('/').send({}).expect(429);
    }
  });

  it('separa sugerencias por administrador, devuelve Retry-After y expira la ventana', async () => {
    jest.useFakeTimers();
    try {
      const limitador = limitadorSugerenciaReceptores(false);
      const app = express();
      app.use((req, _res, next) => {
        const id = Number(req.header('x-administrador-id'));
        req.administrador = {
          id,
          nombre: `Admin ${id}`,
          correo: `admin-${id}@example.invalid`,
          rol: 'admin',
        };
        next();
      });
      app.get('/sugerencias', limitador, (_req, res) => res.status(200).json({ ok: true }));

      for (let intento = 0; intento < 60; intento += 1) {
        await request(app).get('/sugerencias').set('x-administrador-id', '101').expect(200);
      }
      const bloqueada = await request(app)
        .get('/sugerencias')
        .set('x-administrador-id', '101')
        .expect(429);
      expect(bloqueada.headers['retry-after']).toBeDefined();
      await request(app).get('/sugerencias').set('x-administrador-id', '102').expect(200);
      jest.advanceTimersByTime(60 * 1000);
      await request(app).get('/sugerencias').set('x-administrador-id', '101').expect(200);
    } finally {
      jest.useRealTimers();
    }
  });
});
