import React, { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Eye,
  EyeOff,
  AlertCircle,
  Loader2,
} from 'lucide-react';
import type { SesionAdministrativa } from '../types/api';
import { login } from '../services/authService';
import { ErrorApi } from '../services/api';

interface LoginProps {
  onLogin: (sesion: SesionAdministrativa) => void;
}

const Login: React.FC<LoginProps> = ({ onLogin }) => {
  const [correo, setCorreo] = useState('');
  const [contrasena, setContrasena] = useState('');
  const [errorCorreo, setErrorCorreo] = useState<string | null>(null);
  const [errorContrasena, setErrorContrasena] = useState<string | null>(null);
  const [mostrarContrasena, setMostrarContrasena] = useState(false);
  const [cargando, setCargando] = useState(false);
  const [errorGeneral, setErrorGeneral] = useState<string | null>(null);

  const navigate = useNavigate();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorGeneral(null);
    setErrorCorreo(null);
    setErrorContrasena(null);

    const correoLimpio = correo.trim();
    let hayErrorLocal = false;

    if (!correoLimpio) {
      setErrorCorreo('El correo institucional es requerido');
      hayErrorLocal = true;
    }
    if (!contrasena) {
      setErrorContrasena('La contraseña es requerida');
      hayErrorLocal = true;
    }

    if (hayErrorLocal) {
      return;
    }

    setCargando(true);

    try {
      const sesion = await login({
        correo: correoLimpio,
        contrasena,
      });

      onLogin(sesion);
      navigate('/dashboard');
    } catch (err) {
      if (err instanceof ErrorApi) {
        if (err.esNoAutenticado) {
          setErrorGeneral('Credenciales administrativas inválidas');
        } else if (err.esPeticionInvalida) {
          setErrorGeneral(err.message || 'Correo y contraseña son requeridos');
        } else {
          setErrorGeneral(err.message || 'Error al comunicarse con el servidor');
        }
      } else if (err instanceof Error) {
        setErrorGeneral(err.message);
      } else {
        setErrorGeneral('Ocurrió un error inesperado');
      }
    } finally {
      setCargando(false);
    }
  };

  return (
    <main className="grid min-h-screen bg-paper selection:bg-brand-soft selection:text-text-main lg:grid-cols-[minmax(20rem,0.85fr)_minmax(28rem,1.15fr)]">
      <section className="flex bg-ink px-6 py-8 text-text-on-dark sm:px-10 sm:py-10 lg:min-h-screen lg:items-center lg:px-14 xl:px-20">
        <div className="w-full max-w-lg">
          <p className="text-2xl font-extrabold tracking-tight sm:text-3xl">
            Find<span className="text-brand">-U</span>
          </p>
          <h1 className="mt-5 text-3xl font-extrabold tracking-tight sm:text-4xl">
            Panel Administrativo
          </h1>
          <p className="mt-4 max-w-md text-base leading-relaxed text-text-on-dark-muted">
            Acceso restringido a personal de servicios y administradores
          </p>
        </div>
      </section>

      <section className="flex items-center px-6 py-10 sm:px-10 lg:px-16 xl:px-24">
        <div className="mx-auto w-full max-w-md">
          <header className="mb-8">
            <h2 className="text-2xl font-bold tracking-tight text-text-main sm:text-3xl">
              Iniciar sesión
            </h2>
          </header>

          {errorGeneral && (
            <div
              role="alert"
              data-testid="error-msg"
              className="mb-6 flex items-start gap-3 rounded-xl border border-danger bg-red-50 p-3.5 text-sm text-danger"
            >
              <AlertCircle size={18} className="mt-0.5 shrink-0" />
              <div className="flex-1 font-medium leading-relaxed">{errorGeneral}</div>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-5" noValidate>
            <div>
              <label
                htmlFor="correo"
                className="mb-2 block text-sm font-semibold text-text-main"
              >
                Correo institucional <span className="text-danger">*</span>
              </label>
              <input
                id="correo"
                name="correo"
                type="email"
                autoComplete="email"
                value={correo}
                onChange={(e) => {
                  setCorreo(e.target.value);
                  if (errorCorreo) setErrorCorreo(null);
                }}
                disabled={cargando}
                required
                aria-invalid={Boolean(errorCorreo)}
                aria-describedby={errorCorreo ? 'error-correo' : undefined}
                className={`login-interactive min-h-12 w-full rounded-xl border bg-paper px-4 py-3 text-base text-text-main transition-[border-color,box-shadow,background-color] duration-200 placeholder:text-text-muted focus:outline-none disabled:cursor-not-allowed disabled:bg-page disabled:opacity-60 ${errorCorreo
                    ? 'border-danger focus:border-danger focus:ring-2 focus:ring-danger/20'
                    : 'border-text-muted hover:border-brand focus:border-brand focus:ring-2 focus:ring-brand/25'
                  }`}
                placeholder="admin@ejemplo.edu"
              />
              {errorCorreo && (
                <p id="error-correo" className="mt-1.5 flex items-center gap-1 text-sm font-medium text-danger">
                  <AlertCircle size={13} />
                  <span>{errorCorreo}</span>
                </p>
              )}
            </div>

            <div>
              <label
                htmlFor="contrasena"
                className="mb-2 block text-sm font-semibold text-text-main"
              >
                Contraseña <span className="text-danger">*</span>
              </label>
              <div className="relative">
                <input
                  id="contrasena"
                  name="contrasena"
                  type={mostrarContrasena ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={contrasena}
                  onChange={(e) => {
                    setContrasena(e.target.value);
                    if (errorContrasena) setErrorContrasena(null);
                  }}
                  disabled={cargando}
                  required
                  aria-invalid={Boolean(errorContrasena)}
                  aria-describedby={errorContrasena ? 'error-contrasena' : undefined}
                  className={`login-interactive min-h-12 w-full rounded-xl border bg-paper px-4 py-3 pr-12 text-base text-text-main transition-[border-color,box-shadow,background-color] duration-200 placeholder:text-text-muted focus:outline-none disabled:cursor-not-allowed disabled:bg-page disabled:opacity-60 ${errorContrasena
                      ? 'border-danger focus:border-danger focus:ring-2 focus:ring-danger/20'
                      : 'border-text-muted hover:border-brand focus:border-brand focus:ring-2 focus:ring-brand/25'
                    }`}
                  placeholder="••••••••••••"
                />
                <button
                  type="button"
                  onClick={() => setMostrarContrasena(!mostrarContrasena)}
                  disabled={cargando}
                  className="login-interactive absolute inset-y-0 right-0 flex min-h-11 w-12 items-center justify-center rounded-r-xl text-text-muted transition-colors duration-200 hover:text-text-main focus:outline-none disabled:opacity-50"
                  aria-label={mostrarContrasena ? 'Ocultar contraseña' : 'Ver contraseña'}
                >
                  {mostrarContrasena ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
              {errorContrasena && (
                <p id="error-contrasena" className="mt-1.5 flex items-center gap-1 text-sm font-medium text-danger">
                  <AlertCircle size={13} />
                  <span>{errorContrasena}</span>
                </p>
              )}
            </div>

            <button
              type="submit"
              disabled={cargando}
              className="login-interactive mt-3 flex min-h-12 w-full cursor-pointer items-center justify-center gap-2 rounded-full bg-brand px-4 py-3 font-bold text-ink transition-[background-color,box-shadow] duration-200 hover:bg-brand-hover hover:shadow-md focus:outline-none focus:ring-2 focus:ring-brand focus:ring-offset-2 focus:ring-offset-paper active:bg-brand-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              {cargando ? (
                <>
                  <Loader2 size={18} className="animate-spin text-ink motion-reduce:animate-none" />
                  <span>Verificando credenciales...</span>
                </>
              ) : (
                <span>Entrar al Panel</span>
              )}
            </button>
          </form>
        </div>
      </section>
    </main>
  );
};

export default Login;
