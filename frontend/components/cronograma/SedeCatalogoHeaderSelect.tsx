'use client';

import { IconMapPin } from '@tabler/icons-react';

export interface SedeCatalogoItem {
  id: string;
  nombre: string;
  headcount?: number;
  diasTraslado?: number;
  diasInduccion?: number;
}

interface SedeCatalogoHeaderSelectProps {
  sedeId: string;
  sedes: SedeCatalogoItem[];
  onChange: (sedeId: string) => void;
  disabled?: boolean;
  loading?: boolean;
  label?: string;
}

export function SedeCatalogoHeaderSelect({
  sedeId,
  sedes,
  onChange,
  disabled,
  loading,
  label = 'Sede San Martín',
}: SedeCatalogoHeaderSelectProps) {
  const sedeActual = sedes.find((s) => s.id === sedeId);

  return (
    <div className="flex flex-col sm:flex-row sm:items-center gap-2 sm:gap-3">
      <span className="flex items-center gap-1.5 text-[10.5px] font-semibold uppercase tracking-wide text-gray-500 dark:text-[#5a7a95] shrink-0">
        <IconMapPin size={12} />
        {label}
      </span>
      <select
        value={sedeId}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled || loading || sedes.length === 0}
        className="min-w-[200px] max-w-full px-3 py-2 rounded-lg text-[12px] font-medium border-2 border-[#0B2341]/25 dark:border-[#5ba3d9]/35 bg-white dark:bg-[#0a1828] text-[#0B2341] dark:text-[#8ab4cc] outline-none focus:border-[#185FA5] dark:focus:border-[#5ba3d9] disabled:opacity-50"
      >
        {sedes.length === 0 ? (
          <option value="">Cargando sedes...</option>
        ) : (
          sedes.map((s) => (
            <option key={s.id} value={s.id}>
              {s.nombre}
            </option>
          ))
        )}
      </select>
      {sedeActual && (sedeActual.headcount != null || sedeActual.diasTraslado != null) && (
        <span className="text-[10px] text-gray-400 dark:text-[#3d5a72] hidden md:inline">
          HC {sedeActual.headcount ?? '—'}
          {sedeActual.diasTraslado != null ? ` · Tras. ${sedeActual.diasTraslado}d` : ''}
          {sedeActual.diasInduccion != null ? ` · Ind. ${sedeActual.diasInduccion}d` : ''}
        </span>
      )}
    </div>
  );
}
