'use client';

import { useState, useEffect, useRef, useCallback, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { useAuth, rutaInicioParaRol } from '@/modules/auth/hooks/useAuth';
import { authService } from '@/modules/auth/services/auth.service';
import SplashScreen from '@/components/SplashScreen';

export default function LoginPage() {
  const router = useRouter();
  const { login, loading, error } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [shaking, setShaking] = useState(false);
  const [showSplash, setShowSplash] = useState(false);
  const [targetRoute, setTargetRoute] = useState<string | null>(null);

  const cardRef = useRef<HTMLDivElement>(null);
  const prevErrorRef = useRef<string | null>(null);

  useEffect(() => {
    document.title = 'Iniciar sesión | SIGMA';
  }, []);

  useEffect(() => {
    const usuario = authService.getUsuario();
    if (usuario) {
      router.replace(rutaInicioParaRol(usuario.rol?.nombre));
    }
  }, [router]);

  useEffect(() => {
    queueMicrotask(() => setMounted(true));
  }, []);

  useEffect(() => {
    if (error && error !== prevErrorRef.current) {
      queueMicrotask(() => {
        setShaking(true);
        setTimeout(() => setShaking(false), 500);
      });
    }
    prevErrorRef.current = error ?? null;
  }, [error]);

  const handleMouseMove = useCallback((e: React.MouseEvent) => {
    if (!cardRef.current) return;
    const rect = cardRef.current.getBoundingClientRect();
    const x = (e.clientX - rect.left) / rect.width - 0.5;
    const y = (e.clientY - rect.top) / rect.height - 0.5;
    cardRef.current.style.transform = `perspective(1000px) rotateX(${y * -4}deg) rotateY(${x * 4}deg)`;
  }, []);

  const handleMouseLeave = useCallback(() => {
    if (cardRef.current) {
      cardRef.current.style.transform = 'perspective(1000px) rotateX(0deg) rotateY(0deg)';
    }
  }, []);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!email.trim() || password.length < 6) {
      setShaking(true);
      setTimeout(() => setShaking(false), 500);
      return;
    }
    const usuarioLogueado = await login({ email, password }, { skipRedirect: true });
    if (usuarioLogueado) {
      setTargetRoute(rutaInicioParaRol(usuarioLogueado.rol?.nombre));
      setShowSplash(true);
    }
  };

  if (showSplash) {
    return <SplashScreen onComplete={() => targetRoute && router.replace(targetRoute)} />;
  }

  return (
    <div className="login-root">
      {/* Animated nebula background */}
      <div className="nebula-bg">
        <div className="nebula-orb orb-1" />
        <div className="nebula-orb orb-2" />
        <div className="nebula-orb orb-3" />
        <div className="nebula-orb orb-4" />
      </div>

      <div className={`login-layout ${mounted ? 'mounted' : ''}`}>
        {/* Left: Brand */}
        <div className="brand-panel">
          <div className="brand-content">
            <h1 className="brand-name">SIGMA</h1>
            <p className="brand-sub">PLATAFORMA DE GESTIÓN OPERATIVA</p>

            <div className="brand-features">
              <FeatureItem icon="layers" text="Gestión de proyectos en tiempo real" />
              <FeatureItem icon="activity" text="Monitoreo de higiene ocupacional" />
              <FeatureItem icon="trending" text="Control de recursos y cronograma" />
              <FeatureItem icon="file" text="Generación automática de informes" />
            </div>
          </div>

          <footer className="brand-footer">SAN MARTÍN CONTRATISTAS GENERALES</footer>
        </div>

        {/* Right: Card */}
        <div
          ref={cardRef}
          className={`form-card ${shaking ? 'shake' : ''}`}
          onMouseMove={handleMouseMove}
          onMouseLeave={handleMouseLeave}
        >
          <div className="card-glow" />

          <h2 className="form-title">Iniciar sesión</h2>
          <p className="form-subtitle">Ingresa tus credenciales para continuar</p>

          <form onSubmit={handleSubmit} className="form-body">
            <div className="field-group">
              <label className="field-label">CORREO ELECTRÓNICO</label>
              <div className="field-wrap">
                <span className="field-icon">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="2" y="4" width="20" height="16" rx="2"/>
                    <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7"/>
                  </svg>
                </span>
                <input
                  type="email"
                  className="field-input"
                  placeholder="usuario@sigma.pe"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  autoComplete="email"
                />
              </div>
            </div>

            <div className="field-group">
              <label className="field-label">CONTRASEÑA</label>
              <div className="field-wrap">
                <span className="field-icon">
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <rect x="3" y="11" width="18" height="11" rx="2"/>
                    <path d="M7 11V7a5 5 0 0 1 10 0v4"/>
                  </svg>
                </span>
                <input
                  type={showPass ? 'text' : 'password'}
                  className="field-input"
                  placeholder="••••••••"
                  value={password}
                  onChange={e => setPassword(e.target.value)}
                  autoComplete="current-password"
                />
                <button type="button" className="field-toggle" onClick={() => setShowPass(!showPass)} tabIndex={-1}>
                  {showPass ? (
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M17.94 17.94A10.07 10.07 0 0 1 12 20c-7 0-11-8-11-8a18.45 18.45 0 0 1 5.06-5.94"/>
                      <path d="M9.9 4.24A9.12 9.12 0 0 1 12 4c7 0 11 8 11 8a18.5 18.5 0 0 1-2.16 3.19"/>
                      <line x1="1" y1="1" x2="23" y2="23"/>
                    </svg>
                  ) : (
                    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M1 12s4-8 11-8 11 8 11 8-4 8-11 8-11-8-11-8z"/>
                      <circle cx="12" cy="12" r="3"/>
                    </svg>
                  )}
                </button>
              </div>
            </div>

            {error && (
              <div className="error-box">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                  <circle cx="12" cy="12" r="10"/><line x1="12" y1="8" x2="12" y2="12"/><line x1="12" y1="16" x2="12.01" y2="16"/>
                </svg>
                <span>{error}</span>
              </div>
            )}

            <button type="submit" className="submit-btn" disabled={loading}>
              {loading ? (
                <>
                  <span className="spinner" />
                  <span>Ingresando...</span>
                </>
              ) : (
                <>
                  <span>Ingresar al sistema</span>
                  <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M5 12h14"/><path d="m12 5 7 7-7 7"/>
                  </svg>
                </>
              )}
            </button>
          </form>
        </div>
      </div>

      <style>{`
        .login-root {
          min-height: 100vh;
          font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
          position: relative;
          overflow: hidden;
          display: flex;
          align-items: center;
          justify-content: center;
          background: #030712;
        }

        /* ═══ Animated Nebula Background ═══ */
        .nebula-bg {
          position: absolute; inset: 0;
          overflow: hidden;
          z-index: 0;
        }
        .nebula-orb {
          position: absolute;
          border-radius: 50%;
          filter: blur(80px);
          opacity: 0.6;
          animation-timing-function: ease-in-out;
          animation-iteration-count: infinite;
        }
        .orb-1 {
          width: 600px; height: 600px;
          background: radial-gradient(circle, #0ea5e9 0%, #0369a1 40%, transparent 70%);
          top: -10%; left: 20%;
          animation: drift1 4s infinite alternate;
        }
        .orb-2 {
          width: 500px; height: 500px;
          background: radial-gradient(circle, #06b6d4 0%, #0e7490 40%, transparent 70%);
          bottom: -15%; right: 10%;
          animation: drift2 5s infinite alternate;
        }
        .orb-3 {
          width: 400px; height: 400px;
          background: radial-gradient(circle, #10b981 0%, #065f46 40%, transparent 70%);
          top: 30%; right: 30%;
          opacity: 0.35;
          animation: drift3 6s infinite alternate;
        }
        .orb-4 {
          width: 350px; height: 350px;
          background: radial-gradient(circle, #3b82f6 0%, #1e3a8a 40%, transparent 70%);
          bottom: 20%; left: 5%;
          opacity: 0.45;
          animation: drift4 4.5s infinite alternate;
        }

        @keyframes drift1 {
          0% { transform: translate(0, 0) scale(1); }
          50% { transform: translate(120px, -60px) scale(1.2); }
          100% { transform: translate(-80px, 80px) scale(0.9); }
        }
        @keyframes drift2 {
          0% { transform: translate(0, 0) scale(1); }
          50% { transform: translate(-100px, 70px) scale(1.15); }
          100% { transform: translate(90px, -50px) scale(0.95); }
        }
        @keyframes drift3 {
          0% { transform: translate(0, 0) scale(1); }
          50% { transform: translate(80px, 90px) scale(1.25); }
          100% { transform: translate(-70px, -60px) scale(0.85); }
        }
        @keyframes drift4 {
          0% { transform: translate(0, 0) scale(1); }
          50% { transform: translate(-90px, -80px) scale(1.2); }
          100% { transform: translate(100px, 60px) scale(0.9); }
        }

        /* ═══ Layout ═══ */
        .login-layout {
          position: relative; z-index: 1;
          display: flex;
          align-items: center;
          width: 100%; max-width: 1100px;
          padding: 40px;
          gap: 80px;
          opacity: 0;
          transform: translateY(20px);
          transition: opacity 0.8s ease, transform 0.8s ease;
        }
        .login-layout.mounted {
          opacity: 1;
          transform: translateY(0);
        }

        /* ═══ Brand Panel ═══ */
        .brand-panel {
          flex: 1;
          display: flex; flex-direction: column;
          justify-content: center;
          gap: 0;
        }
        .brand-content {
          display: flex; flex-direction: column;
        }
        .brand-name {
          font-size: 72px;
          font-weight: 200;
          color: #fff;
          letter-spacing: 0.22em;
          line-height: 1;
          margin: 0 0 12px;
        }
        .brand-sub {
          font-size: 11px;
          font-weight: 600;
          color: #22d3ee;
          letter-spacing: 0.25em;
          text-transform: uppercase;
          margin: 0 0 40px;
        }
        .brand-features {
          display: flex; flex-direction: column; gap: 14px;
        }
        .feature-item {
          display: flex; align-items: center; gap: 12px;
        }
        .feature-icon-box {
          width: 32px; height: 32px;
          border-radius: 8px;
          background: rgba(6, 182, 212, 0.08);
          border: 1px solid rgba(6, 182, 212, 0.3);
          display: flex; align-items: center; justify-content: center;
          flex-shrink: 0;
          box-shadow: 0 0 10px rgba(6, 182, 212, 0.2);
        }
        .feature-icon-box svg {
          width: 15px; height: 15px;
          stroke: #22d3ee;
          fill: none;
          stroke-width: 2;
          stroke-linecap: round;
          stroke-linejoin: round;
        }
        .feature-text {
          font-size: 14px;
          color: rgba(255,255,255,0.9);
          font-weight: 500;
          letter-spacing: 0.02em;
        }

        .brand-footer {
          font-size: 10px;
          color: #475569;
          letter-spacing: 0.25em;
          text-transform: uppercase;
          margin-top: 60px;
          padding-top: 20px;
          border-top: 1px solid rgba(255,255,255,0.04);
        }

        /* ═══ Card ═══ */
        .form-card {
          width: 400px; flex-shrink: 0;
          background: rgba(15, 23, 42, 0.45);
          backdrop-filter: blur(24px) saturate(150%);
          -webkit-backdrop-filter: blur(24px) saturate(150%);
          border: 1px solid rgba(255, 255, 255, 0.1);
          border-radius: 24px;
          padding: 36px 32px;
          position: relative;
          overflow: hidden;
          box-shadow: 0 20px 50px rgba(0,0,0,0.5), 0 0 40px rgba(6,182,212,0.06);
          transition: transform 0.15s ease-out, border-color 0.4s;
          transform-style: preserve-3d;
          will-change: transform;
        }
        .form-card:hover {
          border-color: rgba(6, 182, 212, 0.2);
        }
        .card-glow {
          position: absolute; inset: 0;
          background: linear-gradient(135deg, rgba(6,182,212,0.05) 0%, transparent 50%, rgba(59,130,246,0.04) 100%);
          pointer-events: none;
        }

        .shake { animation: shakeAnim 0.4s ease; }
        @keyframes shakeAnim {
          0%,100% { transform: perspective(1000px) translateX(0); }
          20% { transform: perspective(1000px) translateX(-6px); }
          40% { transform: perspective(1000px) translateX(6px); }
          60% { transform: perspective(1000px) translateX(-4px); }
          80% { transform: perspective(1000px) translateX(4px); }
        }

        .form-title {
          font-size: 24px; font-weight: 700; color: #fff;
          margin: 0 0 4px;
        }
        .form-subtitle {
          font-size: 12px; color: #94a3b8;
          margin: 0 0 24px;
        }
        .form-body { display: flex; flex-direction: column; gap: 18px; }

        .field-group { display: flex; flex-direction: column; gap: 6px; }
        .field-label {
          font-size: 10px; font-weight: 700; color: #64748b;
          letter-spacing: 0.12em; font-family: monospace;
        }
        .field-wrap { position: relative; display: flex; align-items: center; }
        .field-icon {
          position: absolute; left: 14px; color: #64748b;
          display: flex; pointer-events: none;
          transition: color 0.3s;
        }
        .field-wrap:focus-within .field-icon { color: #22d3ee; }

        .field-input {
          width: 100%;
          background: rgba(2, 6, 23, 0.6);
          border: 1px solid rgba(255,255,255,0.1);
          border-radius: 12px;
          padding: 12px 40px 12px 42px;
          font-size: 14px; color: #e2e8f0;
          outline: none; font-family: monospace;
          transition: border-color 0.3s, box-shadow 0.3s;
        }
        .field-input::placeholder { color: #475569; }
        .field-input:focus {
          border-color: rgba(6, 182, 212, 0.5);
          box-shadow: 0 0 0 3px rgba(6, 182, 212, 0.1);
        }

        .field-toggle {
          position: absolute; right: 14px;
          background: none; border: none; cursor: pointer;
          color: #64748b; display: flex; padding: 4px;
          transition: color 0.2s;
        }
        .field-toggle:hover { color: #e2e8f0; }

        .error-box {
          display: flex; align-items: center; gap: 8px;
          background: rgba(239,68,68,.08);
          border: 1px solid rgba(239,68,68,.3);
          border-radius: 12px; padding: 10px 12px;
          color: #fca5a5; font-size: 12px;
        }

        .submit-btn {
          width: 100%;
          background: linear-gradient(135deg, #2563eb, #00a6ff, #06b6d4);
          border: 1px solid rgba(6,182,212,0.2);
          border-radius: 12px;
          padding: 14px;
          cursor: pointer;
          font-family: inherit; font-size: 14px; font-weight: 700;
          color: #fff; letter-spacing: 0.03em;
          display: flex; align-items: center; justify-content: center; gap: 8px;
          transition: transform 0.15s, box-shadow 0.15s, filter 0.15s;
          box-shadow: 0 4px 20px rgba(6,182,212,.25);
        }
        .submit-btn:hover:not(:disabled) {
          transform: translateY(-1px) scale(1.01);
          box-shadow: 0 6px 30px rgba(6,182,212,.4);
          filter: brightness(1.05);
        }
        .submit-btn:active:not(:disabled) {
          transform: translateY(1px) scale(0.99);
          box-shadow: 0 2px 10px rgba(6,182,212,.2);
        }
        .submit-btn:disabled { opacity: .6; cursor: not-allowed; }

        .spinner {
          width: 16px; height: 16px;
          border: 2px solid rgba(255,255,255,.3);
          border-top-color: #fff;
          border-radius: 50%;
          animation: spin 0.6s linear infinite;
        }
        @keyframes spin { to { transform: rotate(360deg); } }

        /* ═══ Responsive ═══ */
        @media (max-width: 860px) {
          .login-layout { flex-direction: column; gap: 40px; padding: 24px; }
          .brand-panel { align-items: center; text-align: center; }
          .brand-features { align-items: center; }
          .brand-name { font-size: 48px; }
          .form-card { width: 100%; max-width: 400px; }
          .brand-footer { text-align: center; }
        }

        @media (prefers-reduced-motion: reduce) {
          .nebula-orb { animation: none !important; }
        }
      `}</style>
    </div>
  );
}

function FeatureItem({ icon, text }: { icon: string; text: string }) {
  return (
    <div className="feature-item">
      <div className="feature-icon-box">
        {icon === 'layers' && (
          <svg viewBox="0 0 24 24"><path d="M12 2 2 7l10 5 10-5-10-5Z"/><path d="m2 17 10 5 10-5"/><path d="m2 12 10 5 10-5"/></svg>
        )}
        {icon === 'activity' && (
          <svg viewBox="0 0 24 24"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>
        )}
        {icon === 'trending' && (
          <svg viewBox="0 0 24 24"><polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/></svg>
        )}
        {icon === 'file' && (
          <svg viewBox="0 0 24 24"><path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z"/><polyline points="14 2 14 8 20 8"/><line x1="16" y1="13" x2="8" y2="13"/><line x1="16" y1="17" x2="8" y2="17"/></svg>
        )}
      </div>
      <span className="feature-text">{text}</span>
    </div>
  );
}
