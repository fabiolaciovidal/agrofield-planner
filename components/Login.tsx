
import React, { useEffect, useState } from 'react';

interface LoginProps {
  onLogin: (username: string, password: string) => void;
  error?: string;
  isOnline: boolean;
}

const Login: React.FC<LoginProps> = ({ onLogin, error, isOnline }) => {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  useEffect(() => {
    if (error) setLoading(false);
  }, [error]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    onLogin(username, password);
  };

  return (
    <div className="data-entry-surface min-h-screen flex flex-col justify-center items-center p-4" style={{ background: '#f1f5f2' }}>
      <div className="max-w-md w-full bg-white p-6 sm:p-8 rounded-2xl border" style={{ borderColor: 'var(--pd-line)' }}>
        <div className="text-center mb-6">
            <img src="/agrocentro.png" alt="Agrocentro" className="mx-auto mb-3 h-16 w-auto" />
            <h1 className="pd-h1" style={{ fontSize: '1.5rem' }}>AgroField CRM</h1>
            <p className="pd-help" style={{ marginBottom: 0 }}>Registro de visitas a clientes y prospectos</p>
        </div>
        <form onSubmit={handleSubmit} className="space-y-6">
          {!isOnline && (
            <div className="rounded-md border border-amber-200 bg-amber-50 px-3 py-3 text-sm text-amber-800" role="status">
              <strong className="block">Este teléfono todavía no tiene una sesión offline disponible.</strong>
              Conéctalo a internet una sola vez e inicia sesión para activar el acceso sin conexión.
            </div>
          )}
          {error && (
            <div className="rounded-md border border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">
              {error}
            </div>
          )}
          <div>
            <label className="block text-sm font-medium text-gray-700">Correo electrónico</label>
            <input
              type="email"
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              required
              autoComplete="email"
              className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm placeholder-gray-400 focus:outline-none focus:ring-green-500 focus:border-green-500 sm:text-sm"
              placeholder="nombre@empresa.com"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-gray-700">Contraseña</label>
            <input
              type={showPassword ? 'text' : 'password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              required
              autoComplete="current-password"
              className="mt-1 block w-full px-3 py-2 border border-gray-300 rounded-md shadow-sm placeholder-gray-400 focus:outline-none focus:ring-green-500 focus:border-green-500 sm:text-sm"
              placeholder="Tu contraseña"
            />
            <button
              type="button"
              onClick={() => setShowPassword((visible) => !visible)}
              className="mt-2 text-xs font-semibold text-green-700 hover:text-green-800"
              aria-pressed={showPassword}
            >
              {showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'}
            </button>
          </div>
          <div>
            <button
              type="submit"
              disabled={loading || !username || !password}
              className="pd-btn primary wide"
            >
              {loading ? 'Ingresando...' : 'Ingresar'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

export default Login;
