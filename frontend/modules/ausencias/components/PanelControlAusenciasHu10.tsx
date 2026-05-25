'use client';

// HU-10 — Contadores: Total personal, Ausencias hoy, Impacto crítico
import { IconAlertTriangle, IconClock, IconUsers } from '@tabler/icons-react';
import type { ControlAusenciasHu10 } from '../ausencias.types';

interface PanelControlAusenciasHu10Props {
  data: ControlAusenciasHu10 | null;
  loading: boolean;
}

export function PanelControlAusenciasHu10({
  data,
  loading,
}: PanelControlAusenciasHu10Props) {
  const cards = [
    {
      label: 'Total personal',
      value: data?.totalPersonal ?? '—',
      icon: IconUsers,
      cls: 'border-slate-200 dark:border-white/10',
    },
    {
      label: 'Ausencias hoy',
      value: data?.ausenciasHoy ?? '—',
      icon: IconClock,
      cls: 'border-amber-200/80 dark:border-amber-900/40',
    },
    {
      label: 'Impacto crítico',
      value: data
        ? `${data.impactoCriticoProyectos} Proyecto${data.impactoCriticoProyectos !== 1 ? 's' : ''}`
        : '—',
      icon: IconAlertTriangle,
      cls: 'border-red-300 dark:border-red-900/50',
      highlight: (data?.impactoCriticoProyectos ?? 0) > 0,
    },
  ];

  return (
    <section className="rounded-2xl border border-[#185FA5]/20 bg-gradient-to-br from-slate-50 to-white p-4 shadow-sm dark:border-[#185FA5]/30 dark:from-[#0e1c2f] dark:to-[#0a1525]">
      <h2 className="mb-3 text-[14px] font-semibold text-slate-800 dark:text-[#8ab4cc]">
        Control de Ausencias del Personal (HU-10)
      </h2>
      <div className="grid gap-3 sm:grid-cols-3">
        {cards.map((c) => {
          const Icon = c.icon;
          return (
            <div
              key={c.label}
              className={`rounded-xl border bg-white px-4 py-3 dark:bg-white/[0.03] ${c.cls} ${
                c.highlight ? 'ring-1 ring-red-400/60' : ''
              }`}
            >
              <div className="flex items-center justify-between">
                <p className="text-[11px] font-medium uppercase tracking-wide text-slate-500 dark:text-[#5a7a94]">
                  {c.label}
                </p>
                <Icon
                  size={18}
                  className={
                    c.highlight
                      ? 'text-red-500'
                      : 'text-slate-400 dark:text-[#5a7a94]'
                  }
                />
              </div>
              <p
                className={`mt-1 text-xl font-bold tabular-nums ${
                  loading
                    ? 'text-slate-300 animate-pulse'
                    : c.highlight
                      ? 'text-red-600 dark:text-red-400'
                      : 'text-slate-800 dark:text-[#8ab4cc]'
                }`}
              >
                {loading ? '…' : c.value}
              </p>
            </div>
          );
        })}
      </div>
      <p className="mt-2 text-[10px] text-slate-400 dark:text-[#3d5a72]">
        Las ausencias aprobadas desde RRHH se sincronizan automáticamente; el
        formulario inferior (HU-45) registra interrupciones manuales en campo.
      </p>
    </section>
  );
}
