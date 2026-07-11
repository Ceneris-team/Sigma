'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { apiFetch } from '@/lib/api';

interface ListadoFirmasResponse {
  pendientes: unknown[];
  capturadas: unknown[];
}

interface TabDef {
  href: string;
  label: string;
  match: (pathname: string) => boolean;
}

const TABS: TabDef[] = [
  {
    href: '/campo',
    label: 'Fichas',
    match: (p) => p === '/campo',
  },
  {
    href: '/campo/borradores',
    label: 'Borradores',
    match: (p) => p.startsWith('/campo/borradores'),
  },
  {
    href: '/campo/firmas-pendientes',
    label: 'Firmas',
    match: (p) => p.startsWith('/campo/firmas-pendientes'),
  },
  {
    href: '/informes',
    label: 'Informes',
    match: (p) => p.startsWith('/informes'),
  },
];

export function CampoInformesTabs({
  proyectoId,
  pendientesCount: pendientesCountProp,
}: {
  /** Proyecto seleccionado en la vista actual; se propaga como query param al cambiar de tab. */
  proyectoId?: string;
  /** Si la vista actual ya tiene el conteo cargado (p. ej. Firmas pendientes), se reutiliza sin volver a pedirlo. */
  pendientesCount?: number;
}) {
  const pathname = usePathname();
  const [proyectoIdUrl, setProyectoIdUrl] = useState('');
  const [pendientesCountFetched, setPendientesCountFetched] = useState<number | null>(null);

  useEffect(() => {
    if (proyectoId) return;
    const pid = new URLSearchParams(window.location.search).get('proyecto_id') ?? '';
    queueMicrotask(() => setProyectoIdUrl(pid));
  }, [proyectoId]);

  useEffect(() => {
    if (pendientesCountProp !== undefined) return;
    let cancelled = false;
    apiFetch<ListadoFirmasResponse>('/monitoreo/fichas/firmas-pendientes')
      .then((res) => {
        if (!cancelled) setPendientesCountFetched(res.pendientes.length);
      })
      .catch(() => {
        if (!cancelled) setPendientesCountFetched(null);
      });
    return () => {
      cancelled = true;
    };
  }, [pendientesCountProp]);

  const pidEfectivo = proyectoId || proyectoIdUrl;
  const qs = pidEfectivo ? `?proyecto_id=${encodeURIComponent(pidEfectivo)}` : '';
  const pendientesCount = pendientesCountProp ?? pendientesCountFetched;

  const indiceActivo = Math.max(0, TABS.findIndex((tab) => tab.match(pathname)));

  return (
    <nav className="max-w-4xl mx-auto mb-5 animate-fade-in">
      <div className={`relative grid gap-1 rounded-full bg-white dark:bg-white/[0.04] border-b border-gray-200/70 dark:border-white/10 p-1.5 px-2 backdrop-blur-sm`} style={{ gridTemplateColumns: `repeat(${TABS.length}, minmax(0, 1fr))` }}>
        {/* Indicador deslizable */}
        <div
          className="absolute inset-y-1.5 left-2 rounded-full bg-gradient-to-br from-[#1E3A5F] to-[#2563EB] shadow-[0_4px_12px_rgba(37,99,235,0.35)] transition-transform duration-300 ease-[cubic-bezier(0.4,0,0.2,1)]"
          style={{
            width: `calc((100% - 1rem) / ${TABS.length})`,
            transform: `translateX(calc(${indiceActivo} * (100% + 0.15rem)))`,
          }}
        />
        {TABS.map((tab, idx) => {
          const activo = idx === indiceActivo;
          return (
            <Link
              key={tab.href}
              href={`${tab.href}${qs}`}
              className={`relative z-10 flex items-center justify-center gap-1.5 text-xs sm:text-[13px] font-semibold px-2 py-2 rounded-full text-center transition-colors duration-200 whitespace-nowrap ${
                activo
                  ? 'text-white'
                  : 'text-gray-500 dark:text-gray-400 hover:text-[#2563EB] hover:bg-gray-100/80 dark:hover:text-[#5a9fd4]'
              }`}
            >
              {tab.label}
              {tab.href === '/campo/firmas-pendientes' && pendientesCount !== null && pendientesCount > 0 && (
                <span
                  className={`inline-flex items-center justify-center min-w-[1.1rem] h-[1.1rem] px-1 rounded-full text-[10px] font-bold leading-none ${
                    activo
                      ? 'bg-white text-[#185FA5]'
                      : 'bg-gradient-to-br from-orange-500 to-red-500 text-white animate-pulse'
                  }`}
                >
                  {pendientesCount}
                </span>
              )}
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
