import React from 'react';
import type { TipoPeriodoInforme } from '../types/api';
import type { EstadoPeriodoInforme } from '../services/informesPeriodo';
import SelectorFecha from './SelectorFecha';

interface SelectorPeriodoInformeProps {
  readonly tipo: TipoPeriodoInforme;
  readonly estado: EstadoPeriodoInforme;
  readonly onSemanaChange: (valor: string) => void;
  readonly onMesChange: (valor: number) => void;
  readonly onAnioChange: (valor: string) => void;
  readonly disabled?: boolean;
}

const meses = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
];

const SelectorPeriodoInforme: React.FC<SelectorPeriodoInformeProps> = ({
  tipo,
  estado,
  onSemanaChange,
  onMesChange,
  onAnioChange,
  disabled = false,
}) => (
  <div className="space-y-3">
    {tipo === 'semana' && (
      <div>
        <SelectorFecha
          id="fecha-informe"
          label="Elige un día de esa semana"
          value={estado.semana}
          disabled={disabled}
          onChange={onSemanaChange}
        />
        <p className="mt-1 text-xs text-text-muted">La semana se calcula de lunes a domingo.</p>
      </div>
    )}
    {tipo === 'mes' && (
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-sm font-semibold text-text-main">
          Mes
          <select
            className="mt-1 min-h-11 w-full rounded-xl border border-text-muted/60 bg-paper px-3 text-text-main focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand"
            value={estado.mes}
            disabled={disabled}
            onChange={(evento) => onMesChange(Number(evento.target.value))}
          >
            {meses.map((mes, indice) => <option key={mes} value={indice + 1}>{mes}</option>)}
          </select>
        </label>
        <CampoAño value={estado.anio} disabled={disabled} onChange={onAnioChange} />
      </div>
    )}
    {tipo === 'anio' && <CampoAño value={estado.anio} disabled={disabled} onChange={onAnioChange} />}
  </div>
);

function CampoAño({
  value,
  disabled,
  onChange,
}: {
  readonly value: string;
  readonly disabled: boolean;
  readonly onChange: (value: string) => void;
}) {
  return (
    <label className="text-sm font-semibold text-text-main">
      Año
      <input
        type="number"
        inputMode="numeric"
        min={1000}
        max={9999}
        step={1}
        placeholder="YYYY"
        value={value}
        disabled={disabled}
        onChange={(evento) => onChange(evento.target.value)}
        className="mt-1 min-h-11 w-full rounded-xl border border-text-muted/60 bg-paper px-3 text-text-main focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand"
      />
    </label>
  );
}

export default SelectorPeriodoInforme;
