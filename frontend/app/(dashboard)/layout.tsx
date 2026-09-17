'use client';

import { useState, useEffect, useMemo } from 'react';
import { usePathname } from 'next/navigation';
import Sidebar from '@/components/layout/Sidebar';
import Topbar from '@/components/layout/Topbar';
import ConfigPanel from '@/components/layout/ConfigPanel';
import { useAlertasCalibracion } from '@/modules/equipos/hooks';
import { AuthGuard } from '@/modules/auth/components/AuthGuard';
import { setTemaDemo, useTemaDemo } from '@/lib/tema-demo';

export type MenuType  = 'static' | 'slim' | 'horizontal';
export type MenuColor = 'light'  | 'dark';

const routeTitles: Record<string, string> = {
  '/inicio': 'Inicio',
  '/personal': 'Personal',
  '/personal/disponibilidad': 'Disponibilidad por periodo',
  '/personal/habilitaciones': 'Habilitaciones',
  '/personal/emos': 'EMO',
  '/personal/alertas': 'Alertas de Personal',
  '/equipos': 'Equipos',
  '/equipos/alertas': 'Alertas de Equipos',
  '/cronograma': 'Cronograma',
  '/cronograma/sedes': 'Sedes y headcount',
  '/emergencias/ausencias': 'Emergencias y Ausencias',
  '/emergencias/ausencias/registro': 'Registro de interrupción',
  '/ausencias/solicitudes': 'Solicitudes',
  '/metas-monitoreo': 'Metas y Monitoreo',
  '/campo': 'Fichas de campo',
  '/campo/seguimiento': 'Seguimiento de campo',
  '/campo/carga-data': 'Carga de datos de equipo',
  '/informes': 'Informes técnicos',
  '/reportes-campo': 'Reportes de Campo',
  '/comercial': 'Alcance de servicio',
  '/comercial/pipeline': 'Pipeline comercial',
  '/comercial/pipeline/[id]/convertir': 'Conversión de Cotización',
};

function getPageTitle(pathname: string): string {
  // Exact match
  if (routeTitles[pathname]) return routeTitles[pathname];

  // Dynamic routes: /cronograma/[id]
  if (/^\/cronograma\/[^/]+$/.test(pathname)) return 'Detalle de Cronograma';
  if (/^\/cronograma\/[^/]+\/dias-campo$/.test(pathname)) return 'Días de Campo';
  if (/^\/cronograma\/[^/]+\/activar$/.test(pathname)) return 'Activar Cronograma';
  if (/^\/cronograma\/sedes\/[^/]+$/.test(pathname)) return 'Detalle de Sede';
  if (/^\/personal\/[^/]+$/.test(pathname)) return 'Detalle de Personal';

  // Fallback: remove leading slash and capitalize
  return pathname.replace(/^\//, '').replace(/-/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase()) || 'SIGMA';
}

export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [menuType,   setMenuType]   = useState<MenuType>('static');
  const [menuColor,  setMenuColor]  = useState<MenuColor>('light');
  const [configOpen, setConfigOpen] = useState(false);

  // Modo día/noche solo en entornos demo: la preferencia vive por demo y
  // fuera de uno (San Martín real) no interviene — sigue mandando menuColor.
  const temaDemo = useTemaDemo();
  const colorEfectivo: MenuColor = temaDemo ?? menuColor;
  const cambiarColor = (c: MenuColor) => (temaDemo ? setTemaDemo(c) : setMenuColor(c));
  const alternarTema = temaDemo ? () => setTemaDemo(temaDemo === 'dark' ? 'light' : 'dark') : undefined;

  const isDark       = colorEfectivo === 'dark';
  const isHorizontal = menuType  === 'horizontal';

  const pageTitle = useMemo(() => getPageTitle(pathname), [pathname]);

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

  useEffect(() => {
    document.title = `${pageTitle} | SIGMA`;
  }, [pageTitle]);

  return (
    <AuthGuard>
    <div className={`flex min-h-screen ${isDark ? 'sigma-dark' : ''}`}>
      {isHorizontal ? (
        <div className="flex flex-col w-full">
          <Sidebar menuType={menuType} isDark={isDark} />
          <div className="flex flex-col flex-1">
            <Topbar isDark={isDark} pageTitle={pageTitle} alertasCount={alertasCount} onToggleTheme={alternarTema} />
            <main className="flex-1 bg-[var(--pg-bg)] p-6">
              {children}
            </main>
          </div>
        </div>
      ) : (
        <>
          <Sidebar menuType={menuType} isDark={isDark} />
          <div className="flex flex-col flex-1 min-w-0">
            <Topbar isDark={isDark} pageTitle={pageTitle} alertasCount={alertasCount} onToggleTheme={alternarTema} />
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
        menuColor={colorEfectivo}
        onMenuTypeChange={setMenuType}
        onMenuColorChange={cambiarColor}
      />
    </div>
    </AuthGuard>
  );
}