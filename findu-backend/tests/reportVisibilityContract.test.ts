import {
  decidirReactivacionAdministrativa,
  decidirTransicionVisibilidadEstudiante,
  esEstadoOperativoElegibleParaVisibilidad,
  esVisibilidadReporte,
  PRECEDENCIA_ERRORES_REPORTE,
} from '../services/reportContract';
import { decidirOperacion } from '../services/reportContract';

describe('contrato puro de visibilidad Spec 014', () => {
  test.each(['activo', 'archivado', 'desactivado'])('reconoce visibilidad %s', (valor) => {
    expect(esVisibilidadReporte(valor)).toBe(true);
  });

  test.each([undefined, null, '', 'inactivo', 'perdido'])('rechaza visibilidad no soportada %p', (valor) => {
    expect(esVisibilidadReporte(valor)).toBe(false);
  });

  test.each(['perdido', 'encontrado'])('considera elegible el estado operativo %s', (estado) => {
    expect(esEstadoOperativoElegibleParaVisibilidad(estado)).toBe(true);
  });

  test.each(['en_servicios', 'devuelto', 'donado', undefined])('bloquea estado operativo %s', (estado) => {
    expect(esEstadoOperativoElegibleParaVisibilidad(estado)).toBe(false);
  });

  test('desactivar propio activo produce mutación', () => {
    expect(decidirTransicionVisibilidadEstudiante({
      accion: 'desactivar',
      visibilidad: 'activo',
      estado: 'perdido',
      propietarioId: 7,
      actorId: 7,
    })).toEqual({ tipo: 'mutacion', visibilidad: 'desactivado', activo: false });
  });

  test('reactivar propio desactivado produce mutación', () => {
    expect(decidirTransicionVisibilidadEstudiante({
      accion: 'reactivar',
      visibilidad: 'desactivado',
      estado: 'encontrado',
      propietarioId: 7,
      actorId: 7,
    })).toEqual({ tipo: 'mutacion', visibilidad: 'activo', activo: true });
  });

  test.each([
    ['desactivar', 'desactivado', 200],
    ['reactivar', 'activo', 200],
  ] as const)('transición repetida %s es no-op', (accion, visibilidad, status) => {
    expect(decidirTransicionVisibilidadEstudiante({
      accion,
      visibilidad,
      estado: 'perdido',
      propietarioId: 7,
      actorId: 7,
    })).toEqual({ tipo: 'sin_efecto', status, cambiado: false });
  });

  test('propietario distinto responde 403 antes del conflicto de estado', () => {
    expect(decidirTransicionVisibilidadEstudiante({
      accion: 'reactivar',
      visibilidad: 'archivado',
      estado: 'devuelto',
      propietarioId: 8,
      actorId: 7,
    })).toEqual({ tipo: 'error', status: 403 });
  });

  test('estado no elegible y archivado responden 409', () => {
    expect(decidirTransicionVisibilidadEstudiante({
      accion: 'reactivar',
      visibilidad: 'archivado',
      estado: 'perdido',
      propietarioId: 7,
      actorId: 7,
    })).toEqual({ tipo: 'error', status: 409 });
    expect(decidirTransicionVisibilidadEstudiante({
      accion: 'desactivar',
      visibilidad: 'activo',
      estado: 'devuelto',
      propietarioId: 7,
      actorId: 7,
    })).toEqual({ tipo: 'error', status: 409 });
  });

  test('reactivación administrativa solo permite archivado y rol operativo', () => {
    expect(decidirReactivacionAdministrativa('archivado', 'admin')).toEqual({ tipo: 'mutacion' });
    expect(decidirReactivacionAdministrativa('desactivado', 'admin')).toEqual({ tipo: 'error', status: 409 });
    expect(decidirReactivacionAdministrativa('archivado', 'superadmin')).toEqual({ tipo: 'error', status: 403 });
  });

  test('expone precedencia contractual sin alterar el orden', () => {
    expect(PRECEDENCIA_ERRORES_REPORTE).toEqual([401, 403, 404, 400, 404, 409]);
  });

  test('archivo conserva la visibilidad previa y desarchivo la restaura', () => {
    const base = {
      id: 42,
      activo: false,
      visibilidad: 'desactivado',
      estado: 'encontrado',
      tipo_reporte: 'encontrado',
    } as any;
    const actor = { id: 2, nombre: 'Admin', correo: 'admin@example.invalid', rol: 'admin' as const };
    const archivo = decidirOperacion({
      operacion: 'archivo',
      reporte: base,
      actor,
      payload: {},
    });
    expect(archivo).toMatchObject({
      tipo: 'mutacion',
      cambios: {
        visibilidad: 'archivado',
        visibilidad_previa_archivo: 'desactivado',
      },
    });

    const desarchivo = decidirOperacion({
      operacion: 'reactivacion',
      reporte: { ...base, activo: false, visibilidad: 'archivado', visibilidad_previa_archivo: 'desactivado' },
      actor,
      payload: {},
    });
    expect(desarchivo).toMatchObject({
      tipo: 'mutacion',
      cambios: {
        activo: false,
        visibilidad: 'desactivado',
        visibilidad_previa_archivo: null,
      },
      historial: [{ valor_anterior: 'archivado', valor_nuevo: 'desactivado' }],
    });
  });
});
