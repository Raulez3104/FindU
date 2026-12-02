import React, { useState } from 'react';
import { Outlet, useLocation, useNavigate } from 'react-router-dom';
import Navbar from './Navbar';
import type { AdminData } from '../AppRoutes';

interface AplicacionLayoutProps {
  admin: AdminData;
  onLogout: () => void;
}

const AplicacionLayout: React.FC<AplicacionLayoutProps> = ({ admin, onLogout }) => {
  const navigate = useNavigate();
  const location = useLocation();
  const [menuCompactoAbierto, setMenuCompactoAbierto] = useState(false);
  const rutaConTransicion =
    location.pathname === '/dashboard' ||
    location.pathname === '/reportes' ||
    location.pathname === '/reclamos';

  const handleLogout = () => {
    onLogout();
    navigate('/login');
  };

  return (
    <div className="flex min-h-screen flex-col bg-page">
      <Navbar
        admin={admin}
        menuCompactoAbierto={menuCompactoAbierto}
        onCambiarMenuCompacto={setMenuCompactoAbierto}
        onLogout={handleLogout}
      />

      <main className="flex-1 bg-page">
        <div
          key={rutaConTransicion ? location.pathname : 'ruta-protegida'}
          className={`mx-auto w-full max-w-7xl p-4 sm:p-6 lg:p-8 ${
            rutaConTransicion ? 'contenido-ruta-entrada' : ''
          }`}
        >
          <Outlet />
        </div>
      </main>
    </div>
  );
};

export default AplicacionLayout;
