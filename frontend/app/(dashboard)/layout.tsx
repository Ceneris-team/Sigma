'use client';

import { useState, useEffect } from 'react';
import Sidebar from '@/components/layout/Sidebar';
import Topbar from '@/components/layout/Topbar';
import ConfigPanel from '@/components/layout/ConfigPanel';

export type MenuType = 'static' | 'slim' | 'horizontal';
export type MenuColor = 'light' | 'dark';

export default function DashboardLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const [menuType, setMenuType] = useState<MenuType>('static');
  const [menuColor, setMenuColor] = useState<MenuColor>('light');
  const [configOpen, setConfigOpen] = useState(false);

  const isDark = menuColor === 'dark';
  const isHorizontal = menuType === 'horizontal';

  useEffect(() => {
    if (isDark) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [isDark]);

  return (
    <div className={`flex min-h-screen ${isDark ? 'sigma-dark' : ''}`}>
      {isHorizontal ? (
        // Layout horizontal: sidebar arriba, contenido abajo
        <div className="flex flex-col w-full">
          <Sidebar
            menuType={menuType}
            isDark={isDark}
          />
          <div className="flex flex-col flex-1">
            <Topbar isDark={isDark} pageTitle="Inicio" />
            <main className="flex-1 bg-[var(--pg-bg)] p-6">
              {children}
            </main>
          </div>
        </div>
      ) : (
        // Layout vertical: sidebar izquierda, contenido derecha
        <>
          <Sidebar menuType={menuType} isDark={isDark} />
          <div className="flex flex-col flex-1 min-w-0">
            <Topbar isDark={isDark} pageTitle="Inicio" />
            <main className="flex-1 bg-[var(--pg-bg)] p-6">
              {children}
            </main>
          </div>
        </>
      )}

      {/* Flecha sutil para abrir panel de config */}
      <button
        onClick={() => setConfigOpen(!configOpen)}
        className={`
          fixed top-1/2 -translate-y-1/2 z-30
          w-4 h-11 flex items-center justify-center
          border border-r-0 rounded-l-md
          transition-all duration-200 cursor-pointer
          ${isDark
            ? 'bg-[#0e1c2f] border-white/10 text-[#4a6278]'
            : 'bg-white border-black/10 text-gray-400'
          }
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
  );
}
