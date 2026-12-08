import express from 'express';
import request from 'supertest';
import type { NextFunction, Request, Response } from 'express';

function cargarRutas() {
  jest.resetModules();
  process.env.NODE_ENV = 'development';
  const uploadMiddleware = jest.fn((req: Request, _res: Response, next: NextFunction) => {
    (req as { uploadTouched?: boolean }).uploadTouched = true;
    next();
  });
  const uploadSingle = jest.fn(() => uploadMiddleware);

  jest.doMock('../controllers/reportController', () => ({
    crear: jest.fn((_req, res) => res.status(201).json({ ok: true })),
    obtenerTodos: jest.fn((_req, res) => res.sendStatus(200)),
    obtenerEstadisticas: jest.fn((_req, res) => res.sendStatus(200)),
    obtenerPorUsuario: jest.fn((_req, res) => res.sendStatus(200)),
    obtenerPorId: jest.fn((_req, res) => res.sendStatus(200)),
    obtenerCoincidencias: jest.fn((_req, res) => res.sendStatus(200)),
    desactivar: jest.fn((_req, res) => res.sendStatus(200)),
    reactivar: jest.fn((_req, res) => res.sendStatus(200)),
  }));
  jest.doMock('../controllers/reclamoController', () => ({
    crear: jest.fn((_req, res) => res.sendStatus(201)),
    obtenerPropio: jest.fn((_req, res) => res.sendStatus(200)),
  }));
  jest.doMock('../controllers/catalogController', () => ({
    obtenerCategorias: jest.fn((_req, res) => res.sendStatus(200)),
    obtenerUbicaciones: jest.fn((_req, res) => res.sendStatus(200)),
    obtenerCampus: jest.fn((_req, res) => res.sendStatus(200)),
  }));
  jest.doMock('../config/upload', () => ({
    single: uploadSingle,
  }));
  jest.doMock('../middleware/authMiddleware', () => ({
    autenticar: (req: Request, res: Response, next: NextFunction) => {
      if (req.headers.authorization !== 'Bearer test') return res.sendStatus(401);
      req.usuario = { id: 7 } as never;
      return next();
    },
    autenticarMixto: (req: Request, res: Response, next: NextFunction) => {
      if (req.headers.authorization !== 'Bearer test') return res.sendStatus(401);
      req.actor = { ambito: 'estudiante', id: 7 };
      return next();
    },
  }));
  jest.doMock('../middleware/roleMiddleware', () => ({
    autorizarLecturaMixta: (
      _req: Request,
      _res: Response,
      next: NextFunction,
    ) => next(),
  }));

  return {
    reportRoutes: require('../routes/reportRoutes'),
    catalogRoutes: require('../routes/catalogRoutes'),
    uploadMiddleware,
    reportController: require('../controllers/reportController'),
  };
}

describe('Spec 013: montaje de límites en rutas', () => {
  afterEach(() => {
    jest.resetModules();
    delete process.env.NODE_ENV;
  });

  it('preserva 401 antes del límite y 429 antes de procesar la imagen', async () => {
    const { reportRoutes, uploadMiddleware } = cargarRutas();
    const app = express();
    app.use(express.json());
    app.use('/reportes', reportRoutes);

    await request(app).post('/reportes').send({}).expect(401);

    for (let intento = 0; intento < 10; intento += 1) {
      await request(app)
        .post('/reportes')
        .set('Authorization', 'Bearer test')
        .send({})
        .expect(201);
    }

    await request(app)
      .post('/reportes')
      .set('Authorization', 'Bearer test')
      .send({})
      .expect(429);
    expect(uploadMiddleware).toHaveBeenCalledTimes(10);
  });

  it('usa la instancia compartida de lecturas en las cinco rutas reales', async () => {
    const { reportRoutes, catalogRoutes } = cargarRutas();
    const app = express();
    app.use('/reportes', reportRoutes);
    app.use('/categorias', catalogRoutes.rutasCategorias);
    app.use('/ubicaciones', catalogRoutes.rutasUbicaciones);
    const rutas = [
      '/reportes',
      '/reportes/1',
      '/reportes/stats',
      '/categorias',
      '/ubicaciones',
    ];

    for (let intento = 0; intento < 120; intento += 1) {
      await request(app).get(rutas[intento % rutas.length]).expect(200);
    }
    await request(app).get('/categorias').expect(429);
  });

  it('monta matching real después de auth y aplica 30 por minuto', async () => {
    const { reportRoutes } = cargarRutas();
    const app = express();
    app.use('/reportes', reportRoutes);

    await request(app).get('/reportes/1/coincidencias').expect(401);
    for (let intento = 0; intento < 30; intento += 1) {
      await request(app)
        .get('/reportes/1/coincidencias')
        .set('Authorization', 'Bearer test')
        .expect(200);
    }
    await request(app)
      .get('/reportes/1/coincidencias')
      .set('Authorization', 'Bearer test')
      .expect(429);
  });

  it('monta desactivación y reactivación con sus controladores y límite compartido 10/h', async () => {
    const { reportRoutes, reportController } = cargarRutas();
    const app = express();
    app.use('/reportes', reportRoutes);

    await request(app).post('/reportes/1/desactivacion').expect(401);

    for (let intento = 0; intento < 10; intento += 1) {
      await request(app)
        .post('/reportes/1/desactivacion')
        .set('Authorization', 'Bearer test')
        .send({})
        .expect(200);
    }
    await request(app)
      .post('/reportes/1/desactivacion')
      .set('Authorization', 'Bearer test')
      .send({})
      .expect(429);

    expect(reportController.desactivar).toHaveBeenCalledTimes(10);
    expect(reportController.reactivar).not.toHaveBeenCalled();
    expect(reportController.obtenerPorId).not.toHaveBeenCalled();
  });

  it('falla al importar si falta el limitador requerido', () => {
    jest.resetModules();
    jest.doMock('../config/rateLimit', () => ({
      limitadorCoincidencias: jest.fn(() => jest.fn()),
      limitadorCrearReporte: jest.fn(() => jest.fn()),
      limitadorLecturaPublicaCompartido: jest.fn(),
      limitadorReclamar: jest.fn(() => jest.fn()),
    }));
    jest.doMock('../controllers/reportController', () => ({
      crear: jest.fn(),
      obtenerTodos: jest.fn(),
      obtenerEstadisticas: jest.fn(),
      obtenerPorUsuario: jest.fn(),
      obtenerPorId: jest.fn(),
      obtenerCoincidencias: jest.fn(),
      desactivar: jest.fn(),
      reactivar: jest.fn(),
    }));

    expect(() => require('../routes/reportRoutes')).toThrow(
      /argument handler must be a function/,
    );
  });
});
