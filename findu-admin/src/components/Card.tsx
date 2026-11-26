import React from 'react';

interface CardProps {
  children?: React.ReactNode;
  titulo?: string;
  className?: string;
}

const Card: React.FC<CardProps> = ({ children, titulo, className = '' }) => {
  return (
    <div className={`bg-paper rounded-card border border-border-ui shadow-sm overflow-hidden ${className}`}>
      {titulo && (
        <div className="px-6 py-4 border-b border-border-ui bg-paper">
          <h3 className="text-lg font-bold text-text-main">{titulo}</h3>
        </div>
      )}
      <div className="p-6 text-text-main">{children}</div>
    </div>
  );
};

export default Card;
