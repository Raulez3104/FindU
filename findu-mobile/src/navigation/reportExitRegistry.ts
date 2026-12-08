export interface ReportExitState {
  enfocado: boolean;
  dirty: boolean;
  pasoActual: 1 | 2 | 3;
  onConfirmarDescarte: (destino?: string) => void;
}

let estado: ReportExitState | null = null;

export function registrarEstadoReporte(nuevoEstado: ReportExitState | null): void {
  estado = nuevoEstado;
}

export function retirarEstadoReporte(registro: ReportExitState): void {
  if (estado === registro) {
    estado = null;
  }
}

export function obtenerEstadoReporte(): ReportExitState | null {
  return estado;
}
