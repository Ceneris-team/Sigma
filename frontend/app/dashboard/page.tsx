'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { authService } from '@/modules/auth/services/auth.service';
import type { UsuarioAuth, PermisosMap } from '@/types/auth.types';

export default function DashboardPage() {
  const router  = useRouter();
  const [usuario]  = useState<UsuarioAuth | null>(() => authService.getUsuario());
  const [permisos] = useState<PermisosMap>(() => authService.getPermisos());

  useEffect(() => {
    if (!authService.isAuthenticated()) {
      router.replace('/login');
      return;
    }
  }, [router]);

  const handleLogout = async () => {
    await authService.logout();
    router.replace('/login');
  };

  if (!usuario) return null;

  const modulos = [
    { key: 'proyectos',  label: 'Proyectos',    icon: '▦', color: '#3B82F6', permisoMod: 'proyectos',  permisoAcc: 'ver' },
    { key: 'personal',   label: 'Personal',     icon: '◉', color: '#10B981', permisoMod: 'personal',   permisoAcc: 'ver' },
    { key: 'equipos',    label: 'Equipos',      icon: '⬡', color: '#8B5CF6', permisoMod: 'equipos',    permisoAcc: 'ver' },
    { key: 'campo',      label: 'Campo',        icon: '◎', color: '#F59E0B', permisoMod: 'campo',      permisoAcc: 'fichas_ver' },
    { key: 'informes',   label: 'Informes',     icon: '▤', color: '#EF4444', permisoMod: 'informes',   permisoAcc: 'ver' },
    { key: 'usuarios',   label: 'Usuarios',     icon: '◈', color: '#F97316', permisoMod: 'usuarios',   permisoAcc: 'ver' },
  ];

  const modulosVisibles = modulos.filter(
    (m) => permisos[m.permisoMod]?.includes(m.permisoAcc),
  );

  const handleModuleClick = (key: string) => {
    if (key === 'personal') {
      router.push('/personal');
    }
  };

  return (
    <div className="dash-root">
      {/* Header */}
      <header className="dash-header">
        <div className="header-logo">
          <svg width="28" height="28" viewBox="0 0 48 48" fill="none">
            <rect x="4"  y="4"  width="18" height="18" rx="3" fill="#F97316"/>
            <rect x="26" y="4"  width="18" height="18" rx="3" fill="#F97316" opacity="0.5"/>
            <rect x="4"  y="26" width="18" height="18" rx="3" fill="#F97316" opacity="0.5"/>
            <rect x="26" y="26" width="18" height="18" rx="3" fill="#F97316" opacity="0.25"/>
          </svg>
          <span className="header-brand">SIGMA</span>
        </div>

        <div className="header-right">
          <div className="user-badge">
            <div className="user-avatar">
              {usuario.nombres.charAt(0)}{usuario.apellidos.charAt(0)}
            </div>
            <div className="user-info">
              <span className="user-name">{usuario.nombres} {usuario.apellidos}</span>
              <span className="user-rol">{usuario.rol.etiqueta}</span>
            </div>
          </div>
          <button className="logout-btn" onClick={handleLogout}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
              <path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/>
              <polyline points="16 17 21 12 16 7"/>
              <line x1="21" y1="12" x2="9" y2="12"/>
            </svg>
            Salir
          </button>
        </div>
      </header>

      {/* Main */}
      <main className="dash-main">
        <div className="dash-welcome">
          <h1 className="welcome-title">
            Bienvenido, <span className="welcome-name">{usuario.nombres}</span>
          </h1>
          <p className="welcome-sub">
            Panel de control · {usuario.rol.etiqueta}
          </p>
        </div>

        <div className="modules-grid">
          {modulosVisibles.map((m) => (
            <button
              key={m.key}
              className="module-card"
              style={{ '--accent': m.color } as React.CSSProperties}
              onClick={() => handleModuleClick(m.key)}
            >
              <span className="module-icon">{m.icon}</span>
              <span className="module-label">{m.label}</span>
              <span className="module-arrow">→</span>
            </button>
          ))}
          {modulosVisibles.length === 0 && (
            <p className="no-modules">No tienes módulos asignados. Contacta al administrador.</p>
          )}
        </div>
      </main>

      <style>{`
        *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

        .dash-root {
          min-height: 100vh;
          background: #0A0D14;
          font-family: 'DM Sans', 'Helvetica Neue', sans-serif;
          color: #F9FAFB;
        }

        .dash-header {
          display: flex; align-items: center; justify-content: space-between;
          padding: 0 32px; height: 64px;
          background: rgba(15,19,25,.9);
          border-bottom: 1px solid rgba(255,255,255,.06);
          position: sticky; top: 0; z-index: 10;
          backdrop-filter: blur(12px);
        }

        .header-logo { display: flex; align-items: center; gap: 10px; }
        .header-brand {
          font-size: 18px; font-weight: 800; letter-spacing: -1px;
          font-family: 'DM Mono', monospace; color: #fff;
        }

        .header-right { display: flex; align-items: center; gap: 16px; }

        .user-badge { display: flex; align-items: center; gap: 10px; }
        .user-avatar {
          width: 36px; height: 36px; border-radius: 50%;
          background: linear-gradient(135deg, #F97316, #EA580C);
          display: flex; align-items: center; justify-content: center;
          font-size: 13px; font-weight: 700; color: #fff; flex-shrink: 0;
        }
        .user-info { display: flex; flex-direction: column; }
        .user-name { font-size: 13px; font-weight: 600; color: #F9FAFB; }
        .user-rol  { font-size: 11px; color: #6B7280; }

        .logout-btn {
          display: flex; align-items: center; gap: 6px;
          background: rgba(255,255,255,.05); border: 1px solid rgba(255,255,255,.08);
          border-radius: 8px; padding: 7px 14px;
          color: #9CA3AF; font-size: 13px; cursor: pointer;
          transition: all .2s; font-family: inherit;
        }
        .logout-btn:hover { background: rgba(239,68,68,.1); border-color: rgba(239,68,68,.3); color: #FCA5A5; }

        .dash-main { padding: 48px 32px; max-width: 1100px; margin: 0 auto; }

        .dash-welcome { margin-bottom: 40px; }
        .welcome-title { font-size: 32px; font-weight: 700; letter-spacing: -1px; }
        .welcome-name  { color: #F97316; }
        .welcome-sub   { font-size: 14px; color: #6B7280; margin-top: 6px; }

        .modules-grid {
          display: grid;
          grid-template-columns: repeat(auto-fill, minmax(200px, 1fr));
          gap: 16px;
        }

        .module-card {
          background: rgba(255,255,255,.03);
          border: 1px solid rgba(255,255,255,.07);
          border-radius: 14px; padding: 24px 20px;
          display: flex; flex-direction: column; align-items: flex-start; gap: 12px;
          cursor: pointer; text-align: left;
          transition: all .2s; position: relative; overflow: hidden;
          font-family: inherit;
        }
        .module-card::before {
          content: '';
          position: absolute; top: 0; left: 0; right: 0; height: 2px;
          background: var(--accent); opacity: 0;
          transition: opacity .2s;
        }
        .module-card:hover {
          background: rgba(255,255,255,.06);
          border-color: rgba(255,255,255,.12);
          transform: translateY(-2px);
        }
        .module-card:hover::before { opacity: 1; }

        .module-icon { font-size: 24px; color: var(--accent); }
        .module-label { font-size: 15px; font-weight: 600; color: #F9FAFB; flex: 1; }
        .module-arrow { font-size: 18px; color: #374151; align-self: flex-end; }
        .module-card:hover .module-arrow { color: var(--accent); }

        .no-modules { color: #4B5563; font-size: 14px; grid-column: 1/-1; }

        @media (max-width: 600px) {
          .dash-header { padding: 0 16px; }
          .user-info   { display: none; }
          .dash-main   { padding: 32px 16px; }
        }
      `}</style>
    </div>
  );
}
