import React from 'react';
import { ArrowRightCircle, Calendar, CheckCircle } from 'lucide-react';
import { Link } from 'react-router-dom';
import type {
  EntradaTrazaHistorial,
  Reporte,
  RespuestaTrazaReporte,
  VerificacionDevolucion,
} from '../types/api';

interface TrazaReporteCardProps {
  readonly reporte: Pick<Reporte, 'id' | 'tipo_reporte' | 'tipo_autor' | 'usuario_id' | 'administrador_id' | 'usuario_nombre' | 'administrador_nombre' | 'fecha' | 'fecha_incidente'>;
  readonly traza: RespuestaTrazaReporte | null;
  readonly trazaContraparte: RespuestaTrazaReporte | null;
  readonly cargandoTrazaContraparte: boolean;
  readonly errorTrazaContraparte: string | null;
}

interface PresentacionActor {
  readonly principal: string;
  readonly detalles: readonly string[];
}

function tieneMarcadorDevolucion(datos: VerificacionDevolucion | null | undefined): boolean {
  return datos?.reporte_perdido_id != null || datos?.sin_contraparte === true;
}

function formatearAccion(
  accion: string,
  traza: RespuestaTrazaReporte,
): string {
  switch (accion) {
    case 'creacion':
      return 'Creación del reporte';
    case 'alta_reporte':
    case 'crear_reporte':
      return 'Reporte administrativo';
    case 'recepcion':
    case 'recepcion_reporte':
      return 'Recepción en Servicios';
    case 'devolucion':
    case 'devolucion_reporte':
      return tieneMarcadorDevolucion(traza.verificacion_devolucion)
        ? 'Devolución y archivo'
        : 'Enlace registrado';
    case 'cierre':
    case 'cierre_perdido':
    case 'cierre_reporte':
      return tieneMarcadorDevolucion(traza.enlace_cierre?.entrega_original)
        ? 'Cierre y archivo'
        : 'Cierre registrado';
    case 'donacion':
    case 'donacion_reporte':
      return 'Donación institucional';
    case 'archivo':
    case 'archivado':
    case 'archivo_reporte':
    case 'archivado_reporte':
      return 'Archivado';
    case 'reactivacion':
    case 'reactivacion_reporte':
      return 'Desarchivado';
    case 'edicion':
    case 'edicion_reporte':
      return 'Edición de metadatos';
    default:
      return accion.replace(/_/g, ' ');
  }
}

function formatearTipoActor(tipo: string | null | undefined): string | null {
  if (!tipo?.trim()) return null;
  if (tipo === 'admin') return 'Administrador';
  if (tipo === 'usuario') return 'Usuario';
  if (tipo === 'sistema') return 'Sistema';
  return tipo;
}

function presentarActor(item: EntradaTrazaHistorial): PresentacionActor {
  const nombre = item.realizado_por_nombre?.trim();
  const tipo = formatearTipoActor(item.tipo_realizado_por);
  const id = item.realizado_por !== null && item.realizado_por !== undefined
    ? `#${item.realizado_por}`
    : null;
  if (nombre) {
    return {
      principal: nombre,
      detalles: [
        ...(tipo ? [`Rol: ${tipo}`] : []),
        ...(id ? [`ID: ${id}`] : []),
      ],
    };
  }
  if (tipo) return { principal: tipo, detalles: id ? [`ID: ${id}`] : [] };
  return { principal: id ? `Administrador ${id}` : 'Actor no identificado', detalles: [] };
}

function presentarValor(valor: string | null): React.ReactNode {
  if (valor === null) return null;
  if (valor === '') {
    return <code aria-label="Valor vacío" className="rounded bg-page px-1 font-mono">&quot;&quot;</code>;
  }
  return valor;
}

function DatosEntrega({
  datos,
  titulo,
}: {
  readonly datos: VerificacionDevolucion;
  readonly titulo: string;
}) {
  return (
    <div className="mt-3 border-t border-info/20 pt-3">
      <p className="font-bold text-info">{titulo}</p>
      <dl className="mt-2 space-y-1.5 text-text-main">
        <div><dt className="inline font-semibold">Receptor: </dt><dd className="inline break-words">{datos.nombre_receptor}</dd></div>
        <div><dt className="inline font-semibold">Comprobante: </dt><dd className="inline break-words">{datos.referencia_comprobante}</dd></div>
        {datos.observacion !== null && datos.observacion !== undefined && (
          <div><dt className="inline font-semibold">Observación: </dt><dd className="inline break-words">{datos.observacion}</dd></div>
        )}
        {datos.usuario_id !== null && datos.usuario_id !== undefined && (
          <div><dt className="inline font-semibold">Cuenta interna: </dt><dd className="inline">#{datos.usuario_id}</dd></div>
        )}
        {datos.sin_contraparte === true && (
          <div><dt className="inline font-semibold">Motivo sin enlace: </dt><dd className="inline break-words">{datos.motivo_sin_contraparte ?? 'No disponible'}</dd></div>
        )}
      </dl>
    </div>
  );
}

const TrazaReporteCard: React.FC<TrazaReporteCardProps> = ({
  reporte,
  traza,
  trazaContraparte,
  cargandoTrazaContraparte,
  errorTrazaContraparte,
}) => {
  const historial = traza?.historial ?? [];
  const eventoCreacion = historial.find((item) => ['creacion', 'alta_reporte', 'crear_reporte'].includes(item.accion));
  const eventoCierre = historial.find((item) =>
    ['cierre', 'cierre_perdido', 'cierre_reporte'].includes(item.accion),
  );
  const eventoDevolucionContraparte = trazaContraparte?.historial.find((item) =>
    ['devolucion', 'devolucion_reporte'].includes(item.accion),
  );
  const autorNombre = reporte.tipo_autor === 'admin'
    ? reporte.administrador_nombre?.trim()
    : reporte.usuario_nombre?.trim();
  const autorId = reporte.tipo_autor === 'admin' ? reporte.administrador_id : reporte.usuario_id;

  return (
    <article className="min-w-0 rounded-card border border-border-ui bg-paper p-5 text-text-main">
      <h2 className="text-xl font-extrabold text-text-main">Historia y trazabilidad</h2>
      {!traza ? (
        <p className="mt-3 text-sm text-text-muted">Sin información de trazabilidad disponible.</p>
      ) : (
        <div className="mt-4 space-y-3">
          {traza.enlace_cierre ? (
            <section className="rounded-btn border border-info/30 bg-info-soft p-4 text-sm" aria-labelledby="detalle-enlace-title">
              <h3 id="detalle-enlace-title" className="flex items-center gap-2 font-bold text-info">
                <ArrowRightCircle size={17} aria-hidden="true" /> Enlace posterior registrado
              </h3>
              <p className="mt-2 text-text-main">
                Reporte perdido #{reporte.id} ↔ Hallazgo encontrado #{traza.enlace_cierre.reporte_encontrado_id}
              </p>
              <Link
                to={`/reportes/${traza.enlace_cierre.reporte_encontrado_id}`}
                className="mt-2 inline-flex min-h-11 items-center rounded-full border border-info/40 px-3 font-bold text-info hover:bg-paper focus-visible:outline-2 focus-visible:outline-brand"
              >
                Ver hallazgo encontrado
              </Link>
              {eventoCierre && <p className="mt-2 text-xs text-text-muted">Fecha del enlace: {eventoCierre.fecha}</p>}
              {traza.enlace_cierre.entrega_original ? (
                <DatosEntrega datos={traza.enlace_cierre.entrega_original} titulo="Entrega original del hallazgo" />
              ) : (
                <p className="mt-3 border-t border-info/20 pt-3 text-xs text-text-muted">No hay datos de entrega original disponibles.</p>
              )}
              {cargandoTrazaContraparte ? (
                <p className="mt-3 border-t border-info/20 pt-3 text-xs text-text-muted">Cargando operador y fecha de la entrega original…</p>
              ) : errorTrazaContraparte ? (
                <p className="mt-3 border-t border-info/20 pt-3 text-xs text-text-muted">{errorTrazaContraparte}</p>
              ) : eventoDevolucionContraparte ? (
                <div className="mt-3 border-t border-info/20 pt-3 text-xs text-text-main">
                  <p className="font-bold">Operador de la entrega original: {presentarActor(eventoDevolucionContraparte).principal}</p>
                  <p className="mt-1 text-text-muted">
                    {presentarActor(eventoDevolucionContraparte).detalles.join(' · ')}
                    {presentarActor(eventoDevolucionContraparte).detalles.length > 0 ? ' · ' : ''}
                    Fecha: {eventoDevolucionContraparte.fecha}
                  </p>
                </div>
              ) : (
                <p className="mt-3 border-t border-info/20 pt-3 text-xs text-text-muted">Información histórica no disponible.</p>
              )}
            </section>
          ) : reporte.tipo_reporte === 'perdido' ? (
            <section className="rounded-btn border border-border-ui bg-page p-4 text-sm" aria-labelledby="sin-enlace-title">
              <h3 id="sin-enlace-title" className="font-bold text-text-main">Sin enlace registrado</h3>
              <p className="mt-1 text-text-muted">{traza.nota_cierre_historico ?? 'Este reporte no tiene una contraparte de cierre registrada.'}</p>
            </section>
          ) : null}

          {traza.verificacion_devolucion && (
            <section className="rounded-btn border border-success/30 bg-success-soft p-4 text-sm" aria-labelledby="verificacion-devolucion-title">
              <h3 id="verificacion-devolucion-title" className="flex items-center gap-2 font-bold text-success">
                <CheckCircle size={17} aria-hidden="true" /> Verificación de la devolución
              </h3>
              <DatosEntrega datos={traza.verificacion_devolucion} titulo="Entrega registrada en este reporte" />
            </section>
          )}

          {traza.verificacion_devolucion?.sin_contraparte === true && (
            <p className="rounded-btn border border-border-ui bg-page p-3 text-sm text-text-muted">
              Cierre sin enlace: {traza.verificacion_devolucion.motivo_sin_contraparte ?? 'No disponible'}
            </p>
          )}

          <section aria-labelledby="historial-operaciones-title">
            <h3 id="historial-operaciones-title" className="font-bold text-text-main">Historial de operaciones</h3>
            {historial.length > 0 || !eventoCreacion ? (
              <ol className="mt-2 space-y-2" aria-label="Operaciones en orden cronológico">
                {!eventoCreacion && (
                  <li className="rounded-btn border border-border-ui bg-page p-3 text-sm">
                    <p className="text-xs font-bold uppercase tracking-wide text-text-muted">Origen del reporte</p>
                    <p className="font-bold text-text-main">Datos del reporte</p>
                    <p className="mt-1 text-xs text-text-muted">Fecha de creación: {reporte.fecha}</p>
                    <p className="mt-1 text-xs text-text-main">
                      Autor: {autorNombre || 'Autor no disponible en el registro histórico'}
                      {autorId !== null && autorId !== undefined ? ` · ID #${autorId}` : ''}
                    </p>
                    <p className="mt-1 text-xs text-text-muted">Fecha del incidente: {reporte.fecha_incidente}</p>
                  </li>
                )}
                {historial.length === 0 && !eventoCreacion && (
                  <li className="rounded-btn border border-dashed border-border-ui bg-page p-3 text-sm text-text-muted">
                    No hay registros de historial adicionales para este reporte.
                  </li>
                )}
                {historial.map((item) => {
                  const actor = presentarActor(item);
                  return (
                    <li key={item.id} className="rounded-btn border border-border-ui bg-page p-3 text-sm">
                      <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
                       <p className="font-bold text-text-main">{formatearAccion(item.accion, traza)}</p>
                        <p className="flex items-center gap-1.5 text-xs text-text-muted">
                          <Calendar size={14} aria-hidden="true" /> <time>{item.fecha}</time>
                        </p>
                      </div>
                      <p className="mt-2 text-xs font-semibold text-text-main">Responsable: {actor.principal}</p>
                      {actor.detalles.length > 0 && <p className="mt-0.5 text-xs text-text-muted">{actor.detalles.join(' · ')}</p>}
                      {(item.valor_anterior !== null || item.valor_nuevo !== null) && (
                        <dl className="mt-2 grid gap-2 border-t border-border-ui pt-2 sm:grid-cols-[1fr_auto_1fr]">
                          {item.valor_anterior !== null && <div><dt className="text-xs font-semibold text-text-muted">Valor anterior</dt><dd className="break-words text-text-main">{presentarValor(item.valor_anterior)}</dd></div>}
                          {item.valor_anterior !== null && item.valor_nuevo !== null && <span className="hidden self-center text-text-muted sm:block" aria-hidden="true">→</span>}
                          {item.valor_nuevo !== null && <div><dt className="text-xs font-semibold text-text-muted">Valor nuevo</dt><dd className="break-words text-text-main">{presentarValor(item.valor_nuevo)}</dd></div>}
                        </dl>
                      )}
                    </li>
                  );
                })}
              </ol>
            ) : (
              <p className="mt-2 rounded-btn border border-dashed border-border-ui bg-page p-3 text-sm text-text-muted">No hay registros de historial adicionales para este reporte.</p>
            )}
          </section>
        </div>
      )}
    </article>
  );
};

export default TrazaReporteCard;
