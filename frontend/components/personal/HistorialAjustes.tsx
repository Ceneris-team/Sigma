'use client';

import { IconAdjustments } from '@tabler/icons-react';
import type { AjusteDescanso } from '@/modules/personal/types';

interface HistorialAjustesProps {
  ajustes: AjusteDescanso[];
}

function formatFechaHora(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString('es-PE', {
    day: '2-digit', month: 'short', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  });
}

export default function HistorialAjustes({ ajustes }: HistorialAjustesProps) {
  if (ajustes.length === 0) {
    return (
      <div className="rounded-xl border border-black/[0.06] dark:border-white/[0.06] bg-white dark:bg-project-panel px-5 py-8 text-center">
        <IconAdjustments size={28} className="mx-auto text-gray-300 dark:text-[#1e3a50] mb-2" />
        <p className="text-[12px] text-gray-400 dark:text-project-muted">Sin ajustes manuales registrados</p>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-black/[0.06] dark:border-white/[0.06] bg-white dark:bg-project-panel overflow-hidden">
      <div className="px-5 py-3.5 border-b border-black/[0.04] dark:border-white/[0.04] flex items-center gap-2">
        <IconAdjustments size={15} className="text-violet-500" />
        <h3 className="text-[13px] font-semibold text-gray-700 dark:text-project-label">
          Ajustes manuales
        </h3>
        <span className="ml-auto text-[11px] text-gray-400 dark:text-project-muted">
          {ajustes.length} registro{ajustes.length !== 1 ? 's' : ''}
        </span>
      </div>

      <table className="w-full text-[12px]">
        <thead>
          <tr className="border-b border-black/[0.04] dark:border-white/[0.04]">
            <th className="px-4 py-2.5 text-left font-medium text-gray-400 dark:text-project-muted text-[10px] uppercase tracking-wide">Fecha</th>
            <th className="px-4 py-2.5 text-center font-medium text-gray-400 dark:text-project-muted text-[10px] uppercase tracking-wide">Días</th>
            <th className="px-4 py-2.5 text-left font-medium text-gray-400 dark:text-project-muted text-[10px] uppercase tracking-wide">Motivo</th>
          </tr>
        </thead>
        <tbody>
          {ajustes.map((ajuste) => {
            const delta = parseFloat(ajuste.diasAjuste);
            const positivo = delta >= 0;
            return (
              <tr
                key={ajuste.id}
                className="border-b border-black/[0.04] dark:border-white/[0.04] last:border-0"
              >
                <td className="px-4 py-3 text-gray-500 dark:text-[#5a8ca8] whitespace-nowrap">
                  {formatFechaHora(ajuste.createdAt)}
                </td>
                <td className="px-4 py-3 text-center font-bold">
                  <span className={positivo ? 'text-green-600 dark:text-green-400' : 'text-red-600 dark:text-red-400'}>
                    {positivo ? '+' : ''}{delta.toFixed(1)}
                  </span>
                </td>
                <td className="px-4 py-3 text-gray-600 dark:text-project-label">{ajuste.motivo}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
