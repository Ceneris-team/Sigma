'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { IconClipboardList, IconSignature, IconReportAnalytics, IconClipboardCheck, IconCircleCheck, IconFileText } from '@tabler/icons-react';

const CV_ACCENT = 'rgb(255, 225, 108)';

export type FichasCampoTab = 'fichas' | 'borradores' | 'firmas' | 'revision' | 'aprobadas' | 'informes';

const TABS: { id: FichasCampoTab; label: string; icon: React.ReactNode }[] = [
  { id: 'fichas', label: 'Fichas', icon: <IconClipboardList size={16} /> },
  { id: 'borradores', label: 'Borradores', icon: <IconFileText size={16} /> },
  { id: 'firmas', label: 'Firmas', icon: <IconSignature size={16} /> },
  { id: 'revision', label: 'Revisión', icon: <IconClipboardCheck size={16} /> },
  { id: 'aprobadas', label: 'Aprobadas', icon: <IconCircleCheck size={16} /> },
  { id: 'informes', label: 'Informes', icon: <IconReportAnalytics size={16} /> },
];

export function fichasCampoTabFromSearchParams(value: string | null): FichasCampoTab {
  return value === 'borradores' || value === 'firmas' || value === 'revision' || value === 'aprobadas' || value === 'informes'
    ? value
    : 'fichas';
}

export function FichasCampoTabsNav({ active }: { active: FichasCampoTab }) {
  const router = useRouter();
  const searchParams = useSearchParams();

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
        {TABS.map((tab) => {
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
            </button>
          );
        })}
      </div>
    </div>
  );
}
