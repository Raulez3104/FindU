import React from 'react';

interface MenuItemProps {
  icono: React.ReactNode;
  texto: string;
  activo?: boolean;
  alHacer?: () => void;
}

const MenuItem: React.FC<MenuItemProps> = ({ 
  icono, 
  texto, 
  activo = false, 
  alHacer 
}) => {
  return (
    <button
      type="button"
      onClick={alHacer}
      className={`
        w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-sm transition-all duration-200
        ${activo 
          ? 'bg-brand text-ink font-bold shadow-sm' 
          : 'text-text-on-dark-muted hover:bg-white/10 hover:text-white font-medium'
        }
      `}
    >
      <span className="w-5 h-5 flex items-center justify-center">{icono}</span>
      <span>{texto}</span>
    </button>
  );
};

export default MenuItem;
