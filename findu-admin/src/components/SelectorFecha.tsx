import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { CalendarDays, ChevronLeft, ChevronRight, X } from 'lucide-react';

interface SelectorFechaProps {
  readonly id: string;
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
  readonly disabled?: boolean;
}

interface FechaCivil {
  readonly año: number;
  readonly mes: number;
  readonly dia: number;
}

function fechaHoy(): FechaCivil {
  const fecha = new Date();
  return { año: fecha.getFullYear(), mes: fecha.getMonth(), dia: fecha.getDate() };
}

function analizarFecha(valor: string): FechaCivil | null {
  const partes = /^(\d{4})-(\d{2})-(\d{2})$/.exec(valor);
  if (!partes) return null;
  const año = Number(partes[1]);
  const mes = Number(partes[2]) - 1;
  const dia = Number(partes[3]);
  const fecha = new Date(año, mes, dia);
  if (
    fecha.getFullYear() !== año ||
    fecha.getMonth() !== mes ||
    fecha.getDate() !== dia
  ) return null;
  return { año, mes, dia };
}

function formatearFecha(fecha: FechaCivil): string {
  return `${fecha.año}-${String(fecha.mes + 1).padStart(2, '0')}-${String(fecha.dia).padStart(2, '0')}`;
}

function desplazarFecha(fecha: FechaCivil, dias: number): FechaCivil {
  const siguiente = new Date(fecha.año, fecha.mes, fecha.dia + dias);
  return { año: siguiente.getFullYear(), mes: siguiente.getMonth(), dia: siguiente.getDate() };
}

const SelectorFecha: React.FC<SelectorFechaProps> = ({
  id,
  label,
  value,
  onChange,
  disabled = false,
}) => {
  const seleccionada = analizarFecha(value);
  const hoy = fechaHoy();
  const [abierto, setAbierto] = useState(false);
  const [mesVisible, setMesVisible] = useState({
    año: seleccionada?.año ?? hoy.año,
    mes: seleccionada?.mes ?? hoy.mes,
  });
  const disparador = useRef<HTMLButtonElement>(null);
  const calendario = useRef<HTMLDivElement>(null);
  const popover = useRef<HTMLDivElement>(null);
  const dias = useRef(new Map<string, HTMLButtonElement>());

  useLayoutEffect(() => {
    if (!abierto) return;
    const rectangulo = disparador.current?.getBoundingClientRect();
    if (!rectangulo || !popover.current) return;
    const altoEstimado = 430;
    const anchoEstimado = Math.min(320, window.innerWidth - 32);
    const espacioAbajo = window.innerHeight - rectangulo.bottom;
    const top = espacioAbajo >= altoEstimado + 8
      ? rectangulo.bottom + 8
      : Math.max(16, rectangulo.top - altoEstimado - 8);
    const left = Math.min(
      Math.max(16, rectangulo.left),
      Math.max(16, window.innerWidth - anchoEstimado - 16),
    );
    popover.current.style.top = `${top}px`;
    popover.current.style.left = `${left}px`;
    popover.current.style.visibility = 'visible';
    const clave = formatearFecha(analizarFecha(value) ?? fechaHoy());
    dias.current.get(clave)?.focus({ preventScroll: true });
  }, [abierto, value]);

  useEffect(() => {
    if (!abierto) return;
    const cerrarFuera = (evento: MouseEvent) => {
      if (!calendario.current?.contains(evento.target as Node) &&
        !disparador.current?.contains(evento.target as Node)) {
        setAbierto(false);
      }
    };
    const cerrarEscape = (evento: KeyboardEvent) => {
      if (evento.key === 'Escape') {
        evento.preventDefault();
        setAbierto(false);
        disparador.current?.focus({ preventScroll: true });
      }
    };
    document.addEventListener('mousedown', cerrarFuera);
    document.addEventListener('keydown', cerrarEscape);
    return () => {
      document.removeEventListener('mousedown', cerrarFuera);
      document.removeEventListener('keydown', cerrarEscape);
    };
  }, [abierto]);

  const diasMes = useMemo(() => {
    const primerDia = new Date(mesVisible.año, mesVisible.mes, 1);
    const inicioLunes = (primerDia.getDay() + 6) % 7;
    const cantidad = new Date(mesVisible.año, mesVisible.mes + 1, 0).getDate();
    return Array.from({ length: inicioLunes + cantidad }, (_, indice) => {
      if (indice < inicioLunes) return null;
      return {
        año: mesVisible.año,
        mes: mesVisible.mes,
        dia: indice - inicioLunes + 1,
      };
    });
  }, [mesVisible]);

  const moverMes = (delta: number) => {
    const fecha = new Date(mesVisible.año, mesVisible.mes + delta, 1);
    setMesVisible({ año: fecha.getFullYear(), mes: fecha.getMonth() });
  };

  const seleccionar = (fecha: FechaCivil) => {
    onChange(formatearFecha(fecha));
    setAbierto(false);
    disparador.current?.focus({ preventScroll: true });
  };

  const moverDesdeTeclado = (fecha: FechaCivil, diasDelta: number) => {
    const destino = desplazarFecha(fecha, diasDelta);
    setMesVisible({ año: destino.año, mes: destino.mes });
    requestAnimationFrame(() => dias.current.get(formatearFecha(destino))?.focus({ preventScroll: true }));
  };

  const mostrarValor = seleccionada
    ? `${String(seleccionada.dia).padStart(2, '0')}/${String(seleccionada.mes + 1).padStart(2, '0')}/${seleccionada.año}`
    : 'DD/MM/YYYY';
  const nombreMes = new Intl.DateTimeFormat('es-BO', {
    month: 'long',
    year: 'numeric',
  }).format(new Date(mesVisible.año, mesVisible.mes, 1));

  return (
    <div className="relative" ref={calendario}>
      <label htmlFor={id} className="text-sm font-semibold text-text-main">{label}</label>
      <button
        id={id}
        ref={disparador}
        type="button"
        disabled={disabled}
        aria-haspopup="dialog"
        aria-expanded={abierto}
        aria-label={`${label}: ${mostrarValor}`}
        onClick={() => {
          setAbierto((actual) => !actual);
        }}
        className="mt-1 flex min-h-11 w-full min-w-40 items-center justify-between gap-3 rounded-xl border border-text-muted/60 bg-paper px-3 py-2.5 text-left text-base text-text-main hover:border-brand/60 focus:border-brand focus:ring-2 focus:ring-brand/25 disabled:cursor-not-allowed disabled:bg-page disabled:opacity-60 sm:text-sm"
      >
        <span className={seleccionada ? 'text-text-main' : 'text-text-muted'}>{mostrarValor}</span>
        <CalendarDays size={17} aria-hidden="true" />
      </button>
      {abierto && (
        <div
          ref={popover}
          role="dialog"
          aria-label={`Calendario de ${label}`}
          style={{ visibility: 'hidden' }}
          className="fixed z-[80] max-h-[calc(100vh-2rem)] w-[min(20rem,calc(100vw-2rem))] overflow-y-auto rounded-xl border border-border-ui bg-paper p-3 text-text-main shadow-xl"
        >
          <div className="flex items-center justify-between gap-2">
            <button type="button" onClick={() => moverMes(-1)} aria-label="Mes anterior" className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-text-main hover:bg-brand-soft focus-visible:outline-brand"><ChevronLeft size={18} aria-hidden="true" /></button>
            <p className="text-sm font-bold capitalize" aria-live="polite">{nombreMes}</p>
            <button type="button" onClick={() => moverMes(1)} aria-label="Mes siguiente" className="inline-flex min-h-11 min-w-11 items-center justify-center rounded-lg text-text-main hover:bg-brand-soft focus-visible:outline-brand"><ChevronRight size={18} aria-hidden="true" /></button>
          </div>
          <div className="mt-2 grid grid-cols-7 text-center text-xs font-bold text-text-muted" aria-hidden="true">
            {['Lu', 'Ma', 'Mi', 'Ju', 'Vi', 'Sá', 'Do'].map((dia) => <span key={dia} className="py-2">{dia}</span>)}
          </div>
          <div role="grid" aria-label={nombreMes} className="grid grid-cols-7 gap-1">
            {diasMes.map((fecha, indice) => {
              if (!fecha) return <span key={`vacio-${indice}`} aria-hidden="true" />;
              const clave = formatearFecha(fecha);
              const esSeleccionada = seleccionada?.año === fecha.año &&
                seleccionada.mes === fecha.mes && seleccionada.dia === fecha.dia;
              const esHoy = hoy.año === fecha.año && hoy.mes === fecha.mes && hoy.dia === fecha.dia;
              return (
                <button
                  key={clave}
                  ref={(elemento) => {
                    if (elemento) dias.current.set(clave, elemento);
                    else dias.current.delete(clave);
                  }}
                  type="button"
                  role="gridcell"
                  aria-label={`${fecha.dia} de ${nombreMes}`}
                  aria-selected={esSeleccionada}
                  onClick={() => seleccionar(fecha)}
                  onKeyDown={(evento) => {
                    const movimientos: Record<string, number> = {
                      ArrowLeft: -1,
                      ArrowRight: 1,
                      ArrowUp: -7,
                      ArrowDown: 7,
                    };
                    if (movimientos[evento.key] !== undefined) {
                      evento.preventDefault();
                      moverDesdeTeclado(fecha, movimientos[evento.key]);
                    }
                  }}
                  className={`min-h-11 rounded-lg text-sm font-semibold text-text-main focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-brand ${esSeleccionada ? 'bg-brand-soft text-ink ring-2 ring-brand' : esHoy ? 'border border-brand bg-paper' : 'hover:bg-brand-soft'}`}
                >
                  {fecha.dia}
                </button>
              );
            })}
          </div>
          <div className="mt-3 flex justify-between gap-2 border-t border-border-ui pt-3">
            <button type="button" onClick={() => seleccionar(hoy)} className="min-h-11 rounded-full px-3 text-sm font-bold text-brand hover:bg-brand-soft focus-visible:outline-brand">Hoy</button>
            <button type="button" onClick={() => { onChange(''); setAbierto(false); disparador.current?.focus({ preventScroll: true }); }} className="inline-flex min-h-11 items-center gap-1 rounded-full px-3 text-sm font-bold text-text-main hover:bg-page focus-visible:outline-brand"><X size={15} aria-hidden="true" /> Limpiar</button>
          </div>
        </div>
      )}
    </div>
  );
};

export default SelectorFecha;
