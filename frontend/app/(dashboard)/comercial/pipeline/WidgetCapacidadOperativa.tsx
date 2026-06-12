'use client';

import { IconInfoCircle, IconLoader2 } from '@tabler/icons-react';
import type { CapacidadOperativa } from '@/modules/comercial/pipeline.types';

export function WidgetCapacidadOperativa({
  capacidad,
  cargando,
  titulo = 'Disponibilidad proyectada',
}: {
  capacidad: CapacidadOperativa | null;
  cargando: boolean;
  titulo?: string;
}) {
  return (
    <div className="rounded-xl bg-[#E8F2FB] dark:bg-[#185FA5]/10 border border-[#185FA5]/15 p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-[12px] font-medium text-[#0B2341] dark:text-[#8ab4cc]">{titulo}</span>
        <span className="text-[13px] font-bold text-[#185FA5]">
          {cargando ? '…' : capacidad ? `${capacidad.porcentajeLibre}% Libre` : '—'}
        </span>
      </div>

      <div className="h-2 rounded-full bg-white/80 dark:bg-black/20 overflow-hidden">
        <div
          className="h-full rounded-full bg-[#185FA5] transition-all duration-300"
          style={{ width: capacidad ? `${100 - capacidad.porcentajeLibre}%` : '0%' }}
        />
      </div>

      <p className="text-[11px] text-gray-600 dark:text-gray-400 flex items-start gap-1.5">
        <IconInfoCircle size={14} className="shrink-0 mt-0.5 text-[#185FA5]" />
        {cargando
          ? 'Consultando capacidad operativa…'
          : capacidad?.mensaje ?? 'Seleccione una fecha para evaluar recursos disponibles.'}
      </p>

      {capacidad && !cargando && (
        <div className="grid grid-cols-2 gap-2 text-[11px]">
          <div className="rounded-lg bg-white/70 dark:bg-black/20 px-2.5 py-2">
            <p className="text-gray-500">Monitoristas</p>
            <p className="font-semibold text-[#0B2341] dark:text-white">
              {capacidad.monitoristas.libres} / {capacidad.monitoristas.total} libres
            </p>
          </div>
          <div className="rounded-lg bg-white/70 dark:bg-black/20 px-2.5 py-2">
            <p className="text-gray-500">Dosímetros</p>
            <p className="font-semibold text-[#0B2341] dark:text-white">
              {capacidad.dosimetros.libres} / {capacidad.dosimetros.total} libres
            </p>
          </div>
          {capacidad.recursoServicio && (
            <div className="col-span-2 rounded-lg bg-white/70 dark:bg-black/20 px-2.5 py-2">
              <p className="text-gray-500">
                {capacidad.tipoServicio ? `Recurso — ${capacidad.recursoServicio.etiqueta}` : 'Recurso principal'}
              </p>
              <p className="font-semibold text-[#0B2341] dark:text-white">
                {capacidad.recursoServicio.libres} / {capacidad.recursoServicio.total} libres
              </p>
            </div>
          )}
        </div>
      )}

      {capacidad?.observacionPuntos && !cargando && (
        <p className="text-[11px] text-amber-700 dark:text-amber-300 bg-amber-50 dark:bg-amber-900/20 rounded-lg px-2.5 py-2">
          {capacidad.observacionPuntos}
        </p>
      )}

      {cargando && (
        <p className="text-[11px] text-gray-500 flex items-center gap-1">
          <IconLoader2 size={12} className="animate-spin" /> Calculando…
        </p>
      )}
    </div>
  );
}
