'use client';

import { usePathname } from 'next/navigation';
import { CerroVerdeSidebar } from '@/components/cerro-verde/CerroVerdeSidebar';

const TITULOS: Record<string, string> = {
  '/inicioCV': 'Inicio',
  '/inicioCV/proyectos': 'Proyectos',
  '/inicioCV/nueva-ficha': 'Fichas de campo',
  '/inicioCV/cadena-multiple': 'Cadena múltiple',
};

function tituloPorRuta(pathname: string): string {
  if (TITULOS[pathname]) return TITULOS[pathname];
  const match = Object.keys(TITULOS).find((k) => k !== '/inicioCV' && pathname.startsWith(k));
  return match ? TITULOS[match] : 'Cerro Verde';
}

export default function InicioCerroVerdeLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const titulo = tituloPorRuta(pathname);

  return (
    <div className="min-h-screen w-full">
      <CerroVerdeSidebar />

      <div className="ml-[250px] flex min-h-screen flex-col">
        {/* Topbar */}
        <header className="sticky top-0 z-30 flex h-[74px] items-center justify-between border-b border-white/[0.06] bg-[var(--lg-surface)]/70 px-8 backdrop-blur-xl">
          <h1 className="text-lg font-semibold text-[var(--lg-on-surface)]">{titulo}</h1>
          <span
            className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[11px] font-semibold uppercase tracking-wider"
            style={{
              color: 'rgb(255, 225, 108)',
              background: 'rgba(255, 225, 108, 0.10)',
              border: '1px solid rgba(255, 225, 108, 0.25)',
            }}
          >
            <span className="h-1.5 w-1.5 rounded-full" style={{ background: 'rgb(255, 225, 108)' }} />
            Proyecto Cerro Verde
          </span>
        </header>

        <main className="flex-1 p-6 md:p-10">{children}</main>
      </div>
    </div>
  );
}
