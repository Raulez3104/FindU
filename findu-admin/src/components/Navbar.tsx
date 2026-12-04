import React, { useCallback, useEffect, useRef, useState } from 'react';
import { NavLink } from 'react-router-dom';
import {
  ChevronDown,
  ClipboardCheck,
  Home,
  HandHeart,
  BarChart3,
  LogOut,
  Menu,
  Package,
  Settings,
  Users,
  X,
} from 'lucide-react';
import type { Administrador } from '../types/api';

interface NavbarProps {
  admin: Administrador;
  menuCompactoAbierto: boolean;
  onCambiarMenuCompacto: (abierto: boolean) => void;
  onLogout: () => void;
}

interface DestinoNavegacion {
  id: string;
  icono: React.ReactNode;
  texto: string;
  ruta: string;
  heredado?: boolean;
}

type OrigenMenuSesion = 'escritorio' | 'compacto' | null;

const destinos: DestinoNavegacion[] = [
  { id: 'dashboard', icono: <Home size={18} />, texto: 'Inicio', ruta: '/dashboard' },
  { id: 'reportes', icono: <Package size={18} />, texto: 'Reportes', ruta: '/reportes' },
  { id: 'informes', icono: <BarChart3 size={18} />, texto: 'Informes', ruta: '/informes' },
  {
    id: 'reclamos',
    icono: <ClipboardCheck size={18} />,
    texto: 'Reclamos',
    ruta: '/reclamos',
  },
  {
    id: 'donaciones',
    icono: <HandHeart size={18} />,
    texto: 'Donaciones',
    ruta: '/donaciones',
  },
  {
    id: 'usuarios',
    icono: <Users size={18} />,
    texto: 'Usuarios',
    ruta: '/usuarios',
    heredado: true,
  },
  {
    id: 'configuracion',
    icono: <Settings size={18} />,
    texto: 'Configuración',
    ruta: '/configuracion',
    heredado: true,
  },
];

const clasesDestino =
  'inline-flex min-h-11 items-center gap-2 rounded-full px-3.5 py-2 text-sm font-semibold ' +
  'transition-colors duration-200 focus-visible:outline focus-visible:outline-2 ' +
  'focus-visible:outline-offset-2 focus-visible:outline-brand active:bg-brand-soft ' +
  'motion-reduce:transition-none';

const selectorEnfocable =
  'a[href], button:not([disabled]), input:not([disabled]), select:not([disabled]), ' +
  'textarea:not([disabled]), [tabindex]:not([tabindex="-1"])';

const elementosEnfocables = (contenedor: HTMLElement | null) =>
  contenedor
    ? Array.from(contenedor.querySelectorAll<HTMLElement>(selectorEnfocable)).filter(
        (elemento) => elemento.getClientRects().length > 0,
      )
    : [];

const Navbar: React.FC<NavbarProps> = ({
  admin,
  menuCompactoAbierto,
  onCambiarMenuCompacto,
  onLogout,
}) => {
  const botonMenuRef = useRef<HTMLButtonElement>(null);
  const panelMenuRef = useRef<HTMLDivElement>(null);
  const navegacionEscritorioRef = useRef<HTMLElement>(null);
  const panelSesionRef = useRef<HTMLDivElement>(null);
  const dialogoConfirmacionRef = useRef<HTMLDivElement>(null);
  const botonSesionEscritorioRef = useRef<HTMLButtonElement>(null);
  const botonSesionCompactoRef = useRef<HTMLButtonElement>(null);
  const botonCerrarSesionRef = useRef<HTMLButtonElement>(null);
  const botonCancelarConfirmacionRef = useRef<HTMLButtonElement>(null);
  const ultimoDisparadorSesionRef = useRef<HTMLButtonElement | null>(null);
  const [origenMenuSesion, setOrigenMenuSesion] = useState<OrigenMenuSesion>(null);
  const [confirmacionAbierta, setConfirmacionAbierta] = useState(false);

  const cerrarMenuCompacto = useCallback(
    (devolverFoco = true) => {
      onCambiarMenuCompacto(false);
      if (devolverFoco) {
        window.requestAnimationFrame(() => botonMenuRef.current?.focus());
      }
    },
    [onCambiarMenuCompacto],
  );

  const cerrarMenuSesion = useCallback((devolverFoco = true) => {
    setOrigenMenuSesion(null);
    if (devolverFoco) {
      window.requestAnimationFrame(() => ultimoDisparadorSesionRef.current?.focus());
    }
  }, []);

  const cancelarConfirmacion = useCallback(() => {
    setConfirmacionAbierta(false);
    window.requestAnimationFrame(() => botonCerrarSesionRef.current?.focus());
  }, [setConfirmacionAbierta]);

  useEffect(() => {
    const escritorio = window.matchMedia('(min-width: 1024px)');
    let eraEscritorio = escritorio.matches;

    const cerrarCapasAlCruzar = (esEscritorio: boolean) => {
      if (esEscritorio === eraEscritorio) return;
      eraEscritorio = esEscritorio;

      const focoActivo = document.activeElement;
      const focoEnLayoutQueSeOculta = esEscritorio
        ? focoActivo === botonMenuRef.current || panelMenuRef.current?.contains(focoActivo)
        : focoActivo === botonSesionEscritorioRef.current ||
          navegacionEscritorioRef.current?.contains(focoActivo);
      const hayCapasAbiertas =
        menuCompactoAbierto || Boolean(origenMenuSesion) || confirmacionAbierta;

      if (!hayCapasAbiertas && !focoEnLayoutQueSeOculta) return;

      onCambiarMenuCompacto(false);
      setOrigenMenuSesion(null);
      setConfirmacionAbierta(false);
      window.requestAnimationFrame(() => {
        const destinoVisible = esEscritorio
          ? botonSesionEscritorioRef.current
          : botonMenuRef.current;
        destinoVisible?.focus();
      });
    };
    const cerrarAlCruzarBreakpoint = (event: MediaQueryListEvent) => {
      cerrarCapasAlCruzar(event.matches);
    };
    const cerrarAlRedimensionar = () => {
      cerrarCapasAlCruzar(window.innerWidth >= 1024);
    };

    escritorio.addEventListener('change', cerrarAlCruzarBreakpoint);
    window.addEventListener('resize', cerrarAlRedimensionar);
    return () => {
      escritorio.removeEventListener('change', cerrarAlCruzarBreakpoint);
      window.removeEventListener('resize', cerrarAlRedimensionar);
    };
  }, [
    confirmacionAbierta,
    menuCompactoAbierto,
    onCambiarMenuCompacto,
    origenMenuSesion,
  ]);

  useEffect(() => {
    if (!menuCompactoAbierto && !origenMenuSesion && !confirmacionAbierta) return;

    const controlarTeclado = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        if (confirmacionAbierta) {
          cancelarConfirmacion();
        } else if (origenMenuSesion) {
          cerrarMenuSesion();
        } else {
          cerrarMenuCompacto();
        }
        return;
      }

      if (event.key !== 'Tab') return;
      const capaActiva = confirmacionAbierta
        ? dialogoConfirmacionRef.current
        : origenMenuSesion
          ? panelSesionRef.current
          : panelMenuRef.current;
      const elementos = elementosEnfocables(capaActiva);
      if (elementos.length === 0) return;

      const primero = elementos[0];
      const ultimo = elementos[elementos.length - 1];
      if (event.shiftKey && document.activeElement === primero) {
        event.preventDefault();
        ultimo.focus();
      } else if (!event.shiftKey && document.activeElement === ultimo) {
        event.preventDefault();
        primero.focus();
      }
    };

    document.addEventListener('keydown', controlarTeclado);
    return () => document.removeEventListener('keydown', controlarTeclado);
  }, [
    cancelarConfirmacion,
    cerrarMenuCompacto,
    cerrarMenuSesion,
    confirmacionAbierta,
    menuCompactoAbierto,
    origenMenuSesion,
  ]);

  useEffect(() => {
    if (!menuCompactoAbierto || origenMenuSesion || confirmacionAbierta) return;
    const frame = window.requestAnimationFrame(() => {
      elementosEnfocables(panelMenuRef.current)[0]?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [confirmacionAbierta, menuCompactoAbierto, origenMenuSesion]);

  useEffect(() => {
    if (!origenMenuSesion || confirmacionAbierta) return;
    const frame = window.requestAnimationFrame(() => botonCerrarSesionRef.current?.focus());
    return () => window.cancelAnimationFrame(frame);
  }, [confirmacionAbierta, origenMenuSesion]);

  useEffect(() => {
    if (!confirmacionAbierta) return;
    const frame = window.requestAnimationFrame(() =>
      botonCancelarConfirmacionRef.current?.focus(),
    );
    return () => window.cancelAnimationFrame(frame);
  }, [confirmacionAbierta]);

  const nombre = admin.nombre || 'Administrador';
  const rol = admin.rol || 'Administrador';
  const correo = admin.correo || '';

  const abrirMenuSesion = (
    origen: Exclude<OrigenMenuSesion, null>,
    disparador: HTMLButtonElement | null,
  ) => {
    ultimoDisparadorSesionRef.current = disparador;
    setOrigenMenuSesion(origen);
  };

  const confirmarLogout = () => {
    setConfirmacionAbierta(false);
    setOrigenMenuSesion(null);
    onLogout();
  };

  const renderDestino = (destino: DestinoNavegacion, compacto = false) => (
    <NavLink
      key={destino.id}
      to={destino.ruta}
      onClick={() => {
        if (compacto) cerrarMenuCompacto(false);
      }}
      aria-label={
        destino.heredado
          ? `${destino.texto}, enlace de navegación heredado`
          : destino.texto
      }
      title={destino.heredado ? 'Enlace de navegación heredado' : undefined}
      className={({ isActive }) =>
        `${clasesDestino} ${compacto ? 'w-full justify-start px-4' : ''} ${
          isActive
            ? 'bg-brand-soft text-text-main shadow-sm'
            : 'text-text-muted hover:bg-page hover:text-text-main'
        }`
      }
    >
      <span aria-hidden="true">{destino.icono}</span>
      <span>{destino.texto}</span>
      {destino.heredado && compacto && (
        <span className="ml-auto text-xs font-medium text-text-muted">
          Enlace heredado
        </span>
      )}
    </NavLink>
  );

  const renderDisparadorSesion = (compacto = false) => {
    const origen = compacto ? 'compacto' : 'escritorio';
    const abierto = origenMenuSesion === origen;
    const ref = compacto ? botonSesionCompactoRef : botonSesionEscritorioRef;

    return (
      <button
        ref={ref}
        type="button"
        onClick={() => {
          if (abierto) {
            cerrarMenuSesion();
          } else {
            abrirMenuSesion(origen, ref.current);
          }
        }}
        className={`group flex min-h-12 min-w-0 items-center gap-3 rounded-xl border border-transparent px-3 py-2 text-left transition-[background-color,border-color,color] duration-200 hover:border-border-ui hover:bg-page focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand active:bg-brand-soft motion-reduce:transition-none ${
          compacto ? 'w-full' : ''
        }`}
        aria-label={`Abrir menú de sesión de ${nombre}, rol ${rol}${
          correo ? `, correo ${correo}` : ''
        }`}
        aria-expanded={abierto}
        aria-controls={abierto ? 'menu-sesion' : undefined}
        aria-haspopup="menu"
      >
        <span className="min-w-0 flex-1">
          <span className="block truncate text-sm font-bold text-text-main">{nombre}</span>
          <span className="block max-w-48 truncate text-xs font-medium text-text-muted">
            {rol}
            {correo ? ` · ${correo}` : ''}
          </span>
        </span>
        <ChevronDown
          size={17}
          className={`shrink-0 text-text-muted transition-transform duration-200 motion-reduce:transition-none ${
            abierto ? 'rotate-180' : ''
          }`}
          aria-hidden="true"
        />
      </button>
    );
  };

  return (
    <header className="sticky top-0 z-50 border-b border-border-ui bg-paper shadow-sm">
      <div className="mx-auto flex min-h-18 w-full max-w-[1600px] items-center gap-4 px-4 sm:px-6 lg:px-8">
        <div className="flex shrink-0 items-center" aria-label="FindU Panel">
          <div className="leading-tight">
            <p className="text-xl font-extrabold tracking-tight text-text-main">
              Find<span className="text-brand">-U</span>
            </p>
            <p className="text-xs font-medium text-text-muted">Panel administrativo</p>
          </div>
        </div>

        <nav
          ref={navegacionEscritorioRef}
          className="ml-2 hidden flex-1 items-center justify-center gap-1 lg:flex"
          aria-label="Navegación principal"
        >
          {destinos.filter((destino) => destino.id !== 'donaciones' || admin.rol === 'admin').map((destino) => renderDestino(destino))}
        </nav>

        <div className="ml-auto hidden min-w-0 border-l border-border-ui pl-3 lg:block">
          {renderDisparadorSesion()}
        </div>

        <button
          ref={botonMenuRef}
          type="button"
          onClick={() => onCambiarMenuCompacto(!menuCompactoAbierto)}
          className="ml-auto inline-flex size-11 items-center justify-center rounded-full border border-border-ui bg-paper text-text-main transition-colors duration-200 hover:border-brand hover:bg-brand-soft focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand active:bg-brand-soft lg:hidden motion-reduce:transition-none"
          aria-label={
            menuCompactoAbierto ? 'Cerrar menú de navegación' : 'Abrir menú de navegación'
          }
          aria-expanded={menuCompactoAbierto}
          aria-controls="menu-navegacion-compacto"
        >
          {menuCompactoAbierto ? (
            <X size={22} aria-hidden="true" />
          ) : (
            <Menu size={22} aria-hidden="true" />
          )}
        </button>
      </div>

      <div
        className={`fixed inset-x-0 bottom-0 top-18 z-40 lg:hidden ${
          menuCompactoAbierto ? 'visible' : 'invisible pointer-events-none'
        }`}
        aria-hidden={!menuCompactoAbierto}
      >
        <div
          className={`absolute inset-0 bg-ink/55 transition-opacity duration-200 motion-reduce:transition-none ${
            menuCompactoAbierto ? 'opacity-100' : 'opacity-0'
          }`}
          onMouseDown={() => cerrarMenuCompacto()}
          aria-hidden="true"
        />
        <div
          id="menu-navegacion-compacto"
          ref={panelMenuRef}
          role="dialog"
          aria-modal="true"
          aria-label="Menú de navegación"
          className={`relative ml-auto flex h-full w-full max-w-sm flex-col border-l border-border-ui bg-paper shadow-2xl transition-[transform,opacity] duration-200 motion-reduce:transform-none motion-reduce:transition-none ${
            menuCompactoAbierto
              ? 'translate-x-0 opacity-100'
              : 'translate-x-3 opacity-0'
          }`}
        >
          <div className="flex items-start justify-between border-b border-border-ui px-4 py-4">
            <div className="min-w-0 flex-1 pr-2">{renderDisparadorSesion(true)}</div>
            <button
              type="button"
              onClick={() => cerrarMenuCompacto()}
              className="inline-flex size-11 shrink-0 items-center justify-center rounded-full text-text-muted transition-colors duration-200 hover:bg-page hover:text-text-main focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand active:bg-brand-soft motion-reduce:transition-none"
              aria-label="Cerrar menú de navegación"
            >
              <X size={21} aria-hidden="true" />
            </button>
          </div>

          <nav className="flex-1 space-y-1 overflow-y-auto p-4" aria-label="Navegación compacta">
            {destinos.filter((destino) => destino.id !== 'donaciones' || admin.rol === 'admin').map((destino) => renderDestino(destino, true))}
          </nav>
        </div>
      </div>

      {origenMenuSesion && (
        <>
          <div
            className="fixed inset-0 z-[55] bg-ink/15"
            onMouseDown={() => cerrarMenuSesion()}
            aria-hidden="true"
          />
          <div
            id="menu-sesion"
            ref={panelSesionRef}
            role="menu"
            aria-label={`Sesión de ${nombre}, rol ${rol}${
              correo ? `, correo ${correo}` : ''
            }`}
            className="capa-funcional-entrada fixed inset-x-4 top-20 z-[60] ml-auto w-auto max-w-sm rounded-card border border-border-ui bg-paper p-3 shadow-2xl sm:right-6 sm:left-auto sm:w-96 lg:right-8"
          >
            <div className="px-3 py-2">
              <p className="truncate text-sm font-bold text-text-main">{nombre}</p>
              {correo && <p className="mt-1 truncate text-sm text-text-muted">{correo}</p>}
              <p className="mt-1 truncate text-xs font-semibold text-text-muted">{rol}</p>
            </div>
            <div className="my-2 h-px bg-border-ui" aria-hidden="true" />
            <button
              ref={botonCerrarSesionRef}
              type="button"
              role="menuitem"
              onClick={() => setConfirmacionAbierta(true)}
              className="inline-flex min-h-12 w-full items-center gap-3 rounded-xl px-3 py-2 text-left text-sm font-bold text-danger transition-[background-color,color] duration-200 hover:bg-red-50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger active:bg-red-100 motion-reduce:transition-none"
            >
              <LogOut size={17} aria-hidden="true" />
              <span>Cerrar sesión</span>
            </button>
          </div>
        </>
      )}

      {confirmacionAbierta && (
        <div
          className="fixed inset-0 z-[70] flex items-center justify-center bg-ink/60 p-4"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) cancelarConfirmacion();
          }}
        >
          <div
            ref={dialogoConfirmacionRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="titulo-confirmar-salida"
            aria-describedby="detalle-confirmar-salida"
            className="capa-funcional-entrada w-full max-w-md rounded-panel border border-border-ui bg-paper p-6 shadow-2xl"
          >
            <h2 id="titulo-confirmar-salida" className="text-xl font-extrabold text-text-main">
              ¿Seguro?
            </h2>
            <p id="detalle-confirmar-salida" className="mt-2 text-sm leading-6 text-text-muted">
              La sesión administrativa se cerrará y volverás al acceso de FindU.
            </p>
            <div className="mt-6 flex flex-col-reverse gap-3 sm:flex-row sm:justify-end">
              <button
                ref={botonCancelarConfirmacionRef}
                type="button"
                onClick={cancelarConfirmacion}
                className="inline-flex min-h-12 items-center justify-center rounded-full border border-border-ui bg-paper px-5 py-2.5 text-sm font-bold text-text-main transition-[background-color,border-color] duration-200 hover:border-text-muted hover:bg-page focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand active:bg-brand-soft motion-reduce:transition-none"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={confirmarLogout}
                className="inline-flex min-h-12 items-center justify-center rounded-full bg-danger px-5 py-2.5 text-sm font-bold text-white transition-[background-color,box-shadow] duration-200 hover:bg-red-800 hover:shadow-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-danger active:bg-red-900 motion-reduce:transition-none"
              >
                Confirmar salida
              </button>
            </div>
          </div>
        </div>
      )}
    </header>
  );
};

export default Navbar;
