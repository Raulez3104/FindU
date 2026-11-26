import React from 'react';

type BadgeVariant = 'exito' | 'advertencia' | 'peligro' | 'informacion' | 'marca' | 'defecto';

interface BadgeProps {
  children?: React.ReactNode;
  variante?: BadgeVariant;
  className?: string;
}

const Badge: React.FC<BadgeProps> = ({ children, variante = 'defecto', className = '' }) => {
  const clasesVariante: Record<BadgeVariant, string> = {
    exito: 'bg-emerald-50 text-success border border-emerald-200',
    advertencia: 'bg-amber-50 text-warning border border-amber-200',
    peligro: 'bg-red-50 text-danger border border-red-200',
    informacion: 'bg-blue-50 text-info border border-blue-200',
    marca: 'bg-brand-soft text-text-main font-bold border border-brand/30',
    defecto: 'bg-gray-100 text-text-muted border border-border-ui',
  };

  return (
    <span className={`inline-flex items-center px-2.5 py-1 rounded-full text-xs font-semibold ${clasesVariante[variante]} ${className}`}>
      {children}
    </span>
  );
};

export default Badge;
