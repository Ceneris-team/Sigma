'use client';

import Link from 'next/link';
import type { ReactNode } from 'react';

/**
 * Marco de las pantallas de acceso secundarias (HU-19): recuperar y
 * restablecer la contraseña. Mismo fondo y tarjeta que /login, sin el panel
 * de marca, para que se lean como parte del mismo flujo.
 */
export function TarjetaAcceso({
  titulo,
  subtitulo,
  children,
}: {
  titulo: string;
  subtitulo: string;
  children: ReactNode;
}) {
  return (
    <div className="acc-root">
      <div className="acc-card">
        <p className="acc-marca">SIGMA</p>
        <h1 className="acc-titulo">{titulo}</h1>
        <p className="acc-subtitulo">{subtitulo}</p>
        {children}
        <Link href="/login" className="acc-volver">
          ← Volver a iniciar sesión
        </Link>
      </div>

      <style>{`
        .acc-root {
          min-height: 100vh;
          display: flex; align-items: center; justify-content: center;
          padding: 24px 16px;
          font-family: 'Inter', -apple-system, BlinkMacSystemFont, sans-serif;
          background:
            radial-gradient(600px 400px at 25% 10%, rgba(14,165,233,.35), transparent 70%),
            radial-gradient(500px 400px at 85% 90%, rgba(6,182,212,.28), transparent 70%),
            #030712;
        }
        .acc-card {
          width: 100%; max-width: 420px;
          background: rgba(15, 23, 42, 0.55);
          backdrop-filter: blur(24px) saturate(150%);
          -webkit-backdrop-filter: blur(24px) saturate(150%);
          border: 1px solid rgba(255,255,255,0.1);
          border-radius: 24px;
          padding: 32px 28px;
          box-shadow: 0 20px 50px rgba(0,0,0,0.5);
          display: flex; flex-direction: column; gap: 16px;
        }
        .acc-marca {
          margin: 0; font-size: 12px; font-weight: 600;
          letter-spacing: .3em; color: #22d3ee;
        }
        .acc-titulo { margin: 0; font-size: 22px; font-weight: 700; color: #fff; }
        .acc-subtitulo { margin: -8px 0 4px; font-size: 13px; line-height: 1.5; color: #94a3b8; }
        .acc-form { display: flex; flex-direction: column; gap: 14px; }
        .acc-label {
          display: flex; flex-direction: column; gap: 6px;
          font-size: 10px; font-weight: 700; color: #64748b;
          letter-spacing: .12em; font-family: monospace;
        }
        .acc-input {
          width: 100%;
          background: rgba(2,6,23,.6);
          border: 1px solid rgba(255,255,255,.1);
          border-radius: 12px;
          padding: 12px 14px;
          font-size: 14px; color: #e2e8f0; font-family: monospace;
          outline: none; letter-spacing: normal;
        }
        .acc-input:focus { border-color: rgba(6,182,212,.5); box-shadow: 0 0 0 3px rgba(6,182,212,.1); }
        .acc-ayuda { margin: 0; font-size: 12px; color: #94a3b8; line-height: 1.5; }
        .acc-error, .acc-ok {
          border-radius: 12px; padding: 10px 12px; font-size: 13px; line-height: 1.5;
        }
        .acc-error { background: rgba(239,68,68,.08); border: 1px solid rgba(239,68,68,.3); color: #fca5a5; }
        .acc-ok { background: rgba(16,185,129,.08); border: 1px solid rgba(16,185,129,.3); color: #6ee7b7; }
        .acc-boton {
          width: 100%;
          background: linear-gradient(135deg, #2563eb, #00a6ff, #06b6d4);
          border: 1px solid rgba(6,182,212,.2);
          border-radius: 12px; padding: 13px;
          font: inherit; font-size: 14px; font-weight: 700; color: #fff;
          cursor: pointer;
        }
        .acc-boton:disabled { opacity: .6; cursor: not-allowed; }
        .acc-volver { font-size: 13px; color: #94a3b8; text-decoration: none; text-align: center; }
        .acc-volver:hover { color: #e2e8f0; }
      `}</style>
    </div>
  );
}
