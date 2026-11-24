'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import {
  EVENTO_FICHAS_SINCRONIZADAS,
  contarFichasPendientes,
  suscribirFichasPendientes,
} from '@/app/(espacios)/espacios/[codigo]/(app)/campo/campo-offline';
import { apiFetch } from '@/lib/api';
import { rutaRelativa } from '@/lib/modulos-rutas';
import { enEspacio } from '@/modules/espacios/useRutaEspacio';
import { useEspacioActivo } from '@/modules/espacios/useEspacioActivo';
import { rutaVisibleParaTenant } from '@/lib/menu-tenant';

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
    // Módulo unificado: agrupa las vistas "Borradores" y "Observadas".
    href: '/campo/seguimiento',
    label: 'Seguimiento',
    match: (p) =>
      p.startsWith('/campo/seguimiento') ||
      p.startsWith('/campo/borradores') ||
      p.startsWith('/campo/observadas'),
  },
  {
    href: '/campo/sincronizacion',
    label: 'Sincronización Offline',
    match: (p) => p.startsWith('/campo/sincronizacion'),
  },
  {
    href: '/informes',
    label: 'Informes',
    match: (p) => p.startsWith('/informes'),
  },
];

export function CampoInformesTabs({
  proyectoId,
  pendientesSyncCount: pendientesSyncCountProp,
}: {
  /** Proyecto seleccionado en la vista actual; se propaga como query param al cambiar de tab. */
  proyectoId?: string;
  /** Si la vista actual ya tiene el conteo local cargado, se reutiliza sin recalcularlo. */
  pendientesSyncCount?: number;
}) {
  // Las pestañas comparan rutas relativas al espacio ('/campo/…'), no la URL completa.
  const pathname = rutaRelativa(usePathname()) ?? '';
  const espacio = useEspacioActivo();
  const tabs = TABS.filter(tab => rutaVisibleParaTenant(espacio, tab.href));
  const [proyectoIdUrl, setProyectoIdUrl] = useState('');
  const [pendientesSyncLocal, setPendientesSyncLocal] = useState<number | null>(null);
  const [observadasCount, setObservadasCount] = useState(0);

  // Conteo de fichas observadas del monitorista, para el badge de la pestaña.
  useEffect(() => {
    let activo = true;
    apiFetch<{ id: string }[]>('/monitoreo/fichas/observadas')
      .then((data) => { if (activo) setObservadasCount(Array.isArray(data) ? data.length : 0); })
      .catch(() => { if (activo) setObservadasCount(0); });
    return () => { activo = false; };
  }, [pathname]);

  useEffect(() => {
    if (proyectoId) return;
    const pid = new URLSearchParams(window.location.search).get('proyecto_id') ?? '';
    queueMicrotask(() => setProyectoIdUrl(pid));
  }, [proyectoId]);

  // El badge cuenta fichas guardadas en este dispositivo (IndexedDB), no en
  // la API: es justo lo que el usuario tiene por sincronizar.
  useEffect(() => {
    if (pendientesSyncCountProp !== undefined) return;
    let vivo = true;
    const recontar = () => {
      void contarFichasPendientes()
        .then((c) => {
          if (vivo) setPendientesSyncLocal(c.total);
        })
        .catch(() => {});
    };
    const timer = window.setTimeout(recontar, 0);
    window.addEventListener(EVENTO_FICHAS_SINCRONIZADAS, recontar);
    const desuscribir = suscribirFichasPendientes(recontar);
    return () => {
      vivo = false;
      window.clearTimeout(timer);
      window.removeEventListener(EVENTO_FICHAS_SINCRONIZADAS, recontar);
      desuscribir();
    };
  }, [pendientesSyncCountProp]);

  const pidEfectivo = proyectoId || proyectoIdUrl;
  const qs = pidEfectivo ? `?proyecto_id=${encodeURIComponent(pidEfectivo)}` : '';
  const pendientesCount = pendientesSyncCountProp ?? pendientesSyncLocal;

  const indiceActivo = Math.max(0, tabs.findIndex((tab) => tab.match(pathname)));

  return (
    <nav className="max-w-4xl mx-auto mb-5 animate-fade-in">
      <div className={`relative grid gap-1 rounded-full bg-white dark:bg-white/[0.04] border-b border-gray-200/70 dark:border-white/10 p-1.5 px-2 backdrop-blur-sm`} style={{ gridTemplateColumns: `repeat(${Math.max(1, tabs.length)}, minmax(0, 1fr))` }}>
        {/* Indicador deslizable */}
        <div
          className="absolute inset-y-1.5 left-2 rounded-full bg-gradient-to-br from-[#1E3A5F] to-[#2563EB] shadow-[0_4px_12px_rgba(37,99,235,0.35)] transition-transform duration-300 ease-[cubic-bezier(0.4,0,0.2,1)]"
          style={{
            width: `calc((100% - 1rem) / ${Math.max(1, tabs.length)})`,
            transform: `translateX(calc(${indiceActivo} * (100% + 0.15rem)))`,
          }}
        />
        {tabs.map((tab, idx) => {
          const activo = idx === indiceActivo;
          return (
            <Link
              key={tab.href}
              href={enEspacio(`${tab.href}${qs}`)}
              className={`relative z-10 flex items-center justify-center gap-1.5 text-xs sm:text-[13px] font-semibold px-2 py-2 rounded-full text-center transition-colors duration-200 whitespace-nowrap ${
                activo
                  ? 'text-white'
                  : 'text-gray-500 dark:text-gray-400 hover:text-[#2563EB] hover:bg-gray-100/80 dark:hover:text-[#5a9fd4]'
              }`}
            >
              {tab.label}
              {tab.href === '/campo/seguimiento' && observadasCount > 0 && (
                <span
                  className={`inline-flex items-center justify-center min-w-[1.1rem] h-[1.1rem] px-1 rounded-full text-[10px] font-bold leading-none ${
                    activo
                      ? 'bg-white text-amber-600'
                      : 'bg-gradient-to-br from-amber-500 to-orange-500 text-white animate-pulse'
                  }`}
                >
                  {observadasCount}
                </span>
              )}
              {tab.href === '/campo/sincronizacion' && pendientesCount !== null && pendientesCount > 0 && (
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
