import type { TipoUbicacion } from './types';

export const UBICACION_OPTS: { value: TipoUbicacion; label: string }[] = [
  { value: 'en_oficina',        label: 'En oficina' },
  { value: 'asignado_proyecto', label: 'Asignado a proyecto' },
  { value: 'en_mantenimiento',  label: 'En mantenimiento' },
  { value: 'extraviado',        label: 'Extraviado' },
];

export const UBICACION_LABEL: Record<TipoUbicacion, string> = Object.fromEntries(
  UBICACION_OPTS.map((o) => [o.value, o.label]),
) as Record<TipoUbicacion, string>;

export const UBICACION_COLOR: Record<TipoUbicacion, string> = {
  en_oficina:        'bg-slate-100 text-slate-600 dark:bg-slate-900/40 dark:text-slate-400',
  asignado_proyecto: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400',
  en_mantenimiento:  'bg-orange-50 text-orange-700 dark:bg-orange-950 dark:text-orange-400',
  extraviado:        'bg-red-50 text-red-700 dark:bg-red-950 dark:text-red-400',
};
