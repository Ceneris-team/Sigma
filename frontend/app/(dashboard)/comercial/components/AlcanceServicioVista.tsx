'use client';

import type { AlcanceServicio } from '@/modules/comercial/types';
import { MENSAJE_ALCANCE_NO_DEFINIDO } from '@/modules/comercial/constants';

interface Props {
  alcance: AlcanceServicio;
}

export function AlcanceServicioVista({ alcance }: Props) {
  if (!alcance.definido) {
    return (
      <div className="rounded-xl border border-dashed border-amber-300 dark:border-amber-600/40 bg-amber-50/50 dark:bg-amber-950/20 px-4 py-6 text-center">
        <p className="text-sm text-amber-800 dark:text-amber-300 font-medium">
          {MENSAJE_ALCANCE_NO_DEFINIDO}
        </p>
        <p className="text-xs text-amber-700/80 dark:text-amber-400/80 mt-1">
          Registre tipo de monitoreo, agentes, puntos y entregables comprometidos con el cliente.
        </p>
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-gray-200 dark:border-white/10 bg-white dark:bg-[#0e1c2f] overflow-hidden">
      <div className="grid sm:grid-cols-2 gap-0 divide-y sm:divide-y-0 sm:divide-x divide-gray-100 dark:divide-white/10">
        <div className="p-4 space-y-3">
          <div>
            <p className="text-[10px] uppercase tracking-wide text-gray-400 font-medium">
              Tipo de monitoreo
            </p>
            <p className="text-sm font-semibold text-[#0B2341] dark:text-white mt-0.5">
              {alcance.tipoMonitoreo}
            </p>
          </div>
          <div>
            <p className="text-[10px] uppercase tracking-wide text-gray-400 font-medium">
              Cantidad de puntos
            </p>
            <p className="text-sm font-semibold text-[#0B2341] dark:text-white mt-0.5">
              {alcance.cantidadPuntos}
            </p>
          </div>
        </div>
        <div className="p-4">
          <p className="text-[10px] uppercase tracking-wide text-gray-400 font-medium mb-2">
            Agentes incluidos
          </p>
          <div className="flex flex-wrap gap-1.5">
            {alcance.agentes.map((a) => (
              <span
                key={a.id}
                className="text-xs px-2.5 py-1 rounded-full bg-blue-50 text-blue-800 dark:bg-blue-900/30 dark:text-blue-300"
              >
                {a.nombre}
              </span>
            ))}
          </div>
        </div>
      </div>
      <div className="border-t border-gray-100 dark:border-white/10 p-4">
        <p className="text-[10px] uppercase tracking-wide text-gray-400 font-medium mb-1">
          Entregables esperados
        </p>
        <p className="text-sm text-gray-700 dark:text-gray-300 whitespace-pre-wrap">
          {alcance.entregablesEsperados}
        </p>
        {alcance.updatedAt && (
          <p className="text-[10px] text-gray-400 mt-3">
            Última actualización:{' '}
            {new Date(alcance.updatedAt).toLocaleString('es-PE', {
              dateStyle: 'medium',
              timeStyle: 'short',
            })}
          </p>
        )}
      </div>
    </div>
  );
}
