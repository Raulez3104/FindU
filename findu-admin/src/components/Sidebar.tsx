import React, { useEffect, useRef } from 'react';
import { NavLink } from 'react-router-dom';
import { Home, Package, Users, Settings, LogOut, X } from 'lucide-react';
import type { Administrador } from '../types/api';

interface SidebarProps {
  admin?: Administrador;
  onLogout: () => void;
  abiertoMovil?: boolean;
  alCerrarMovil?: () => void;
}

const Sidebar: React.FC<SidebarProps> = ({ 
  admin, 
  onLogout, 
  abiertoMovil = false, 
  alCerrarMovil 
}) => {
  const elementosMenu = [
    { id: 'dashboard', icono: <Home size={20} />, texto: 'Inicio', ruta: '/dashboard' },
    { id: 'reportes', icono: <Package size={20} />, texto: 'Reportes', ruta: '/reportes' },
    { id: 'usuarios', icono: <Users size={20} />, texto: 'Usuarios', ruta: '/usuarios' },
    { id: 'configuracion', icono: <Settings size={20} />, texto: 'Configuración', ruta: '/configuracion' },
  ];

  const rolTexto = admin?.rol || 'Administrador';
  const nombreTexto = admin?.nombre || 'Administrador';
  const correoTexto = admin?.correo || '';

  const drawerRef = useRef<HTMLDivElement>(null);

  // Manejo de Escape para cerrar drawer en móvil
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && abiertoMovil && alCerrarMovil) {
        alCerrarMovil();
      }
    };
    if (abiertoMovil) {
      window.addEventListener('keydown', handleKeyDown);
    }
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [abiertoMovil, alCerrarMovil]);

  const contenidoSidebar = (
    <aside 
      ref={drawerRef}
      className="w-64 bg-ink text-text-on-dark min-h-screen flex flex-col shrink-0 border-r border-border-dark select-none"
    >
      <div className="p-5 border-b border-border-dark flex items-center justify-between">
        <div>
          <h1 className="text-xl font-extrabold tracking-tight text-white flex items-center gap-1.5">
            <span>Find<span className="text-brand">-U</span></span>
            <span className="text-xs px-2 py-0.5 rounded-full bg-white/10 text-text-on-dark-muted font-medium">Panel</span>
          </h1>
          <p className="text-xs text-text-on-dark-muted mt-0.5">Gestión de Objetos</p>
        </div>
        {abiertoMovil && alCerrarMovil && (
          <button
            type="button"
            onClick={alCerrarMovil}
            className="lg:hidden p-1.5 rounded-lg text-text-on-dark-muted hover:text-white hover:bg-white/10 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand"
            aria-label="Cerrar menú de navegación"
          >
            <X size={20} />
          </button>
        )}
      </div>

      <nav className="flex-1 p-4 space-y-1.5 overflow-y-auto">
        {elementosMenu.map((item) => (
          <NavLink
            key={item.id}
            to={item.ruta}
            onClick={() => {
              if (abiertoMovil && alCerrarMovil) alCerrarMovil();
            }}
            className={({ isActive }) =>
              `flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm font-medium transition-all ${
                isActive
                  ? 'bg-brand text-ink font-bold shadow-sm'
                  : 'text-text-on-dark-muted hover:text-white hover:bg-white/10'
              }`
            }
          >
            {item.icono}
            <span>{item.texto}</span>
          </NavLink>
        ))}
      </nav>

      <div className="p-4 border-t border-border-dark space-y-3">
        <div className="p-3 bg-ink-card rounded-card border border-border-dark">
          <span className="inline-block px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded-full bg-brand-soft text-text-main">
            {rolTexto}
          </span>
          <p className="text-sm font-semibold text-white truncate mt-1.5">{nombreTexto}</p>
          {correoTexto && (
            <p className="text-xs text-text-on-dark-muted truncate mt-0.5">{correoTexto}</p>
          )}
        </div>

        <button
          type="button"
          onClick={onLogout}
          className="flex items-center justify-center gap-2.5 w-full py-2.5 px-3 rounded-xl text-sm font-semibold text-text-on-dark-muted hover:text-white hover:bg-white/10 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand"
        >
          <LogOut size={16} />
          <span>Cerrar Sesión</span>
        </button>
      </div>
    </aside>
  );

  return (
    <>
      {/* Sidebar fijo en desktop (>=1024px) */}
      <div className="hidden lg:flex shrink-0">
        {contenidoSidebar}
      </div>

      {/* Drawer overlay en móvil/tablet (<1024px) */}
      {abiertoMovil && (
        <div className="fixed inset-0 z-50 flex lg:hidden">
          <div 
            className="fixed inset-0 bg-ink/70 backdrop-blur-xs transition-opacity" 
            onClick={alCerrarMovil}
            aria-hidden="true"
          />
          <div className="relative flex-1 flex max-w-xs w-full z-10 shadow-2xl">
            {contenidoSidebar}
          </div>
        </div>
      )}
    </>
  );
};

export default Sidebar;
