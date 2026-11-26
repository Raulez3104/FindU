import React from 'react';
import { Menu } from 'lucide-react';
import type { Administrador } from '../types/api';

interface HeaderProps {
  titulo: string;
  subtitulo: string;
  admin: Administrador;
  onLogout: () => void;
  alAbrirMenuMovil?: () => void;
  menuButtonRef?: React.RefObject<HTMLButtonElement | null>;
}

const Header: React.FC<HeaderProps> = ({ 
  titulo, 
  subtitulo, 
  admin, 
  onLogout,
  alAbrirMenuMovil,
  menuButtonRef
}) => {
  const nombre = admin.nombre || 'Administrador';
  const rol = admin.rol || 'personal';

  return (
    <header className="flex justify-between items-center px-4 sm:px-6 py-3.5 bg-paper border-b border-border-ui shadow-xs shrink-0">
      <div className="flex items-center gap-3">
        {alAbrirMenuMovil && (
          <button
            ref={menuButtonRef}
            type="button"
            onClick={alAbrirMenuMovil}
            className="lg:hidden p-2 rounded-lg text-text-muted hover:text-text-main hover:bg-page transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-brand"
            aria-label="Abrir menú de navegación"
          >
            <Menu size={22} />
          </button>
        )}
        <div>
          <h1 className="text-lg sm:text-xl font-extrabold text-text-main tracking-tight">{titulo}</h1>
          <p className="text-xs text-text-muted">{subtitulo}</p>
        </div>
      </div>

      <div className="flex items-center gap-3 sm:gap-4">
        <div className="text-right hidden sm:block">
          <p className="text-sm font-bold text-text-main">{nombre}</p>
          <span className="inline-block text-[11px] font-semibold text-text-muted uppercase">
            {rol}
          </span>
        </div>

        <button
          type="button"
          onClick={onLogout}
          className="inline-flex items-center justify-center px-3 py-1.5 rounded-full text-xs sm:text-sm font-semibold text-danger hover:bg-red-50 border border-transparent hover:border-red-200 transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-danger"
        >
          Cerrar Sesión
        </button>
      </div>
    </header>
  );
};

export default Header;
