import React, { useEffect, useState, useCallback } from 'react';
import {
  Archive,
  Box,
  CheckCircle2,
  ClipboardList,
  PackageCheck,
  PackageSearch,
  RefreshCw,
  SearchCheck,
} from 'lucide-react';
import Badge from './Badge';
import GrafanaPanel from './GrafanaPanel';
import type { EstadisticasReportes, Reporte, EstadoReporte } from '../types/api';
import { listarReportes, obtenerEstadisticas } from '../services/reportService';
import { restaurarSesion } from '../services/authService';
import { ErrorApi } from '../services/api';

function obtenerVarianteBadge(estado: EstadoReporte): 'exito' | 'advertencia' | 'peligro' | 'informacion' {
  switch (estado) {
    case 'Perdido':
      return 'peligro';
    case 'Encontrado':
    case 'En servicios':
      return 'advertencia';
    case 'Devuelto':
      return 'exito';
    case 'Donado':
      return 'informacion';
    default:
      return 'informacion';
  }
}

const DashboardView: React.FC = () => {
  const sesion = restaurarSesion(Date.now());
  const rol = (sesion?.administrador?.rol || '').toLowerCase().trim();
  const esSuperadmin = rol === 'superadmin';

  const [estadisticas, setEstadisticas] = useState<EstadisticasReportes | null>(null);
  const [actividadReciente, setActividadReciente] = useState<Reporte[]>([]);
  const [cargando, setCargando] = useState(!esSuperadmin);
  const [error, setError] = useState<string | null>(null);

  const cargarDatos = useCallback(async () => {
    if (esSuperadmin) {
      setCargando(false);
      return;
    }

    setCargando(true);
    setError(null);

    try {
      const [statsData, reportesData] = await Promise.all([
        obtenerEstadisticas(),
        listarReportes(),
      ]);

      setEstadisticas(statsData);
      setActividadReciente(reportesData.slice(0, 5));
    } catch (err) {
      if (err instanceof ErrorApi) {
        if (err.esNoAutorizado) {
          setError('No tienes permisos para visualizar las estadísticas de este panel.');
        } else if (err.esNoAutenticado) {
          setError('Tu sesión ha expirado o no es válida.');
        } else {
          setError(err.message || 'Error al obtener los datos del panel.');
        }
      } else if (err instanceof Error) {
        setError(err.message);
      } else {
        setError('Ocurrió un error inesperado al cargar el panel.');
      }
    } finally {
      setCargando(false);
    }
  }, [esSuperadmin]);

  useEffect(() => {
    void cargarDatos();
  }, [cargarDatos]);

  if (esSuperadmin) {
    return (
      <div className="space-y-5">
        <header className="flex flex-col gap-1">
          <p className="border-l-4 border-brand pl-2 text-sm font-bold text-text-main">
            Supervisión institucional
          </p>
          <h1 className="text-2xl font-extrabold tracking-tight text-text-main sm:text-3xl">
            Analítica de FindU
          </h1>
          <p className="max-w-2xl text-sm leading-6 text-text-muted">
            Consulta los tableros administrativos disponibles sin salir del panel.
          </p>
        </header>
        <GrafanaPanel dashboardUid="findu-objetos" altura={820} />
      </div>
    );
  }

  if (cargando) {
    return (
      <section
        className="rounded-panel border border-border-ui bg-paper p-6 shadow-sm sm:p-8"
        aria-live="polite"
        aria-busy="true"
      >
        <div className="flex items-center gap-4">
          <span
            className="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand"
            aria-hidden="true"
          >
            <RefreshCw className="size-5" />
          </span>
          <div>
            <h1 className="text-lg font-bold text-text-main">Cargando panel de administración</h1>
            <p className="mt-1 text-sm text-text-muted">
              Consultando indicadores y actividad reciente.
            </p>
          </div>
        </div>
      </section>
    );
  }

  if (error) {
    return (
      <section
        className="rounded-panel border border-danger/30 bg-red-50 p-6 shadow-sm"
        role="alert"
      >
        <div className="max-w-2xl">
          <p className="text-sm font-bold text-danger">No se pudo actualizar el dashboard</p>
          <h1 className="mt-1 text-xl font-extrabold text-text-main">Error al cargar el panel</h1>
          <p className="mt-2 text-sm leading-6 text-text-main">{error}</p>
          <button
            type="button"
            onClick={() => void cargarDatos()}
            className="mt-5 inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-danger px-5 py-2.5 text-sm font-bold text-white transition-colors duration-200 hover:bg-red-800 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger active:bg-red-900 motion-reduce:transition-none"
          >
            <RefreshCw className="size-4" aria-hidden="true" />
            Reintentar
          </button>
        </div>
      </section>
    );
  }

  const porEstado = estadisticas?.porEstado || {};

  const tarjetasResumen = [
    {
      titulo: 'Total de reportes',
      valor: estadisticas?.total ?? 0,
      descripcion: 'Registros recibidos',
      icono: ClipboardList,
      color: 'text-text-on-dark',
      fondo: 'bg-ink text-text-on-dark',
      iconoFondo: 'bg-white/10 text-brand',
      descripcionColor: 'text-text-on-dark-muted',
    },
    {
      titulo: 'Reportes activos',
      valor: estadisticas?.activos ?? 0,
      descripcion: 'Visibles en operación',
      icono: PackageCheck,
      color: 'text-info',
      fondo: 'bg-paper text-text-main',
      iconoFondo: 'bg-blue-50 text-info',
      descripcionColor: 'text-text-muted',
    },
    {
      titulo: 'Reportes archivados',
      valor: estadisticas?.inactivos ?? 0,
      descripcion: 'Fuera del listado activo',
      icono: Archive,
      color: 'text-text-muted',
      fondo: 'bg-paper text-text-main',
      iconoFondo: 'bg-gray-100 text-text-muted',
      descripcionColor: 'text-text-muted',
    },
  ];

  const tarjetasEstados = [
    { titulo: 'Perdido', valor: porEstado['Perdido'] ?? 0, color: 'text-danger', icono: PackageSearch },
    { titulo: 'Encontrado', valor: porEstado['Encontrado'] ?? 0, color: 'text-warning', icono: SearchCheck },
    { titulo: 'En servicios', valor: porEstado['En servicios'] ?? 0, color: 'text-brand', icono: Box },
    { titulo: 'Devuelto', valor: porEstado['Devuelto'] ?? 0, color: 'text-success', icono: CheckCircle2 },
    { titulo: 'Donado', valor: porEstado['Donado'] ?? 0, color: 'text-info', icono: PackageCheck },
  ];

  return (
    <div className="space-y-7">
      <header className="flex flex-col gap-1">
        <p className="border-l-4 border-brand pl-2 text-sm font-bold text-text-main">
          Operación de reportes
        </p>
        <h1 className="text-2xl font-extrabold tracking-tight text-text-main sm:text-3xl">
          Panel de control
        </h1>
        <p className="max-w-2xl text-sm leading-6 text-text-muted">
          Indicadores y actividad reciente obtenidos del registro administrativo.
        </p>
      </header>

      <section aria-labelledby="resumen-dashboard">
        <div className="mb-3 flex items-end justify-between gap-4">
          <div>
            <h2 id="resumen-dashboard" className="text-lg font-extrabold text-text-main">
              Resumen general
            </h2>
            <p className="mt-0.5 text-sm text-text-muted">Estado actual del inventario de reportes.</p>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
          {tarjetasResumen.map((item) => {
            const Icono = item.icono;
            return (
              <article
                key={item.titulo}
                className={`rounded-card border border-border-ui p-5 shadow-sm ${item.fondo}`}
              >
                <div className="flex items-start justify-between gap-4">
                  <div>
                    <p className="text-sm font-semibold">{item.titulo}</p>
                    <p className={`mt-3 text-4xl font-extrabold tabular-nums ${item.color}`}>
                      {item.valor}
                    </p>
                    <p className={`mt-1 text-xs font-medium ${item.descripcionColor}`}>
                      {item.descripcion}
                    </p>
                  </div>
                  <span
                    className={`flex size-10 shrink-0 items-center justify-center rounded-full ${item.iconoFondo}`}
                    aria-hidden="true"
                  >
                    <Icono className="size-5" />
                  </span>
                </div>
              </article>
            );
          })}
        </div>
      </section>

      <section aria-labelledby="estados-dashboard">
        <div className="mb-3">
          <h2 id="estados-dashboard" className="text-lg font-extrabold text-text-main">
            Distribución por estado
          </h2>
          <p className="mt-0.5 text-sm text-text-muted">
            Las cinco etapas institucionales del contrato vigente.
          </p>
        </div>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {tarjetasEstados.map((item) => {
            const Icono = item.icono;
            return (
              <article
                key={item.titulo}
                className="rounded-card border border-border-ui bg-paper p-4 shadow-sm"
              >
                <div className="flex items-center justify-between gap-2">
                  <p className="text-sm font-semibold text-text-muted">{item.titulo}</p>
                  <Icono className={`size-4 shrink-0 ${item.color}`} aria-hidden="true" />
                </div>
                <p className={`mt-3 text-3xl font-extrabold tabular-nums ${item.color}`}>
                  {item.valor}
                </p>
              </article>
            );
          })}
        </div>
      </section>

      <section
        className="overflow-hidden rounded-card border border-border-ui bg-paper shadow-sm"
        aria-labelledby="actividad-dashboard"
      >
        <div className="border-b border-border-ui px-5 py-4 sm:px-6">
          <h2 id="actividad-dashboard" className="text-lg font-extrabold text-text-main">
            Actividad reciente
          </h2>
          <p className="mt-0.5 text-sm text-text-muted">
            Últimos reportes devueltos por la lectura administrativa.
          </p>
        </div>

        {actividadReciente.length === 0 ? (
          <div className="flex flex-col items-center px-5 py-10 text-center">
            <span
              className="flex size-11 items-center justify-center rounded-full bg-page text-text-muted"
              aria-hidden="true"
            >
              <ClipboardList className="size-5" />
            </span>
            <p className="mt-3 text-sm font-semibold text-text-main">Sin actividad reciente</p>
            <p className="mt-1 max-w-md text-sm text-text-muted">
              No hay reportes recientes en la respuesta actual.
            </p>
          </div>
        ) : (
          <div className="divide-y divide-border-ui">
            {actividadReciente.map((item) => {
              const ubicacionTexto =
                item.ubicacion_nombre || item.ubicacion_otro || item.campus;
              const autorTexto =
                item.tipo_autor === 'admin'
                  ? item.administrador_nombre || 'Administrador'
                  : item.usuario_nombre || 'Estudiante';

              return (
                <article
                  key={item.id}
                  className="flex flex-col gap-3 px-5 py-4 sm:flex-row sm:items-center sm:justify-between sm:px-6"
                >
                  <div className="min-w-0">
                    <p className="break-words font-bold text-text-main">{item.titulo}</p>
                    <p className="mt-1 text-sm leading-5 text-text-muted">
                      {item.fecha} · {ubicacionTexto} · Autor: {autorTexto}
                    </p>
                  </div>

                  <div className="flex shrink-0 flex-wrap items-center gap-2">
                    <Badge variante={obtenerVarianteBadge(item.estado)}>
                      {item.estado}
                    </Badge>
                    {!item.activo && <Badge variante="defecto">Archivado</Badge>}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </section>
    </div>
  );
};

export default DashboardView;
