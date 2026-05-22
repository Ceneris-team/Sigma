'use client';

import { useState, useEffect } from 'react';
import Sidebar from '@/components/layout/Sidebar';
import Topbar from '@/components/layout/Topbar';
import ConfigPanel from '@/components/layout/ConfigPanel';
import { useAlertasCalibracion } from '@/modules/equipos/hooks';
import { AuthGuard } from '@/modules/auth/components/AuthGuard';

export type MenuType  = 'static' | 'slim' | 'horizontal';
export type MenuColor = 'light'  | 'dark';

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const [menuType,   setMenuType]   = useState<MenuType>('static');
  const [menuColor,  setMenuColor]  = useState<MenuColor>('light');
  const [configOpen, setConfigOpen] = useState(false);

  const isDark       = menuColor === 'dark';
  const isHorizontal = menuType  === 'horizontal';

  // ── Conteo global de alertas para el badge de la campana ─────────────────
  const { noLeidas } = useAlertasCalibracion();
  const alertasCount = noLeidas.length;

  useEffect(() => {
    if (isDark) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [isDark]);

  return (
    <AuthGuard>
    <div className={`flex min-h-screen ${isDark ? 'sigma-dark' : ''}`}>
      {isHorizontal ? (
        <div className="flex flex-col w-full">
          <Sidebar menuType={menuType} isDark={isDark} />
          <div className="flex flex-col flex-1">
            <Topbar isDark={isDark} pageTitle="Inicio" alertasCount={alertasCount} />
            <main className="flex-1 bg-[var(--pg-bg)] p-6">
              {children}
            </main>
          </div>
        </div>
      ) : (
        <>
          <Sidebar menuType={menuType} isDark={isDark} />
          <div className="flex flex-col flex-1 min-w-0">
            <Topbar isDark={isDark} pageTitle="Inicio" alertasCount={alertasCount} />
            <main className="flex-1 bg-[var(--pg-bg)] p-6">
              {children}
            </main>
          </div>
        </>
      )}

      <button
        onClick={() => setConfigOpen(!configOpen)}
        className={`
          fixed top-1/2 -translate-y-1/2 z-30
          w-4 h-11 flex items-center justify-center
          border border-r-0 rounded-l-md
          transition-all duration-200 cursor-pointer
          ${isDark
            ? 'bg-[#0e1c2f] border-white/[0.07] text-[#3d5a72]'
            : 'bg-white border-black/[0.08] text-[#8faab8]'}
          ${configOpen ? 'right-[220px]' : 'right-0'}
        `}
        aria-label="Personalización"
      >
        <svg
          width="8" height="12" viewBox="0 0 8 12" fill="none"
          className={`transition-transform duration-200 ${configOpen ? 'rotate-180' : ''}`}
        >
          <path d="M6 1L1 6L6 11" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
        </svg>
      </button>

      <ConfigPanel
        open={configOpen}
        isDark={isDark}
        menuType={menuType}
        menuColor={menuColor}
        onMenuTypeChange={setMenuType}
        onMenuColorChange={setMenuColor}
      />
    </div>
    </AuthGuard>
  );
}