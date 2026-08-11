'use client';

import { useEffect, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { IconClipboardList, IconSignature, IconClipboardCheck, IconCircleCheck, IconFileText, IconChecklist, IconProgressCheck } from '@tabler/icons-react';
import { apiFetch } from '@/lib/api';
import { useAuth } from '@/modules/auth/hooks/useAuth';

const CV_ACCENT = 'rgb(255, 225, 108)';

// "Informes" ya no es pestaña: pasó a ser un módulo propio del sidebar (/inicioCV/informes).
export type FichasCampoTab =
  | 'fichas'
  | 'borradores'
  | 'por-completar'
  | 'firmas'
  | 'revision'
  | 'aprobadas'
  | 'revisadas';

const TABS: { id: FichasCampoTab; label: string; icon: React.ReactNode }[] = [
  { id: 'fichas', label: 'Fichas', icon: <IconClipboardList size={16} /> },
  { id: 'borradores', label: 'Borradores', icon: <IconFileText size={16} /> },
  { id: 'por-completar', label: 'Por completar', icon: <IconProgressCheck size={16} /> },
  { id: 'firmas', label: 'Firmas', icon: <IconSignature size={16} /> },
  { id: 'revision', label: 'Revisión', icon: <IconClipboardCheck size={16} /> },
  { id: 'aprobadas', label: 'Aprobadas', icon: <IconCircleCheck size={16} /> },
  { id: 'revisadas', label: 'Revisadas', icon: <IconChecklist size={16} /> },
];

/**
 * Query param con el id de la ficha recién guardada. La pestaña Borradores lo
 * usa para resaltarla: al guardar un borrador el monitorista aterriza ahí y
 * tiene que reconocer de inmediato cuál es la que acaba de llenar.
 */
export const PARAM_BORRADOR_NUEVO = 'nuevo';

/** URL de la pestaña Borradores, resaltando opcionalmente una ficha. */
export function urlBorradoresCv(proyectoId: string, fichaId?: string): string {
  const params = new URLSearchParams({ tab: 'borradores' });
  if (proyectoId) params.set('proyectoId', proyectoId);
  if (fichaId) params.set(PARAM_BORRADOR_NUEVO, fichaId);
  return `/inicioCV/nueva-ficha?${params.toString()}`;
}

/**
 * Monitorista: solo llena y sigue sus propias cadenas (Fichas/Borradores) y
 * usa "Por completar" para terminar cadenas que otro monitorista dejó a
 * medias (flujo campo→oficina, ver PorCompletarTabContent) — no participa
 * del flujo de revisión/firma. Gabinete solo revisa y aprueba: no crea
 * fichas propias, así que no necesita Fichas/Borradores ni Revisadas (esa
 * pestaña es "mis fichas ya revisadas", pensada para quien las crea, no para
 * quien las revisa) — "Aprobadas" ya cubre el historial de aprobación de
 * TODO gabinete, no solo la propia (ver `CadenasAprobadasTabContent`).
 * Pedido explícito del cliente (2026-08-10 y 2026-08-11): ocultar estas
 * pestañas por rol, no solo bloquear el contenido.
 */
export function tabsVisiblesParaRol(rolNombre: string | undefined): FichasCampoTab[] {
  const rol = rolNombre?.toLowerCase();
  if (rol === 'monitorista') return ['fichas', 'borradores', 'por-completar'];
  if (rol === 'gabinete') return ['revision', 'aprobadas'];
  return TABS.map((t) => t.id);
}

export function fichasCampoTabFromSearchParams(value: string | null): FichasCampoTab {
  return value === 'borradores' ||
    value === 'por-completar' ||
    value === 'firmas' ||
    value === 'revision' ||
    value === 'aprobadas' ||
    value === 'revisadas'
    ? value
    : 'fichas';
}

export function FichasCampoTabsNav({ active }: { active: FichasCampoTab }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { usuario } = useAuth();
  // Aviso in-app: cuántas cadenas propias fueron devueltas a corregir.
  const [porCorregir, setPorCorregir] = useState(0);

  const visibles = tabsVisiblesParaRol(usuario?.rol?.nombre);
  const tabsMostrados = TABS.filter((tab) => visibles.includes(tab.id));

  useEffect(() => {
    let vivo = true;
    apiFetch<{ estado: string }[]>('/monitoreo/fichas/revisadas-mias')
      .then((data) => {
        if (vivo) setPorCorregir(data.filter((f) => f.estado === 'observado').length);
      })
      .catch(() => {
        /* sin permisos o sin sesión: el aviso simplemente no se muestra */
      });
    return () => {
      vivo = false;
    };
  }, [active]);

  const irATab = (tab: FichasCampoTab) => {
    const params = new URLSearchParams(searchParams.toString());
    if (tab === 'fichas') {
      params.delete('tab');
    } else {
      params.set('tab', tab);
    }
    const query = params.toString();
    router.push(`/inicioCV/nueva-ficha${query ? `?${query}` : ''}`);
  };

  return (
    <div className="w-full">
      <div className="flex w-full items-center gap-1.5 rounded-2xl border border-[var(--lg-overlay-border)] bg-[var(--lg-overlay-soft)] p-1.5">
        {tabsMostrados.map((tab) => {
          const isActive = tab.id === active;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => irATab(tab.id)}
              className={`flex flex-1 items-center justify-center gap-2 rounded-xl px-5 py-2.5 text-sm transition-all duration-300 ease-out ${
                isActive
                  ? 'font-semibold'
                  : 'text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-on-surface)] hover:bg-[var(--lg-overlay-medium)]'
              }`}
              style={
                isActive
                  ? {
                      color: CV_ACCENT,
                      background: 'rgba(255, 225, 108, 0.10)',
                      boxShadow: 'inset 0 0 0 1px rgba(255, 225, 108, 0.35), 0 4px 14px rgba(255, 225, 108, 0.12)',
                    }
                  : undefined
              }
            >
              <span
                className="flex h-6 w-6 items-center justify-center rounded-lg transition-colors duration-300"
                style={{
                  color: isActive ? CV_ACCENT : undefined,
                  background: isActive ? 'rgba(255, 225, 108, 0.14)' : 'var(--lg-overlay-medium)',
                }}
              >
                {tab.icon}
              </span>
              {tab.label}
              {tab.id === 'revisadas' && porCorregir > 0 && (
                <span
                  className="ml-1 inline-flex h-5 min-w-[20px] items-center justify-center rounded-full px-1.5 text-[11px] font-bold text-white"
                  style={{ background: '#e5484d' }}
                  title={`${porCorregir} cadena(s) devuelta(s) para corregir`}
                >
                  {porCorregir}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
