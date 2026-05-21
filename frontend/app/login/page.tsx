'use client';

import { useState, useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth } from '@/modules/auth/hooks/useAuth';
import { authService } from '@/modules/auth/services/auth.service';

export default function LoginPage() {
  const router = useRouter();
  const { login, loading, error } = useAuth();
  const [email,    setEmail]    = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);

  // Si ya hay sesión válida, no mostramos el login: lo mandamos al dashboard.
  useEffect(() => {
    if (authService.isAuthenticated()) {
      router.replace('/inicio');
    }
  }, [router]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    await login({ email, password });
  };

  return (
    <div className="login-root">
      {/* Grid de fondo */}
      <div className="bg-grid" />
      <div className="bg-glow" />

      <div className="login-wrapper">
        {/* Panel izquierdo — branding */}
        <div className="brand-panel">
          <div className="brand-inner">
            <div className="logo-mark">
              <svg width="48" height="48" viewBox="0 0 48 48" fill="none">
                <rect x="4"  y="4"  width="18" height="18" rx="3" fill="#F97316"/>
                <rect x="26" y="4"  width="18" height="18" rx="3" fill="#F97316" opacity="0.5"/>
                <rect x="4"  y="26" width="18" height="18" rx="3" fill="#F97316" opacity="0.5"/>
                <rect x="26" y="26" width="18" height="18" rx="3" fill="#F97316" opacity="0.25"/>
              </svg>
            </div>
            <h1 className="brand-name">SIGMA</h1>
            <p className="brand-sub">Plataforma de Gestión Operativa</p>

            <div className="brand-divider" />

            <div className="brand-features">
              <FeatureItem icon="◈" text="Gestión de proyectos en tiempo real" />
              <FeatureItem icon="◈" text="Monitoreo de higiene ocupacional" />
              <FeatureItem icon="◈" text="Control de recursos y cronograma" />
              <FeatureItem icon="◈" text="Generación automática de informes" />
            </div>

            <div className="brand-footer">
              <span>San Martín Contratistas Generales</span>
            </div>
          </div>
        </div>

        {/* Panel derecho — formulario */}
        <div className="form-panel">
          <div className="form-inner">
            <div className="form-header">
              <h2 className="form-title">Iniciar sesión</h2>
              <p className="form-subtitle">Ingresa tus credenciales para continuar</p>
            </div>

            <form onSubmit={handleSubmit} className="form-body">
              {/* Email */}
              <div className="field-group">
                <label className="field-label" htmlFor="email">
                  Correo electrónico
                </label>
                <div className="field-wrap">
                  <span className="field-icon">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <rect x="2" y="4" width="20" height="16" rx="2"/>
                      <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>
                    </svg>
                  </span>
                  <input
                    id="email"
                    type="email"
                    className="field-input"
                    placeholder="usuario@sigma.pe"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    required
                    autoComplete="email"
                  />
                </div>
              </div>

              {/* Password */}
              <div className="field-group">
                <label className="field-label" htmlFor="password">
                  Contraseña
                </label>
                <div className="field-wrap">
                  <span className="field-icon">
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                      <rect x="3" y="11" width="18" height="11" rx="2" ry="2"/>
                      <path d="M7 11V7a5 5 0 0 1 10 0v4"/>
                    </svg>
                  </span>
                  <input
                    id="password"
                    type={showPass ? 'text' : 'password'}
                    className="field-input"
                    placeholder="••••••••"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    autoComplete="current-password"
                  />
                  <button
                    type="button"
                    className="field-toggle"
                    onClick={() => setShowPass(!showPass)}
                    tabIndex={-1}
                  >
                    {showPass ? (
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/>
                        <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/>
                        <line x1="1" y1="1" x2="23" y2="23"/>
                      </svg>
                    ) : (
                      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                        <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
                        <circle cx="12" cy="12" r="3"/>
                      </svg>
                    )}
                  </button>
                </div>
              </div>

              {/* Error */}
              {error && (
                <div className="error-box">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                    <circle cx="12" cy="12" r="10"/>
                    <line x1="12" y1="8" x2="12" y2="12"/>
                    <line x1="12" y1="16" x2="12.01" y2="16"/>
                  </svg>
                  <span>{error}</span>
                </div>
              )}

              {/* Submit */}
              <button
                type="submit"
                className="submit-btn"
                disabled={loading}
              >
                {loading ? (
                  <span className="btn-loading">
                    <span className="spinner" />
                    Verificando...
                  </span>
                ) : (
                  <span className="btn-text">
                    Ingresar al sistema
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                      <path d="M5 12h14M12 5l7 7-7 7"/>
                    </svg>
                  </span>
                )}
              </button>
            </form>

            <p className="form-help">
              ¿Problemas para ingresar? Contacta a tu administrador del sistema.
            </p>
          </div>
        </div>
      </div>

      <style>{`
        *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

        .login-root {
          min-height: 100vh;
          background: #0A0D14;
          display: flex;
          align-items: center;
          justify-content: center;
          font-family: 'DM Sans', 'Helvetica Neue', sans-serif;
          position: relative;
          overflow: hidden;
        }

        .bg-grid {
          position: absolute; inset: 0;
          background-image:
            linear-gradient(rgba(249,115,22,.06) 1px, transparent 1px),
            linear-gradient(90deg, rgba(249,115,22,.06) 1px, transparent 1px);
          background-size: 48px 48px;
          mask-image: radial-gradient(ellipse 80% 80% at 50% 50%, black 40%, transparent 100%);
        }

        .bg-glow {
          position: absolute;
          width: 600px; height: 600px;
          border-radius: 50%;
          background: radial-gradient(circle, rgba(249,115,22,.12) 0%, transparent 70%);
          top: 50%; left: 30%;
          transform: translate(-50%, -50%);
          pointer-events: none;
        }

        .login-wrapper {
          position: relative; z-index: 1;
          display: flex;
          width: 100%; max-width: 960px;
          min-height: 560px;
          border-radius: 20px;
          overflow: hidden;
          box-shadow: 0 0 0 1px rgba(255,255,255,.06), 0 32px 80px rgba(0,0,0,.6);
          margin: 24px;
        }

        /* ── Brand panel ── */
        .brand-panel {
          width: 420px; flex-shrink: 0;
          background: linear-gradient(145deg, #111827 0%, #0d1520 100%);
          border-right: 1px solid rgba(249,115,22,.15);
          padding: 48px 40px;
          display: flex; flex-direction: column;
          position: relative; overflow: hidden;
        }
        .brand-panel::before {
          content: '';
          position: absolute; top: -80px; right: -80px;
          width: 300px; height: 300px; border-radius: 50%;
          background: radial-gradient(circle, rgba(249,115,22,.08) 0%, transparent 70%);
        }

        .brand-inner { position: relative; z-index: 1; height: 100%; display: flex; flex-direction: column; }

        .logo-mark { margin-bottom: 20px; }

        .brand-name {
          font-size: 42px; font-weight: 800; letter-spacing: -2px;
          color: #fff;
          font-family: 'DM Mono', 'Courier New', monospace;
          line-height: 1;
        }

        .brand-sub {
          font-size: 13px; color: #6B7280; letter-spacing: .5px;
          margin-top: 8px; text-transform: uppercase;
        }

        .brand-divider {
          width: 40px; height: 2px;
          background: linear-gradient(90deg, #F97316, transparent);
          margin: 32px 0;
        }

        .brand-features { display: flex; flex-direction: column; gap: 16px; }

        .feature-item { display: flex; align-items: flex-start; gap: 12px; }
        .feature-icon { color: #F97316; font-size: 12px; margin-top: 2px; flex-shrink: 0; }
        .feature-text { font-size: 13.5px; color: #9CA3AF; line-height: 1.4; }

        .brand-footer {
          margin-top: auto; padding-top: 32px;
          font-size: 11px; color: #374151;
          text-transform: uppercase; letter-spacing: 1px;
        }

        /* ── Form panel ── */
        .form-panel {
          flex: 1;
          background: #0F1319;
          display: flex; align-items: center; justify-content: center;
          padding: 48px 40px;
        }

        .form-inner { width: 100%; max-width: 360px; }

        .form-header { margin-bottom: 36px; }
        .form-title {
          font-size: 26px; font-weight: 700; color: #F9FAFB;
          letter-spacing: -.5px;
        }
        .form-subtitle { font-size: 14px; color: #6B7280; margin-top: 6px; }

        .form-body { display: flex; flex-direction: column; gap: 20px; }

        .field-group { display: flex; flex-direction: column; gap: 7px; }

        .field-label {
          font-size: 12.5px; font-weight: 500;
          color: #9CA3AF; letter-spacing: .3px; text-transform: uppercase;
        }

        .field-wrap { position: relative; display: flex; align-items: center; }

        .field-icon {
          position: absolute; left: 14px;
          color: #4B5563; display: flex; pointer-events: none;
        }

        .field-input {
          width: 100%;
          background: rgba(255,255,255,.04);
          border: 1px solid rgba(255,255,255,.08);
          border-radius: 10px;
          padding: 12px 14px 12px 42px;
          font-size: 14px; color: #F9FAFB;
          outline: none;
          transition: border-color .2s, background .2s;
          font-family: inherit;
        }
        .field-input::placeholder { color: #374151; }
        .field-input:focus {
          border-color: rgba(249,115,22,.5);
          background: rgba(249,115,22,.04);
        }

        .field-toggle {
          position: absolute; right: 14px;
          background: none; border: none; cursor: pointer;
          color: #4B5563; display: flex; padding: 4px;
          transition: color .2s;
        }
        .field-toggle:hover { color: #9CA3AF; }

        .error-box {
          display: flex; align-items: center; gap: 10px;
          background: rgba(239,68,68,.08);
          border: 1px solid rgba(239,68,68,.2);
          border-radius: 8px; padding: 12px 14px;
          color: #FCA5A5; font-size: 13.5px;
          animation: shake .3s ease;
        }

        @keyframes shake {
          0%,100% { transform: translateX(0); }
          25% { transform: translateX(-6px); }
          75% { transform: translateX(6px); }
        }

        .submit-btn {
          width: 100%;
          background: linear-gradient(135deg, #F97316 0%, #EA580C 100%);
          border: none; border-radius: 10px;
          padding: 13px 20px;
          cursor: pointer;
          font-family: inherit; font-size: 14px; font-weight: 600;
          color: #fff;
          transition: opacity .2s, transform .15s, box-shadow .2s;
          box-shadow: 0 4px 20px rgba(249,115,22,.3);
          margin-top: 4px;
        }
        .submit-btn:hover:not(:disabled) {
          opacity: .92; transform: translateY(-1px);
          box-shadow: 0 6px 28px rgba(249,115,22,.4);
        }
        .submit-btn:active:not(:disabled) { transform: translateY(0); }
        .submit-btn:disabled { opacity: .6; cursor: not-allowed; }

        .btn-text, .btn-loading {
          display: flex; align-items: center; justify-content: center; gap: 8px;
        }

        .spinner {
          width: 16px; height: 16px; border-radius: 50%;
          border: 2px solid rgba(255,255,255,.3);
          border-top-color: #fff;
          animation: spin .7s linear infinite;
          flex-shrink: 0;
        }
        @keyframes spin { to { transform: rotate(360deg); } }

        .form-help {
          font-size: 12px; color: #374151; text-align: center;
          margin-top: 24px; line-height: 1.5;
        }

        /* Responsive */
        @media (max-width: 700px) {
          .brand-panel { display: none; }
          .form-panel { padding: 40px 24px; }
          .login-wrapper { margin: 16px; }
        }
      `}</style>
    </div>
  );
}

function FeatureItem({ icon, text }: { icon: string; text: string }) {
  return (
    <div className="feature-item">
      <span className="feature-icon">{icon}</span>
      <span className="feature-text">{text}</span>
    </div>
  );
}
