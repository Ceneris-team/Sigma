'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { IconClipboardList, IconSignature, IconReportAnalytics } from '@tabler/icons-react';

const CV_ACCENT = 'rgb(255, 225, 108)';

export type FichasCampoTab = 'fichas' | 'firmas' | 'informes';

const TABS: { id: FichasCampoTab; label: string; icon: React.ReactNode }[] = [
  { id: 'fichas', label: 'Fichas', icon: <IconClipboardList size={16} /> },
  { id: 'firmas', label: 'Firmas', icon: <IconSignature size={16} /> },
  { id: 'informes', label: 'Informes', icon: <IconReportAnalytics size={16} /> },
];

export function fichasCampoTabFromSearchParams(value: string | null): FichasCampoTab {
  return value === 'firmas' || value === 'informes' ? value : 'fichas';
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
    <div className="flex items-center gap-2 border-b border-[var(--lg-overlay-border)] pb-0">
      {TABS.map((tab) => {
        const isActive = tab.id === active;
        return (
          <button
            key={tab.id}
            type="button"
            onClick={() => irATab(tab.id)}
            className={`flex items-center gap-2 rounded-t-xl px-4 py-2.5 text-sm transition-colors border-b-2 -mb-px ${
              isActive
                ? 'font-semibold text-[var(--lg-on-surface)]'
                : 'text-[var(--lg-on-surface-variant)] hover:text-[var(--lg-on-surface)]'
            }`}
            style={{
              borderColor: isActive ? CV_ACCENT : 'transparent',
              color: isActive ? CV_ACCENT : undefined,
            }}
          >
            {tab.icon}
            {tab.label}
          </button>
        );
      })}
    </div>
  );
}
