import React, { useState } from 'react';
import {
  BarChart3,
  ExternalLink,
  LayoutDashboard,
  Maximize2,
  Minimize2,
  RefreshCw,
  ShieldAlert,
} from 'lucide-react';

interface GrafanaPanelProps {
  readonly dashboardUid?: string;
  readonly altura?: number;
}

const DASHBOARDS_DISPONIBLES = [
  { uid: 'findu-objetos', etiqueta: '1. Objetos y Reportes (General)' },
  { uid: 'findu-operaciones', etiqueta: '2. Eficiencia Operativa y Devoluciones' },
  { uid: 'findu-inventario', etiqueta: '3. Inventario y Custodia en Bodega' },
  { uid: 'findu-ubicaciones', etiqueta: '4. Puntos Críticos y Ubicaciones' },
  { uid: 'findu-auditoria', etiqueta: '5. Auditoría y Trazabilidad Administrativa' },
  { uid: 'findu-usuarios', etiqueta: '6. Comunidad Universitaria y Adopción' },
  { uid: '', etiqueta: 'Home de Grafana' },
];

const GrafanaPanel: React.FC<GrafanaPanelProps> = ({
  dashboardUid: uidInicial = 'findu-objetos',
  altura = 720,
}) => {
  const [selectedUid, setSelectedUid] = useState(uidInicial);
  const [recargarKey, setRecargarKey] = useState(0);
  const [enModoKiosk, setEnModoKiosk] = useState(true);

  // La ruta y los parámetros existentes se conservan: FindU solo dibuja el contenedor.
  const rutaBase = selectedUid
    ? `/grafana/d/${selectedUid}`
    : '/grafana/';

  const params = new URLSearchParams();
  if (enModoKiosk) {
    params.set('kiosk', '');
  }
  params.set('theme', 'light');

  const queryStr = params.toString() ? `?${params.toString()}` : '';
  const srcUrl = `${rutaBase}${queryStr}`;
  const urlDirecta = `http://localhost:3001${srcUrl}`;

  const handleRecargar = () => {
    setRecargarKey((prev) => prev + 1);
  };

  return (
    <section
      className="overflow-hidden rounded-panel border border-border-ui bg-paper shadow-sm"
      aria-labelledby="titulo-grafana"
    >
      <div className="border-b border-border-dark bg-ink px-4 py-5 text-text-on-dark sm:px-6">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
          <div className="flex min-w-0 items-start gap-3">
            <span
              className="flex size-11 shrink-0 items-center justify-center rounded-full bg-brand text-ink"
              aria-hidden="true"
            >
              <BarChart3 className="size-5" />
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <h2 id="titulo-grafana" className="text-lg font-extrabold sm:text-xl">
                  Dashboard institucional y analítica
                </h2>
                <span className="rounded-full border border-white/20 px-2.5 py-1 text-xs font-bold text-text-on-dark-muted">
                  Superadmin
                </span>
              </div>
              <p className="mt-1 max-w-2xl text-sm leading-5 text-text-on-dark-muted">
                Visualización administrativa servida por Grafana.
              </p>
            </div>
          </div>

          <a
            href={urlDirecta}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex min-h-11 w-fit items-center justify-center gap-2 rounded-full bg-brand px-5 py-2.5 text-sm font-bold text-ink transition-colors duration-200 hover:bg-brand-hover focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand active:bg-brand-hover motion-reduce:transition-none"
          >
            Abrir en Grafana
            <ExternalLink className="size-4" aria-hidden="true" />
          </a>
        </div>
      </div>

      <div className="flex flex-col gap-3 border-b border-border-ui bg-page px-4 py-4 sm:px-6 lg:flex-row lg:items-end lg:justify-between">
        <label className="block min-w-0 flex-1" htmlFor="selector-dashboard-grafana">
          <span className="mb-1.5 flex items-center gap-2 text-sm font-bold text-text-main">
            <LayoutDashboard className="size-4 text-brand" aria-hidden="true" />
            Tablero
          </span>
          <div className="findu-select-control lg:max-w-xl">
            <select
              id="selector-dashboard-grafana"
              value={selectedUid}
              onChange={(event) => setSelectedUid(event.target.value)}
              className="findu-select font-semibold"
            >
              {DASHBOARDS_DISPONIBLES.map((dashboard) => (
                <option key={dashboard.uid} value={dashboard.uid}>
                  {dashboard.etiqueta}
                </option>
              ))}
            </select>
          </div>
        </label>

        <div className="flex flex-wrap gap-2" aria-label="Controles de Grafana">
          <button
            type="button"
            onClick={() => setEnModoKiosk(!enModoKiosk)}
            className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-full border border-border-ui bg-paper px-4 py-2 text-sm font-bold text-text-main transition-colors duration-200 hover:border-brand hover:bg-brand-soft focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand active:bg-brand-soft motion-reduce:transition-none sm:flex-none"
            aria-pressed={!enModoKiosk}
          >
            {enModoKiosk ? (
              <Maximize2 className="size-4" aria-hidden="true" />
            ) : (
              <Minimize2 className="size-4" aria-hidden="true" />
            )}
            {enModoKiosk ? 'Ver controles' : 'Modo kiosk'}
          </button>

          <button
            type="button"
            onClick={handleRecargar}
            className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-full border border-border-ui bg-paper px-4 py-2 text-sm font-bold text-text-main transition-colors duration-200 hover:border-brand hover:bg-brand-soft focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand active:bg-brand-soft motion-reduce:transition-none sm:flex-none"
          >
            <RefreshCw className="size-4" aria-hidden="true" />
            Recargar
          </button>
        </div>
      </div>

      <div className="relative bg-page" style={{ height: `${altura}px` }}>
        <iframe
          key={`${recargarKey}-${selectedUid}-${enModoKiosk}`}
          src={srcUrl}
          title="Dashboard de Grafana"
          className="h-full w-full border-0"
        />
      </div>

      <div className="flex flex-col gap-2 border-t border-border-ui bg-page px-4 py-3 text-xs text-text-muted sm:px-6 lg:flex-row lg:items-center lg:justify-between">
        <span className="flex items-start gap-2">
          <ShieldAlert className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden="true" />
          <span>
            Cargando desde{' '}
            <code className="break-all rounded border border-border-ui bg-paper px-1">
              {srcUrl}
            </code>{' '}
            mediante el proxy local.
          </span>
        </span>
        <span>
          Puerto Grafana:{' '}
          <code className="rounded border border-border-ui bg-paper px-1">127.0.0.1:3001</code>
        </span>
      </div>
    </section>
  );
};

export default GrafanaPanel;
