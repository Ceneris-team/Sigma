'use client';

import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import type { Espacio } from '@/modules/espacios/types';

function tabs(espacioId: string) {
  return [
    { href: `/espacios/${espacioId}/detalles`, label: 'Detalles', icon: 'analytics' },
    { href: `/espacios/${espacioId}/subproyectos`, label: 'Subproyectos', icon: 'account_tree' },
    { href: `/espacios/${espacioId}/usuarios`, label: 'Usuarios permitidos', icon: 'group' },
    { href: `/espacios/${espacioId}/notificaciones`, label: 'Notificaciones', icon: 'notifications_active' },
    { href: `/espacios/${espacioId}/configuracion`, label: 'Configuración', icon: 'settings' },
  ];
}

interface EspacioSidebarProps {
  espacio: Espacio;
}

/** Dashboard del espacio: un demo abre el de su plantilla (CV → /inicioCV). */
function rutaSitioOperativo(espacio: Espacio): string {
  const plantilla = espacio.plantillaCodigo ?? espacio.programaCodigo ?? null;
  if (plantilla === 'CV' || espacio.id === 'cerro-verde') return '/inicioCV';
  return '/inicio';
}

export function EspacioSidebar({ espacio }: EspacioSidebarProps) {
  const pathname = usePathname();
  const router = useRouter();

  const notificacionesNoLeidas = espacio.notificaciones.filter((n) => !n.leida).length;

  return (
    <aside className="fixed left-0 top-16 bottom-0 w-[280px] bg-[var(--lg-surface)] border-r border-[var(--lg-outline-variant)] shadow-2xl flex flex-col py-6 z-40 overflow-y-auto">
        <div className="px-6 mb-8">
          <div className="flex items-center gap-3 mb-6">
            <div
              className="w-10 h-10 rounded-lg flex items-center justify-center shrink-0"
              style={{
                border: `1px solid rgba(${espacio.colorRgb}, 0.5)`,
                color: `rgb(${espacio.colorRgb})`,
                boxShadow: `0 0 10px rgba(${espacio.colorRgb}, 0.3)`,
              }}
            >
              <span className="material-symbols-outlined">{espacio.icono}</span>
            </div>
            <div className="min-w-0">
              <h2
                className="text-lg font-semibold text-[var(--lg-on-surface)] leading-snug break-words"
                title={espacio.nombre}
              >
                {espacio.nombre}
              </h2>
              <p className="text-xs font-semibold tracking-wider text-[var(--lg-on-surface-variant)] truncate">
                {espacio.codigo}
              </p>
              {espacio.esDemo && (
                <span className="mt-1 inline-flex items-center gap-1 rounded-full border border-yellow-400/50 bg-yellow-400/15 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-yellow-400">
                  <span className="material-symbols-outlined text-[12px]">science</span>
                  Demo de {espacio.plantillaCodigo ?? '—'}
                </span>
              )}
            </div>
          </div>
        </div>

        <nav className="flex-1 px-4 space-y-1">
          {tabs(espacio.id).map((tab) => {
            const active = pathname?.startsWith(tab.href);
            return (
              <Link
                key={tab.href}
                href={tab.href}
                className={`flex items-center gap-3 px-4 py-3 rounded-lg transition-all duration-200 ${
                  active
                    ? 'text-[var(--lg-primary)] font-bold border-l-4 border-[var(--lg-primary)] bg-[var(--lg-primary)]/[0.08]'
                    : 'text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-on-surface)] hover:bg-[var(--lg-surface-container-highest)]'
                }`}
              >
                <span className="material-symbols-outlined">{tab.icon}</span>
                <span className="flex-1 text-sm">{tab.label}</span>
                {tab.label === 'Notificaciones' && notificacionesNoLeidas > 0 && (
                  <span className="bg-[var(--lg-primary)]/20 text-[var(--lg-primary)] text-[10px] px-2 py-0.5 rounded-full font-bold">
                    {notificacionesNoLeidas}
                  </span>
                )}
              </Link>
            );
          })}
        </nav>

        <div className="mt-6 px-4 pt-5 pb-2 border-t border-[var(--lg-outline-variant)]">
          <button
            className="w-full flex items-center gap-3 px-4 py-2.5 rounded-lg text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-on-surface)] hover:bg-[var(--lg-surface-container-highest)] transition-all text-sm"
            onClick={() => router.push(rutaSitioOperativo(espacio))}
          >
            <span className="material-symbols-outlined text-base">arrow_forward</span>
            Ir al sitio operativo
          </button>
        </div>
      </aside>
  );
}
