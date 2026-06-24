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
    label: 'Registro de Fichas',
    match: (p) => p === '/campo',
  },
  {
    href: '/campo/firmas-pendientes',
    label: 'Firmas pendientes',
    match: (p) => p.startsWith('/campo/firmas-pendientes'),
  },
  {
    href: '/informes',
    label: 'Informes Técnicos',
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

  return (
    <nav className="max-w-4xl mx-auto mb-5 flex flex-wrap gap-1.5 border-b border-gray-200 dark:border-white/10 pb-2 animate-fade-in">
      {TABS.map((tab) => {
        const activo = tab.match(pathname);
        return (
          <Link
            key={tab.href}
            href={`${tab.href}${qs}`}
            className={`text-xs sm:text-[13px] font-semibold px-3.5 py-2 rounded-full border transition-colors whitespace-nowrap ${
              activo
                ? 'bg-[#185FA5] text-white border-[#185FA5] shadow-sm'
                : 'border-gray-200 dark:border-white/10 text-gray-600 dark:text-gray-300 hover:bg-gray-50 dark:hover:bg-white/5'
            }`}
          >
            {tab.label}
            {tab.href === '/campo/firmas-pendientes' && pendientesCount !== null && (
              <span
                className={`ml-1.5 ${activo ? 'text-white/90' : 'text-gray-400 dark:text-gray-500'}`}
              >
                ({pendientesCount})
              </span>
            )}
          </Link>
        );
      })}
    </nav>
  );
}
