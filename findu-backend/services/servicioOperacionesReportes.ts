import type { PoolClient } from 'pg';

import pool = require('../config/database');
import {
  decidirOperacion,
  presentarEstado,
  validarFormaBasicaSolicitud,
  validarVerificacionDevolucion,
} from './reportContract';
import { expirarCoincidenciasPendientes } from './matchingService';
import { crearNotificacionCambioEstado } from './notificationService';
import { cerrarReclamosPendientes } from './reclamoService';
import type {
  CandidatoCierreReporte,
  DatosEdicionReporte,
  DetalleEnlaceCierre,
  EstadoPresentado,
  FilaReporte,
  OperacionAdministrativa,
  PerfilAdministrador,
  RespuestaTrazaReporte,
  ResultadoEdicionReporte,
  ResultadoMutacionReporte,
  VerificacionDevolucionA10,
} from '../types/modelos';

interface DatosDevolucionIntegrada {
  readonly nombre_receptor: string;
  readonly referencia_comprobante: string;
  readonly observacion?: string;
  readonly usuario_id?: number;
  readonly reclamo_id?: number | null;
  readonly reporte_perdido_id?: number | null;
  readonly sin_contraparte?: true | null;
  readonly motivo_sin_contraparte?: string | null;
}

function escaparIlikeLiteral(valor: string) {
  return valor.replace(/[\\%_]/g, '\\$&');
}

type IdentidadDevolucion = {
  readonly nombre_receptor: string;
  readonly referencia_comprobante: string;
  readonly observacion: string | null;
  readonly usuario_id: number | null;
  readonly reclamo_id: number | null;
  readonly reporte_perdido_id: number | null;
  readonly sin_contraparte: boolean;
  readonly motivo_sin_contraparte: string | null;
};

function normalizarIdentidadDevolucion(
  datos: Record<string, unknown>,
): IdentidadDevolucion {
  const reportePerdidoId = typeof datos.reporte_perdido_id === 'number'
    ? datos.reporte_perdido_id
    : null;
  return {
    nombre_receptor: String(datos.nombre_receptor ?? '').trim(),
    referencia_comprobante: String(datos.referencia_comprobante ?? '').trim(),
    observacion: typeof datos.observacion === 'string' && datos.observacion.trim()
      ? datos.observacion.trim()
      : null,
    usuario_id: typeof datos.usuario_id === 'number' ? datos.usuario_id : null,
    reclamo_id: typeof datos.reclamo_id === 'number' ? datos.reclamo_id : null,
    reporte_perdido_id: reportePerdidoId,
    sin_contraparte: reportePerdidoId === null,
    motivo_sin_contraparte:
      reportePerdidoId === null && typeof datos.motivo_sin_contraparte === 'string'
        ? datos.motivo_sin_contraparte.trim() || null
        : null,
  };
}

function mismaIdentidadDevolucion(
  izquierda: IdentidadDevolucion,
  derecha: IdentidadDevolucion,
): boolean {
  return izquierda.nombre_receptor === derecha.nombre_receptor &&
    izquierda.referencia_comprobante === derecha.referencia_comprobante &&
    izquierda.observacion === derecha.observacion &&
    izquierda.usuario_id === derecha.usuario_id &&
    izquierda.reclamo_id === derecha.reclamo_id &&
    izquierda.reporte_perdido_id === derecha.reporte_perdido_id &&
    izquierda.sin_contraparte === derecha.sin_contraparte &&
    izquierda.motivo_sin_contraparte === derecha.motivo_sin_contraparte;
}

function validarFormaDevolucionIntegrada(datos: unknown): DatosDevolucionIntegrada {
  if (!datos || typeof datos !== 'object' || Array.isArray(datos)) {
    throw crearErrorConEstado('Cuerpo de devolución inválido', 400);
  }
  const entrada = datos as Record<string, unknown>;
  const a10 = validarVerificacionDevolucion(Object.fromEntries(
    ['nombre_receptor', 'referencia_comprobante', 'observacion', 'usuario_id']
      .filter((clave) => Object.prototype.hasOwnProperty.call(entrada, clave))
      .map((clave) => [clave, entrada[clave]]),
  ));
  const clavesIntegradas = new Set([
    'nombre_receptor', 'referencia_comprobante', 'observacion', 'usuario_id',
    'reclamo_id', 'reporte_perdido_id', 'sin_contraparte', 'motivo_sin_contraparte',
  ]);
  for (const clave of Object.keys(entrada)) {
    if (!clavesIntegradas.has(clave)) {
      throw crearErrorConEstado(`Campo no admitido en devolución: ${clave}`, 400);
    }
  }
  const lostId = entrada.reporte_perdido_id;
  const sinContraparte = entrada.sin_contraparte === true;
  if ((lostId !== undefined) === sinContraparte) {
    throw crearErrorConEstado(
      'Debe indicar reporte_perdido_id o sin_contraparte con motivo',
      400,
    );
  }
  if (lostId !== undefined &&
      (typeof lostId !== 'number' || !Number.isInteger(lostId) || lostId < 1 || lostId > 2147483647)) {
    throw crearErrorConEstado('reporte_perdido_id debe ser un entero positivo', 400);
  }
  if (sinContraparte) {
    if (typeof entrada.motivo_sin_contraparte !== 'string' ||
        !entrada.motivo_sin_contraparte.trim()) {
      throw crearErrorConEstado('motivo_sin_contraparte es obligatorio', 400);
    }
    if (entrada.reclamo_id !== undefined && entrada.reclamo_id !== null &&
        (typeof entrada.reclamo_id !== 'number' ||
          !Number.isInteger(entrada.reclamo_id) || entrada.reclamo_id < 1)) {
      throw crearErrorConEstado('reclamo_id debe ser un entero positivo', 400);
    }
  }
  if (entrada.reclamo_id !== undefined && entrada.reclamo_id !== null &&
      (typeof entrada.reclamo_id !== 'number' ||
        !Number.isInteger(entrada.reclamo_id) || entrada.reclamo_id < 1)) {
    throw crearErrorConEstado('reclamo_id debe ser un entero positivo', 400);
  }
  return {
    nombre_receptor: a10.nombre_receptor,
    referencia_comprobante: a10.referencia_comprobante,
    ...(a10.observacion === undefined ? {} : { observacion: a10.observacion }),
    ...(a10.usuario_id === undefined ? {} : { usuario_id: a10.usuario_id }),
    reclamo_id: entrada.reclamo_id as number | null | undefined,
    ...(lostId !== undefined ? { reporte_perdido_id: lostId as number } : {}),
    ...(sinContraparte ? {
      sin_contraparte: true,
      motivo_sin_contraparte: (entrada.motivo_sin_contraparte as string).trim(),
    } : {}),
  };
}

interface ParametrosOperacionReporte {
  readonly id: number;
  readonly operacion: OperacionAdministrativa;
  readonly actor: PerfilAdministrador;
  readonly payload?: unknown;
  readonly hoy?: string;
}

function crearErrorConEstado(mensaje: string, status: number): Error & { status: number } {
  const error = new Error(mensaje) as Error & { status: number };
  error.status = status;
  return error;
}

function obtenerA10Valida(detalles: unknown): VerificacionDevolucionA10 | null {
  try {
    if (!detalles || typeof detalles !== 'object' || Array.isArray(detalles)) {
      return null;
    }
    const detallesA10 = Object.fromEntries(
      Object.entries(detalles).filter(([clave]) => [
        'nombre_receptor',
        'referencia_comprobante',
        'observacion',
        'usuario_id',
      ].includes(clave)),
    );
    return validarVerificacionDevolucion(detallesA10);
  } catch (error) {
    if (
      error instanceof Error &&
      'status' in error &&
      (error as Error & { status?: number }).status === 400
    ) {
      return null;
    }
    throw error;
  }
}

async function existeUsuarioA10(
  acceso: Pick<PoolClient, 'query'>,
  verificacion: VerificacionDevolucionA10,
): Promise<boolean> {
  if (verificacion.usuario_id === undefined) return true;
  const resultado = await acceso.query('SELECT id FROM usuarios WHERE id = $1', [
    verificacion.usuario_id,
  ]);
  return resultado.rows.length > 0;
}

async function resolverReferenciasContextuales(
  client: PoolClient,
  operacion: OperacionAdministrativa,
  payload: unknown,
  reporte: FilaReporte,
) {
  if (operacion === 'devolucion' && payload && typeof payload === 'object') {
    const uid = (payload as Record<string, unknown>).usuario_id;
    if (typeof uid === 'number') {
      const uRes = await client.query('SELECT id FROM usuarios WHERE id = $1', [uid]);
      if (uRes.rows.length === 0) {
        throw crearErrorConEstado('El usuario especificado no existe', 400);
      }
    }
  }

  if (operacion === 'edicion' && payload && typeof payload === 'object') {
    const datos = payload as Record<string, unknown>;
    const catId = datos.categoria_id;
    if (typeof catId === 'number') {
      const catRes = await client.query('SELECT id, activo FROM categorias WHERE id = $1', [catId]);
      if (catRes.rows.length === 0 || catRes.rows[0].activo !== true) {
        throw crearErrorConEstado('La categoría no existe o está inactiva', 400);
      }
    }

    const campus = typeof datos.campus === 'string' ? datos.campus : reporte.campus;
    const ubiId = datos.ubicacion_id;
    if (typeof ubiId === 'number') {
      const ubiRes = await client.query(
        'SELECT id, activo FROM ubicaciones WHERE id = $1 AND campus = $2',
        [ubiId, campus],
      );
      if (ubiRes.rows.length === 0) {
        throw crearErrorConEstado('La ubicación no existe para el campus indicado', 400);
      }
      if (ubiRes.rows[0].activo !== true) {
        throw crearErrorConEstado('La ubicación está inactiva', 400);
      }
    } else if (typeof datos.campus === 'string' && reporte.ubicacion_id !== null && !datos.ubicacion_otro) {
      const ubiRes = await client.query(
        'SELECT id, activo FROM ubicaciones WHERE id = $1 AND campus = $2',
        [reporte.ubicacion_id, datos.campus],
      );
      if (ubiRes.rows.length === 0) {
        throw crearErrorConEstado('La ubicación actual no corresponde al nuevo campus', 400);
      }
      if (ubiRes.rows[0].activo !== true) {
        throw crearErrorConEstado('La ubicación está inactiva', 400);
      }
    }
  }
}

async function ejecutarOperacionReporte({
  id,
  operacion,
  actor,
  payload,
  hoy,
}: ParametrosOperacionReporte): Promise<
  ResultadoMutacionReporte | ResultadoEdicionReporte
> {
  const payloadNormalizado = validarFormaBasicaSolicitud(operacion, payload, { hoy });

  const client = await pool.connect();
  let transaccionAbierta = false;
  let commitEnviado = false;
  let rollbackIntentado = false;
  try {
    await client.query('BEGIN');
    transaccionAbierta = true;

    let reporte: FilaReporte;
    let contraparteValida: { reporte: FilaReporte; entregaA10Id: number } | null = null;
    let enlaceExistente: { reporte_encontrado_id: number; registro_devolucion_id?: number | null } | null = null;
    let esCierreHistoricoSinEnlace = false;

    if (operacion === 'cierre') {
      const contraparteId = (payloadNormalizado as { reporte_encontrado_id: number }).reporte_encontrado_id;
      const idsABloquear = id === contraparteId ? [id] : [id, contraparteId].sort((a, b) => a - b);

      const resultadoBloqueo = await client.query<FilaReporte>(
         `SELECT id, usuario_id, tipo_reporte, estado, activo, visibilidad, visibilidad_previa_archivo, titulo, descripcion, contacto,
                categoria_id, TO_CHAR(fecha_incidente, 'YYYY-MM-DD') AS fecha_incidente,
                campus, ubicacion_id, ubicacion_otro, fecha_creacion
         FROM reportes
         WHERE id = ANY($1::int[])
         ORDER BY id ASC
         FOR UPDATE`,
        [idsABloquear],
      );

       const filaPerdido = resultadoBloqueo.rows.find((r) => r.id === id);
      if (!filaPerdido) {
        throw crearErrorConEstado('Reporte no encontrado', 404);
      }
       reporte = filaPerdido;

       if (reporte.activo === false && !(reporte.estado === 'devuelto' && reporte.visibilidad === 'archivado')) {
        throw crearErrorConEstado('No se puede operar sobre un reporte archivado', 409);
      }
       if (reporte.tipo_reporte !== 'perdido') {
         throw crearErrorConEstado('Esta operación solo aplica a reportes perdidos', 400);
       }
       const filaContraparte = resultadoBloqueo.rows.find((r) => r.id === contraparteId);
       if (filaContraparte?.visibilidad === 'desactivado') {
         throw crearErrorConEstado('No se puede operar sobre un reporte desactivado', 409);
       }

      // Consultar si ya tiene enlace de cierre registrado
      const regEnlace = await client.query(`
        SELECT detalles
        FROM registro_administradores
        WHERE tabla_destino = 'reportes'
          AND id_destino = $1
          AND accion = 'cierre_reporte'
        ORDER BY fecha_creacion DESC, id DESC
        LIMIT 1
      `, [id]);

      if (regEnlace.rows.length > 0 && regEnlace.rows[0].detalles) {
        const det = typeof regEnlace.rows[0].detalles === 'string'
          ? JSON.parse(regEnlace.rows[0].detalles)
          : regEnlace.rows[0].detalles;
        enlaceExistente = {
          reporte_encontrado_id: Number(det.reporte_encontrado_id),
          registro_devolucion_id: det.registro_devolucion_id != null ? Number(det.registro_devolucion_id) : null,
        };
      } else if (reporte.estado === 'devuelto') {
        esCierreHistoricoSinEnlace = true;
      }

      // Si el perdido ya está devuelto, resolver según enlace existente o A15
      if (reporte.estado === 'devuelto') {
        if (esCierreHistoricoSinEnlace) {
          rollbackIntentado = true;
          await client.query('ROLLBACK');
          transaccionAbierta = false;
          return {
            cambiado: false,
            id: reporte.id,
            estado: 'Devuelto',
            nota: 'Cierre anterior sin contraparte registrada',
          };
        }
        if (enlaceExistente && enlaceExistente.reporte_encontrado_id === contraparteId) {
          rollbackIntentado = true;
          await client.query('ROLLBACK');
          transaccionAbierta = false;
          return {
            cambiado: false,
            id: reporte.id,
            estado: 'Devuelto',
          };
        }
        if (enlaceExistente && enlaceExistente.reporte_encontrado_id !== contraparteId) {
          throw crearErrorConEstado('El reporte ya se encuentra vinculado a otra contraparte', 409);
        }
      }

       if (reporte.estado !== 'perdido' && reporte.estado !== 'devuelto') {
         throw crearErrorConEstado('Transición de estado inválida', 400);
       }

       // Solo si el perdido sigue en 'perdido', validar contextualmente la contraparte
        if (reporte.estado === 'perdido') {
          await client.query(
            `SELECT id FROM reclamos
               WHERE reporte_id = ANY($1::int[])
               ORDER BY id ASC
               FOR UPDATE`,
            [idsABloquear],
          );
          await client.query(
            `SELECT id FROM coincidencias
               WHERE reporte_perdido_id = ANY($1::int[])
                  OR reporte_encontrado_id = ANY($1::int[])
               ORDER BY id ASC
               FOR UPDATE`,
            [idsABloquear],
          );
          if (!filaContraparte) {
           throw crearErrorConEstado('La contraparte no existe o no es válida', 400);
         }
         if (
           filaContraparte.visibilidad === 'archivado' &&
           filaContraparte.estado !== 'devuelto'
         ) {
           throw crearErrorConEstado('La contraparte archivada no es elegible', 409);
         }
        if (filaContraparte.tipo_reporte !== 'encontrado') {
          throw crearErrorConEstado('La contraparte debe ser un reporte de tipo encontrado', 400);
        }
        if (filaContraparte.estado !== 'devuelto') {
          throw crearErrorConEstado('La contraparte debe estar en estado devuelto', 400);
        }

        const regA10 = await client.query(`
          SELECT id, detalles
          FROM registro_administradores
          WHERE tabla_destino = 'reportes'
            AND id_destino = $1
            AND accion = 'devolucion_reporte'
          ORDER BY id ASC
          LIMIT 1
        `, [contraparteId]);

        const entregaOriginal = regA10.rows[0];
        const verificacionA10 = entregaOriginal
          ? obtenerA10Valida(entregaOriginal.detalles)
          : null;
        if (
          !verificacionA10 ||
          !(await existeUsuarioA10(client, verificacionA10))
        ) {
          throw crearErrorConEstado(
            'La contraparte no cuenta con una entrega A10 válida registrada',
            400,
          );
        }

        const regUsoPrevio = await client.query(`
          SELECT id_destino
          FROM registro_administradores
          WHERE tabla_destino = 'reportes'
            AND accion = 'cierre_reporte'
            AND (detalles->>'reporte_encontrado_id')::int = $1
          LIMIT 1
        `, [contraparteId]);

        if (regUsoPrevio.rows.length > 0) {
          throw crearErrorConEstado('La contraparte seleccionada ya fue utilizada para cerrar otro reporte', 409);
        }

        contraparteValida = {
          reporte: filaContraparte,
          entregaA10Id: Number(entregaOriginal.id),
        };
      }
    } else {
      const resultadoBloqueo = await client.query<FilaReporte>(
         `SELECT id, usuario_id, tipo_reporte, estado, activo, visibilidad, visibilidad_previa_archivo, titulo, descripcion, contacto,
                categoria_id, TO_CHAR(fecha_incidente, 'YYYY-MM-DD') AS fecha_incidente,
                campus, ubicacion_id, ubicacion_otro, fecha_creacion
         FROM reportes
         WHERE id = $1
         FOR UPDATE`,
        [id],
      );

      if (resultadoBloqueo.rows.length === 0) {
        throw crearErrorConEstado('Reporte no encontrado', 404);
      }
      reporte = resultadoBloqueo.rows[0];

       if (
         reporte.activo === false &&
         ['recepcion', 'devolucion', 'donacion', 'edicion'].includes(operacion)
       ) {
        throw crearErrorConEstado('No se puede operar sobre un reporte archivado', 409);
      }

      await resolverReferenciasContextuales(client, operacion, payloadNormalizado, reporte);
      if (['devolucion', 'donacion', 'archivo'].includes(operacion)) {
        await client.query(
          `SELECT id FROM reclamos
             WHERE reporte_id = $1
             ORDER BY id ASC
             FOR UPDATE`,
          [id],
        );
        await client.query(
          `SELECT id FROM coincidencias
             WHERE reporte_perdido_id = $1 OR reporte_encontrado_id = $1
             ORDER BY id ASC
             FOR UPDATE`,
          [id],
        );
      }
    }

    if (operacion === 'cierre' && esCierreHistoricoSinEnlace) {
      rollbackIntentado = true;
      await client.query('ROLLBACK');
      transaccionAbierta = false;
      return {
        cambiado: false,
        id: reporte.id,
        estado: 'Devuelto',
        nota: 'Cierre anterior sin contraparte registrada',
      };
    }

    const decision = decidirOperacion({
      operacion,
      reporte,
      actor,
      payload: payloadNormalizado,
      hoy,
      enlaceExistente,
      esCierreHistoricoSinEnlace,
      contraparteValida,
    });

    if (decision.tipo === 'error') {
      throw crearErrorConEstado(decision.message, decision.status);
    }

    if (decision.tipo === 'sin_efecto') {
      rollbackIntentado = true;
      await client.query('ROLLBACK');
      transaccionAbierta = false;
      return decision.respuesta;
    }

    // Aplicar mutación
    const cambiosOperacion = operacion === 'cierre'
      ? {
          ...decision.cambios,
          activo: false,
          visibilidad: 'archivado' as const,
          visibilidad_previa_archivo: 'activo' as const,
        }
      : decision.cambios;
    const clavesCambios = Object.keys(cambiosOperacion) as (keyof FilaReporte)[];
    if (clavesCambios.length > 0) {
      const fragmentosSet: string[] = [];
      const valores: unknown[] = [];
      let indice = 1;

      for (const clave of clavesCambios) {
        fragmentosSet.push(`${clave} = $${indice++}`);
        valores.push(cambiosOperacion[clave]);
      }
      valores.push(id);

      const queryUpdate = `UPDATE reportes SET ${fragmentosSet.join(', ')} WHERE id = $${indice}`;
      const resUpdate = await client.query(queryUpdate, valores);
      if (resUpdate.rowCount === 0) {
        throw crearErrorConEstado('Error al actualizar el reporte', 500);
      }
    }

    // Insertar filas en historial
    for (const item of decision.historial) {
      await client.query(
        `INSERT INTO historial (reporte_id, accion, valor_anterior, valor_nuevo, realizado_por, tipo_realizado_por)
         VALUES ($1, $2, $3, $4, $5, 'admin')`,
        [id, item.accion, item.valor_anterior, item.valor_nuevo, actor.id],
      );
    }

    // Insertar en registro_administradores
    await client.query(
      `INSERT INTO registro_administradores (administrador_id, accion, tabla_destino, id_destino, detalles)
       VALUES ($1, $2, 'reportes', $3, $4)`,
      [
        actor.id,
        decision.auditoria.accion,
        id,
        decision.auditoria.detalles ? JSON.stringify(decision.auditoria.detalles) : null,
      ],
    );

    if (operacion === 'devolucion' || operacion === 'donacion' || operacion === 'archivo') {
      await expirarCoincidenciasPendientes(id, client);
      await cerrarReclamosPendientes(client, {
        reporteId: id,
        administradorId: actor.id,
        estado: operacion === 'archivo' ? 'cancelado' : 'rechazado',
      });
    }

    if (
      reporte.usuario_id !== null &&
      ['recepcion', 'devolucion', 'donacion', 'cierre'].includes(operacion)
    ) {
      await crearNotificacionCambioEstado(client, {
        usuarioId: reporte.usuario_id,
        reporteId: id,
        estado: presentarEstado(decision.cambios.estado) ?? null,
      });
    }

    commitEnviado = true;
    await client.query('COMMIT');
    transaccionAbierta = false;

    if (operacion === 'edicion') {
      return { actualizado: true, id };
    }

    if (operacion === 'archivo' || operacion === 'reactivacion') {
      return {
        cambiado: true,
        id,
        activo: decision.cambios.activo!,
        visibilidad: decision.cambios.visibilidad ?? undefined,
      };
    }

    return {
      cambiado: true,
      id,
      estado: presentarEstado(decision.cambios.estado)! as EstadoPresentado,
    };
  } catch (error) {
    if (transaccionAbierta && !commitEnviado && !rollbackIntentado) {
      rollbackIntentado = true;
      try {
        await client.query('ROLLBACK');
        transaccionAbierta = false;
      } catch (_errorRollback: unknown) {
        // Ignorar fallo de rollback si la conexión cayó
      }
    }
    throw error;
  } finally {
    client.release();
  }
}

function proyectarVerificacionA10(detalles: unknown): VerificacionDevolucionA10 | null {
  if (!detalles || typeof detalles !== 'object') return null;
  const d = detalles as Record<string, unknown>;
  if (typeof d.nombre_receptor !== 'string' || typeof d.referencia_comprobante !== 'string') {
    return null;
  }
  const resultado: {
    nombre_receptor: string;
    referencia_comprobante: string;
    observacion?: string;
    usuario_id?: number;
    sin_contraparte: boolean | null;
    motivo_sin_contraparte: string | null;
    reporte_perdido_id: number | null;
    reclamo_id: number | null;
  } = {
    nombre_receptor: d.nombre_receptor,
    referencia_comprobante: d.referencia_comprobante,
    sin_contraparte: typeof d.sin_contraparte === 'boolean' ? d.sin_contraparte : null,
    motivo_sin_contraparte: typeof d.motivo_sin_contraparte === 'string'
      ? d.motivo_sin_contraparte.trim() || null
      : null,
    reporte_perdido_id: typeof d.reporte_perdido_id === 'number' &&
      Number.isInteger(d.reporte_perdido_id) && d.reporte_perdido_id > 0
      ? d.reporte_perdido_id
      : null,
    reclamo_id: typeof d.reclamo_id === 'number' &&
      Number.isInteger(d.reclamo_id) && d.reclamo_id > 0
      ? d.reclamo_id
      : null,
  };
  if (typeof d.observacion === 'string' && d.observacion.trim() !== '') {
    resultado.observacion = d.observacion.trim();
  }
  if (typeof d.usuario_id === 'number' && Number.isInteger(d.usuario_id)) {
    resultado.usuario_id = d.usuario_id;
  }
  return resultado;
}

async function consultarTrazaReporte(id: number): Promise<RespuestaTrazaReporte> {
  const client = await pool.connect();
  try {
    const reporteRes = await client.query(
      'SELECT id, tipo_reporte, estado FROM reportes WHERE id = $1',
      [id],
    );
    if (reporteRes.rows.length === 0) {
      throw crearErrorConEstado('Reporte no encontrado', 404);
    }
    const reporte = reporteRes.rows[0];

    const histRes = await client.query(`
      SELECT h.id, h.accion, h.valor_anterior, h.valor_nuevo, h.realizado_por,
             h.tipo_realizado_por,
             COALESCE(a.nombre, u.nombre, 'Sistema') AS realizado_por_nombre,
             TO_CHAR(h.fecha_creacion AT TIME ZONE 'America/La_Paz', 'YYYY-MM-DD HH24:MI') AS fecha
      FROM historial h
      LEFT JOIN administradores a ON h.tipo_realizado_por = 'admin' AND h.realizado_por = a.id
      LEFT JOIN usuarios u ON h.tipo_realizado_por = 'usuario' AND h.realizado_por = u.id
      WHERE h.reporte_id = $1
      ORDER BY h.fecha_creacion ASC, h.id ASC
    `, [id]);

    const regRes = await client.query(`
      SELECT detalles
      FROM registro_administradores
      WHERE tabla_destino = 'reportes' AND id_destino = $1 AND accion = 'devolucion_reporte'
      ORDER BY fecha_creacion DESC, id DESC
      LIMIT 1
    `, [id]);

    const verificacionDevolucion = regRes.rows.length > 0 && regRes.rows[0].detalles
      ? proyectarVerificacionA10(
          typeof regRes.rows[0].detalles === 'string'
            ? JSON.parse(regRes.rows[0].detalles)
            : regRes.rows[0].detalles,
        )
      : null;

    let enlaceCierre: DetalleEnlaceCierre | null = null;
    let notaCierreHistorico: string | null = null;

    if (reporte.tipo_reporte === 'perdido') {
      const regCierre = await client.query(`
        SELECT detalles
        FROM registro_administradores
        WHERE tabla_destino = 'reportes' AND id_destino = $1 AND accion = 'cierre_reporte'
        ORDER BY fecha_creacion DESC, id DESC
        LIMIT 1
      `, [id]);

      if (regCierre.rows.length > 0 && regCierre.rows[0].detalles) {
        const detCierre = typeof regCierre.rows[0].detalles === 'string'
          ? JSON.parse(regCierre.rows[0].detalles)
          : regCierre.rows[0].detalles;
        const encontradoId = Number(detCierre.reporte_encontrado_id);
        const registroDevId = detCierre.registro_devolucion_id != null ? Number(detCierre.registro_devolucion_id) : null;

        let entregaOriginal: VerificacionDevolucionA10 | null = null;
        if (registroDevId) {
          const regEntrega = await client.query(
            `SELECT detalles
             FROM registro_administradores
             WHERE id = $1
               AND tabla_destino = 'reportes'
               AND id_destino = $2
               AND accion = 'devolucion_reporte'`,
            [registroDevId, encontradoId],
          );
          if (regEntrega.rows.length > 0 && regEntrega.rows[0].detalles) {
            entregaOriginal = proyectarVerificacionA10(
              typeof regEntrega.rows[0].detalles === 'string'
                ? JSON.parse(regEntrega.rows[0].detalles)
                : regEntrega.rows[0].detalles,
            );
          }
        }

        enlaceCierre = {
          reporte_encontrado_id: encontradoId,
          entrega_original: entregaOriginal,
        };
      } else if (reporte.estado === 'devuelto') {
        notaCierreHistorico = 'Cierre anterior sin contraparte registrada';
      }
    }

    return {
      historial: histRes.rows,
      verificacion_devolucion: verificacionDevolucion,
      enlace_cierre: enlaceCierre,
      nota_cierre_historico: notaCierreHistorico,
    };
  } finally {
    client.release();
  }
}

async function consultarCandidatosCierre(
  id: number,
  busqueda?: string,
): Promise<readonly CandidatoCierreReporte[]> {
  const reporteRes = await pool.query('SELECT id FROM reportes WHERE id = $1', [id]);
  if (reporteRes.rows.length === 0) {
    throw crearErrorConEstado('Reporte no encontrado', 404);
  }

  const valoresParams: unknown[] = [];
  let condicionBusqueda = '';

  if (typeof busqueda === 'string' && busqueda.trim() !== '') {
    const texto = busqueda.trim();
    if (/^\d+$/.test(texto) && Number(texto) <= 2147483647) {
      valoresParams.push(Number(texto));
      valoresParams.push(`%${texto}%`);
      condicionBusqueda = `AND (r.id = $1 OR r.titulo ILIKE $2)`;
    } else {
      valoresParams.push(`%${texto}%`);
      condicionBusqueda = `AND r.titulo ILIKE $1`;
    }
  }

  const sql = `
    SELECT r.id,
           r.titulo,
           r.estado,
           TO_CHAR(r.fecha_creacion, 'YYYY-MM-DD HH24:MI') AS fecha,
           r.campus,
           COALESCE(u.nombre, r.ubicacion_otro) AS ubicacion,
           r.imagen,
           entrega_original.id AS registro_devolucion_id,
           entrega_original.detalles AS detalles_entrega,
           (r.activo = false) AS archivado,
           EXISTS (
             SELECT 1
             FROM registro_administradores ra2
             WHERE ra2.tabla_destino = 'reportes'
               AND ra2.accion = 'cierre_reporte'
               AND (ra2.detalles->>'reporte_encontrado_id')::int = r.id
           ) AS usado
    FROM reportes r
    LEFT JOIN ubicaciones u ON r.ubicacion_id = u.id
    JOIN LATERAL (
      SELECT ra.id, ra.detalles
      FROM registro_administradores ra
      WHERE ra.tabla_destino = 'reportes'
        AND ra.id_destino = r.id
        AND ra.accion = 'devolucion_reporte'
      ORDER BY ra.id ASC
      LIMIT 1
    ) entrega_original ON TRUE
    WHERE r.tipo_reporte = 'encontrado'
      AND r.estado = 'devuelto'
      ${condicionBusqueda}
    ORDER BY r.id DESC
  `;

  const resultado = await pool.query(sql, valoresParams);

  const filasConA10Valida = resultado.rows.flatMap((fila: Record<string, unknown>) => {
    const verificacion = obtenerA10Valida(fila.detalles_entrega);
    return verificacion ? [{ fila, verificacion }] : [];
  });
  const usuariosReferenciados = [
    ...new Set(
      filasConA10Valida.flatMap(({ verificacion }) =>
        verificacion.usuario_id === undefined ? [] : [verificacion.usuario_id],
      ),
    ),
  ];
  const usuariosExistentes = new Set<number>();
  if (usuariosReferenciados.length > 0) {
    const resultadoUsuarios = await pool.query(
      'SELECT id FROM usuarios WHERE id = ANY($1::int[])',
      [usuariosReferenciados],
    );
    for (const fila of resultadoUsuarios.rows) {
      usuariosExistentes.add(Number(fila.id));
    }
  }

  return filasConA10Valida
    .filter(({ verificacion }) =>
      verificacion.usuario_id === undefined || usuariosExistentes.has(verificacion.usuario_id),
    )
    .map(({ fila }) => ({
      id: Number(fila.id),
      titulo: String(fila.titulo),
      estado: 'Devuelto' as const,
       fecha: String(fila.fecha),
       campus: String(fila.campus),
       ubicacion: fila.ubicacion ? String(fila.ubicacion) : null,
       imagen: fila.imagen == null ? null : String(fila.imagen),
       archivado: Boolean(fila.archivado),
      usado: Boolean(fila.usado),
    }));
}

async function consultarCandidatosDevolucion(
  id: number,
  parametros: { readonly q?: unknown; readonly reclamo_id?: unknown; readonly limite?: unknown; readonly cursor_id?: unknown },
): Promise<{ candidatos: readonly Record<string, unknown>[]; siguiente_cursor: { id: number } | null }> {
  const limite = parametros.limite === undefined ? 20 : Number(parametros.limite);
  const cursor = parametros.cursor_id === undefined ? null : Number(parametros.cursor_id);
  if (!Number.isInteger(limite) || limite < 1 || limite > 50 ||
      (cursor !== null && (!Number.isInteger(cursor) || cursor < 1))) {
    throw crearErrorConEstado('Parámetros de candidatos inválidos', 400);
  }
  const q = parametros.q === undefined ? '' : String(parametros.q).trim();
  if (q.length > 100) throw crearErrorConEstado('q excede el máximo permitido', 400);
  const qNormalizada = q.replace(/^#(?=\d)/, '');
  const idConsulta = /^\d+$/.test(qNormalizada) ? qNormalizada : null;
  const tituloConsulta = qNormalizada ? `%${escaparIlikeLiteral(qNormalizada)}%` : null;
  const reclamoId = parametros.reclamo_id === undefined ? null : Number(parametros.reclamo_id);
  if (reclamoId !== null && (!Number.isInteger(reclamoId) || reclamoId < 1)) {
    throw crearErrorConEstado('reclamo_id inválido', 400);
  }
  const encontrado = await pool.query(
    'SELECT id, tipo_reporte FROM reportes WHERE id = $1',
    [id],
  );
  if (encontrado.rows.length === 0) {
    throw crearErrorConEstado('Reporte no encontrado', 404);
  }
  if (encontrado.rows[0].tipo_reporte !== 'encontrado') {
    throw crearErrorConEstado('Los candidatos solo aplican a reportes encontrados', 400);
  }
  if (reclamoId !== null) {
    const reclamo = await pool.query(
      `SELECT id, reporte_id, usuario_id, COALESCE(estado, 'pendiente') AS estado
         FROM reclamos
        WHERE id = $1`,
      [reclamoId],
    );
    if (reclamo.rows.length === 0) {
      throw crearErrorConEstado('Reclamo no encontrado', 404);
    }
    if (Number(reclamo.rows[0].reporte_id) !== id) {
      throw crearErrorConEstado('El reclamo no pertenece al reporte', 400);
    }
    if (!['pendiente', 'aprobado'].includes(String(reclamo.rows[0].estado))) {
      throw crearErrorConEstado('El reclamo no es elegible para devolución', 409);
    }
  }
  const condiciones = [
    `r.tipo_reporte = 'perdido'`,
    `r.estado = 'perdido'`,
    `r.visibilidad = 'activo'`,
    `r.activo = TRUE`,
    `NOT EXISTS (
       SELECT 1 FROM registro_administradores enlace
       WHERE enlace.tabla_destino = 'reportes'
         AND enlace.id_destino = r.id
         AND enlace.accion = 'cierre_reporte'
     )`,
  ];
  const resultado = await pool.query(
     `SELECT r.id, r.titulo, r.estado, r.visibilidad, r.activo, r.imagen,
            TO_CHAR(r.fecha_incidente, 'YYYY-MM-DD') AS fecha_incidente,
            r.campus, COALESCE(u.nombre, r.ubicacion_otro) AS ubicacion,
            r.usuario_id
       FROM reportes r
       LEFT JOIN ubicaciones u ON u.id = r.ubicacion_id
      WHERE ${condiciones.join(' AND ')}
        AND ($1::integer IS NULL OR EXISTS (
          SELECT 1 FROM reclamos rc
          WHERE rc.id = $1 AND rc.reporte_id = $2
            AND COALESCE(rc.estado, 'pendiente') IN ('pendiente', 'aprobado')
            AND rc.usuario_id = r.usuario_id
        ))
         AND (($3::text IS NULL AND $4::text IS NULL)
              OR r.id::text = $3
              OR r.titulo ILIKE $4 ESCAPE E'\\\\')
         AND ($5::integer IS NULL OR r.id < $5)
       ORDER BY r.id DESC
       LIMIT $6`,
     [reclamoId, id, idConsulta, tituloConsulta, cursor, limite + 1],
  );
  const filas = resultado.rows.slice(0, limite).map((fila) => ({
    id: Number(fila.id),
    titulo: String(fila.titulo),
    estado: String(fila.estado),
    visibilidad: String(fila.visibilidad),
    activo: Boolean(fila.activo),
    fecha_incidente: String(fila.fecha_incidente),
     campus: String(fila.campus),
     ubicacion: fila.ubicacion == null ? null : String(fila.ubicacion),
     imagen: fila.imagen == null ? null : String(fila.imagen),
     usuario_id: fila.usuario_id == null ? null : Number(fila.usuario_id),
  }));
  return {
    candidatos: filas,
    siguiente_cursor: resultado.rows.length > limite && filas.length > 0
      ? { id: Number(filas[filas.length - 1].id) }
      : null,
  };
}

async function ejecutarDevolucionIntegrada({
  id,
  actor,
  payload,
}: {
  readonly id: number;
  readonly actor: PerfilAdministrador;
  readonly payload: unknown;
}) {
  const datos = validarFormaDevolucionIntegrada(payload);
  const client = await pool.connect();
  let abierta = false;
  try {
    await client.query('BEGIN');
    abierta = true;
    const idsReportes = datos.reporte_perdido_id == null
      ? [id]
      : [id, datos.reporte_perdido_id].sort((a, b) => a - b);
    const reportes = await client.query<FilaReporte>(
      `SELECT id, usuario_id, tipo_reporte, estado, activo, visibilidad,
              visibilidad_previa_archivo, titulo, descripcion, contacto,
              categoria_id, TO_CHAR(fecha_incidente, 'YYYY-MM-DD') AS fecha_incidente,
              campus, ubicacion_id, ubicacion_otro, fecha_creacion
         FROM reportes
        WHERE id = ANY($1::int[])
        ORDER BY id ASC
        FOR UPDATE`,
      [idsReportes],
    );
    const encontrado = reportes.rows.find((fila) => Number(fila.id) === id);
    if (!encontrado) throw crearErrorConEstado('Reporte no encontrado', 404);
    if (encontrado.visibilidad === 'desactivado') {
      throw crearErrorConEstado('No se puede operar sobre un reporte desactivado', 409);
    }
    if (datos.usuario_id !== undefined) {
      const usuario = await client.query(
        'SELECT id FROM usuarios WHERE id = $1',
        [datos.usuario_id],
      );
      if (usuario.rows.length === 0) {
        throw crearErrorConEstado('El usuario especificado no existe', 400);
      }
    }
    if (encontrado.estado === 'devuelto') {
      const auditoria = await client.query(
        `SELECT detalles FROM registro_administradores
          WHERE tabla_destino = 'reportes' AND id_destino = $1
            AND accion = 'devolucion_reporte'
          ORDER BY id DESC LIMIT 1`,
        [id],
      );
      const detallesPersistidos = auditoria.rows[0]?.detalles;
      const identidadPersistida = detallesPersistidos && typeof detallesPersistidos === 'string'
        ? JSON.parse(detallesPersistidos)
        : detallesPersistidos;
      const identidadSolicitada = {
        nombre_receptor: datos.nombre_receptor,
        referencia_comprobante: datos.referencia_comprobante,
        ...(datos.observacion ? { observacion: datos.observacion } : {}),
        ...(datos.usuario_id === undefined ? {} : { usuario_id: datos.usuario_id }),
        ...(datos.reclamo_id == null ? {} : { reclamo_id: datos.reclamo_id }),
        ...(datos.reporte_perdido_id == null
          ? { sin_contraparte: true, motivo_sin_contraparte: datos.motivo_sin_contraparte }
          : { reporte_perdido_id: datos.reporte_perdido_id }),
      };
      if (
        identidadPersistida &&
        mismaIdentidadDevolucion(
          normalizarIdentidadDevolucion(identidadPersistida),
          normalizarIdentidadDevolucion(identidadSolicitada),
        )
      ) {
        await client.query('ROLLBACK');
        abierta = false;
        return {
          reporte: { ...encontrado, estado: 'Devuelto', activo: Boolean(encontrado.activo), visibilidad: encontrado.visibilidad },
          ...(datos.reclamo_id == null ? {} : {
            reclamo: { id: datos.reclamo_id, reporte_id: id, estado: 'aprobado' },
          }),
          cambiado: false,
        };
      }
      throw crearErrorConEstado('El reporte ya fue devuelto con otra evidencia', 409);
    }
    if (
      encontrado.visibilidad === 'archivado' ||
      encontrado.activo === false ||
      encontrado.tipo_reporte !== 'encontrado' ||
      encontrado.estado !== 'en_servicios'
    ) {
      throw crearErrorConEstado('El reporte debe estar en servicios para devolverse', 409);
    }
    const perdido = datos.reporte_perdido_id == null
      ? null
      : reportes.rows.find((fila) => Number(fila.id) === datos.reporte_perdido_id) ?? null;
    if (datos.reporte_perdido_id != null && !perdido) {
      throw crearErrorConEstado('Reporte perdido no encontrado', 404);
    }
    if (perdido) {
      if (perdido.visibilidad === 'desactivado') {
        throw crearErrorConEstado('No se puede operar sobre un reporte desactivado', 409);
      }
      if (perdido.tipo_reporte !== 'perdido' || perdido.estado !== 'perdido' ||
          perdido.visibilidad !== 'activo' || perdido.activo !== true) {
        throw crearErrorConEstado('La contraparte perdida no es elegible', 409);
      }
    }

    const reclamos = await client.query<FilaReclamoIntegrada>(
      `SELECT id, reporte_id, usuario_id, COALESCE(estado, 'pendiente') AS estado
         FROM reclamos
        WHERE reporte_id = ANY($1::int[])
        ORDER BY id ASC
        FOR UPDATE`,
      [[id, ...(datos.reporte_perdido_id == null ? [] : [datos.reporte_perdido_id])]],
    );
    const seleccionado = datos.reclamo_id == null
      ? null
      : reclamos.rows.find((fila) => Number(fila.id) === datos.reclamo_id) ?? null;
    if (datos.reclamo_id != null && !seleccionado) {
      throw crearErrorConEstado('Reclamo no encontrado para el reporte', 404);
    }
    if (seleccionado && Number(seleccionado.reporte_id) !== id) {
      throw crearErrorConEstado('El reclamo no pertenece al reporte encontrado', 400);
    }
    const aprobado = reclamos.rows.find(
      (fila) => fila.estado === 'aprobado',
    );
    if (aprobado && (!seleccionado || Number(aprobado.id) !== Number(seleccionado.id))) {
      throw crearErrorConEstado('El reporte ya tiene otro reclamo aprobado', 409);
    }
    if (seleccionado && !['pendiente', 'aprobado'].includes(String(seleccionado.estado))) {
      throw crearErrorConEstado('El reclamo seleccionado no puede resolverse', 409);
    }
    if (seleccionado && perdido &&
        Number(perdido.usuario_id) !== Number(seleccionado.usuario_id)) {
      throw crearErrorConEstado('La contraparte no pertenece al reclamante', 409);
    }

    const coincidencias = await client.query(
      `SELECT id
         FROM coincidencias
        WHERE reporte_perdido_id = ANY($1::int[])
           OR reporte_encontrado_id = ANY($1::int[])
        ORDER BY id ASC
        FOR UPDATE`,
      [idsReportes],
    );
    void coincidencias;

    if (perdido) {
      const enlace = await client.query(
        `SELECT id FROM registro_administradores
          WHERE tabla_destino = 'reportes'
            AND id_destino = $1
            AND accion = 'cierre_reporte'
          LIMIT 1`,
        [perdido.id],
      );
      if (enlace.rows.length > 0) {
        throw crearErrorConEstado('El reporte perdido ya está enlazado', 409);
      }
    }

    if (seleccionado && seleccionado.estado === 'pendiente') {
      await client.query(
        `UPDATE reclamos SET estado = 'aprobado', fecha_actualizacion = CURRENT_TIMESTAMP WHERE id = $1`,
        [seleccionado.id],
      );
      await client.query(
        `INSERT INTO registro_administradores
          (administrador_id, accion, tabla_destino, id_destino, detalles)
         VALUES ($1, 'resolucion_reclamo', 'reclamos', $2, $3)`,
        [actor.id, seleccionado.id, JSON.stringify({
          reporte_id: id,
          usuario_id: Number(seleccionado.usuario_id),
          estado_anterior: 'pendiente',
          estado_nuevo: 'aprobado',
        })],
      );
      await crearNotificacionReclamoIntegrada(client, Number(seleccionado.usuario_id), id, 'aprobado');
    }

    for (const reporteId of idsReportes) {
      await expirarCoincidenciasPendientes(reporteId, client);
    }
    await cerrarReclamosPendientes(client, {
      reporteId: id,
      administradorId: actor.id,
      estado: 'rechazado',
    });

    const detallesEntrega: Record<string, unknown> = {
      ...datos,
      ...(datos.reporte_perdido_id != null
        ? { reporte_perdido_id: datos.reporte_perdido_id }
        : { sin_contraparte: true }),
    };
    await client.query(
      `UPDATE reportes
          SET estado = 'devuelto', visibilidad = 'archivado',
              activo = FALSE, visibilidad_previa_archivo = 'activo'
        WHERE id = $1`,
      [id],
    );
    await client.query(
      `INSERT INTO historial (reporte_id, accion, valor_anterior, valor_nuevo, realizado_por, tipo_realizado_por)
       VALUES ($1, 'devolucion', 'en_servicios', 'devuelto', $2, 'admin')`,
      [id, actor.id],
    );
    await client.query(
      `INSERT INTO registro_administradores
        (administrador_id, accion, tabla_destino, id_destino, detalles)
       VALUES ($1, 'devolucion_reporte', 'reportes', $2, $3)`,
      [actor.id, id, JSON.stringify(detallesEntrega)],
    );
    if (perdido) {
      await client.query(
        `UPDATE reportes
            SET estado = 'devuelto', visibilidad = 'archivado',
                activo = FALSE, visibilidad_previa_archivo = 'activo'
          WHERE id = $1`,
        [perdido.id],
      );
      await client.query(
        `INSERT INTO historial (reporte_id, accion, valor_anterior, valor_nuevo, realizado_por, tipo_realizado_por)
         VALUES ($1, 'cierre', 'perdido', 'devuelto', $2, 'admin')`,
        [perdido.id, actor.id],
      );
      await client.query(
        `INSERT INTO registro_administradores
          (administrador_id, accion, tabla_destino, id_destino, detalles)
         VALUES ($1, 'cierre_reporte', 'reportes', $2, $3)`,
        [actor.id, perdido.id, JSON.stringify({
          reporte_encontrado_id: id,
          reclamo_id: datos.reclamo_id ?? null,
        })],
      );
    }
    await client.query('COMMIT');
    abierta = false;
    return {
      reporte: { ...encontrado, estado: 'Devuelto', activo: false, visibilidad: 'archivado' },
      ...(perdido ? {
        reporte_perdido: { ...perdido, estado: 'Devuelto', activo: false, visibilidad: 'archivado' },
      } : {}),
      ...(seleccionado ? {
        reclamo: {
          id: Number(seleccionado.id),
          reporte_id: Number(seleccionado.reporte_id),
          estado: 'aprobado',
        },
      } : {}),
      cambiado: true,
    };
  } catch (error) {
    if (abierta) {
      try { await client.query('ROLLBACK'); } catch (_rollback) { /* conserva error original */ }
    }
    throw error;
  } finally {
    client.release();
  }
}

type FilaReclamoIntegrada = {
  id: number | string;
  reporte_id: number | string;
  usuario_id: number | string;
  estado: string;
};

async function crearNotificacionReclamoIntegrada(
  acceso: Pick<PoolClient, 'query'>,
  usuarioId: number,
  reporteId: number,
  resultado: 'aprobado',
) {
  await acceso.query(
    `INSERT INTO notificaciones
      (usuario_id, titulo, mensaje, tipo, reporte_relacionado_id, coincidencia_id, leido)
     VALUES ($1, $2, $3, 'reclamo', $4, NULL, FALSE)`,
    [usuarioId, 'Actualización de tu reclamo', 'Tu reclamo fue aprobado por Servicios Estudiantiles.', reporteId],
  );
  void resultado;
}

export {
  ejecutarOperacionReporte,
  consultarTrazaReporte,
  consultarCandidatosCierre,
  consultarCandidatosDevolucion,
  ejecutarDevolucionIntegrada,
  normalizarIdentidadDevolucion,
  validarFormaDevolucionIntegrada,
};
