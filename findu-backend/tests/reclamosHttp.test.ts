jest.mock('../config/database', () => ({
  query: jest.fn(),
  connect: jest.fn(),
  end: jest.fn(),
}));

jest.mock('../services/reclamoService', () => ({
  crearReclamo: jest.fn(),
  obtenerReclamoPropio: jest.fn(),
  listarReclamosAdministrativos: jest.fn(),
  resolverReclamo: jest.fn(),
}));

jest.mock('../middleware/authMiddleware', () => {
  const autenticar = (req: any, res: any, next: any) => {
    if (req.headers.authorization === 'Bearer admin') {
      return res.status(403).json({ message: 'Operación administrativa no habilitada' });
    }
    if (req.headers.authorization !== 'Bearer estudiante') {
      return res.status(401).json({ message: 'Autenticación requerida' });
    }
    req.usuario = { id: 7, nombre: 'Estudiante', correo: 'x@example.invalid', foto: null };
    return next();
  };
  const autenticarAdministrador = (req: any, res: any, next: any) => {
    if (req.headers.authorization === 'Bearer estudiante') {
      return res.status(403).json({ message: 'Operación administrativa no habilitada' });
    }
    const roles: Record<string, string> = {
      'Bearer superadmin': 'superadmin',
      'Bearer admin': 'admin',
      'Bearer personal': 'personal_servicios',
    };
    const rol = roles[String(req.headers.authorization)];
    if (!rol) return res.status(401).json({ message: 'Autenticación requerida' });
    req.administrador = { id: 2, nombre: 'Admin', correo: 'admin@example.invalid', rol, activo: true };
    return next();
  };
  const autenticarMixto = (req: any, _res: any, next: any) => {
    req.actor = { id: 7, ambito: 'estudiante' };
    return next();
  };
  const bloquearRutaNoEstudiantil = (_req: any, res: any) =>
    res.status(403).json({ message: 'Operación administrativa no habilitada' });
  return {
    autenticar,
    autenticarAdministrador,
    autenticarMixto,
    bloquearRutaNoEstudiantil,
  };
});

import request = require('supertest');
import app = require('../app');
import * as reclamoService from '../services/reclamoService';

const servicio = reclamoService as jest.Mocked<typeof reclamoService>;
const fecha = '2026-11-30T12:00:00.000Z';
const reclamo = {
  id: 21,
  reporte_id: 4,
  estado: 'pendiente' as const,
  fecha_creacion: fecha,
  fecha_actualizacion: fecha,
};
const reclamoAdministrativo = {
  ...reclamo,
  reporte: { id: 4, titulo: 'Objeto', estado: 'en_servicios', activo: true },
  reclamante: { id: 7, nombre: 'Persona ficticia' },
};

describe('contrato HTTP de reclamos', () => {
  beforeEach(() => jest.clearAllMocks());

  test.each([
    ['post', '/reportes/4/reclamar'],
    ['get', '/reportes/4/reclamos'],
    ['get', '/administradores/reclamos'],
    ['put', '/reclamos/21'],
  ] as const)('%s %s exige autenticación', async (metodo, ruta) => {
    const respuesta = await request(app)[metodo](ruta);
    expect(respuesta.status).toBe(401);
  });

  test('POST acepta ausencia de cuerpo o {} y diferencia 201/200', async () => {
    servicio.crearReclamo
      .mockResolvedValueOnce({ creado: true, reclamo })
      .mockResolvedValueOnce({ creado: false, reclamo });
    const creada = await request(app).post('/reportes/4/reclamar').set('Authorization', 'Bearer estudiante');
    const existente = await request(app).post('/reportes/4/reclamar').set('Authorization', 'Bearer estudiante').send({});
    expect(creada.status).toBe(201);
    expect(creada.body).toEqual({ reclamo });
    expect(existente.status).toBe(200);
    expect(existente.body).toEqual({ reclamo, existente: true });
  });

  test.each([null, [], { extra: true }])('POST rechaza forma inválida %#', async (cuerpo) => {
    const respuesta = await request(app)
      .post('/reportes/4/reclamar')
      .set('Authorization', 'Bearer estudiante')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify(cuerpo));
    expect(respuesta.status).toBe(400);
    expect(servicio.crearReclamo).not.toHaveBeenCalled();
  });

  test('GET propio rechaza administrativos y query antes del servicio', async () => {
    expect((await request(app).get('/reportes/4/reclamos').set('Authorization', 'Bearer admin')).status).toBe(403);
    expect((await request(app).get('/reportes/4/reclamos?extra=x').set('Authorization', 'Bearer estudiante')).status).toBe(400);
  });

  test('listado permite los tres roles administrativos y bloquea estudiante', async () => {
    servicio.listarReclamosAdministrativos.mockResolvedValue({ reclamos: [], siguiente_cursor: null });
    for (const token of ['Bearer superadmin', 'Bearer admin', 'Bearer personal']) {
      expect((await request(app).get('/administradores/reclamos').set('Authorization', token)).status).toBe(200);
    }
    expect((await request(app).get('/administradores/reclamos').set('Authorization', 'Bearer estudiante')).status).toBe(403);
  });

  test('PUT permite admin/personal, bloquea superadmin y valida cuerpo', async () => {
    servicio.resolverReclamo.mockResolvedValue({
      cambiado: true,
      reclamo: reclamoAdministrativo,
    });
    expect((await request(app).put('/reclamos/21').set('Authorization', 'Bearer admin').send({ estado: 'aprobado' })).status).toBe(400);
    expect((await request(app).put('/reclamos/21').set('Authorization', 'Bearer personal').send({ estado: 'rechazado' })).status).toBe(200);
    expect((await request(app).put('/reclamos/21').set('Authorization', 'Bearer superadmin').send({ estado: 'aprobado' })).status).toBe(403);
    expect((await request(app).put('/reclamos/21').set('Authorization', 'Bearer admin').send({ estado: 'cancelado' })).status).toBe(400);
  });

  test.each(['/reportes/abc/reclamar', '/reportes/0/reclamos', '/reclamos/no/'])(
    'ID sintácticamente inválido responde 404: %s',
    async (ruta) => {
      const metodo = ruta.startsWith('/reclamos/') ? 'put' : ruta.endsWith('/reclamar') ? 'post' : 'get';
      const respuesta = await (request(app) as any)[metodo](ruta)
        .set('Authorization', ruta.startsWith('/reclamos/') ? 'Bearer admin' : 'Bearer estudiante')
        .send(ruta.startsWith('/reclamos/') ? { estado: 'aprobado' } : undefined);
      expect(respuesta.status).toBe(404);
    },
  );
});
