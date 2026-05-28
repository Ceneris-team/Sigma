import type { TipoUbicacion } from './types';

export const UBICACION_OPTS: { value: TipoUbicacion; label: string }[] = [
  { value: 'OFICINA',      label: 'Oficina' },
  { value: 'LABORATORIO',  label: 'Laboratorio' },
  { value: 'ALMACEN',      label: 'Almacén' },
  { value: 'PLANTA',       label: 'Planta' },
  { value: 'CAMPO',        label: 'Campo' },
  { value: 'CLIENTE',      label: 'Cliente' },
  { value: 'REMOTO',       label: 'Remoto' },
];

export const UBICACION_LABEL: Record<TipoUbicacion, string> = Object.fromEntries(
  UBICACION_OPTS.map((o) => [o.value, o.label]),
) as Record<TipoUbicacion, string>;

export const UBICACION_COLOR: Record<TipoUbicacion, string> = {
  OFICINA:     'bg-slate-100 text-slate-600 dark:bg-slate-900/40 dark:text-slate-400',
  LABORATORIO: 'bg-violet-50 text-violet-700 dark:bg-violet-950 dark:text-violet-400',
  ALMACEN:     'bg-orange-50 text-orange-700 dark:bg-orange-950 dark:text-orange-400',
  PLANTA:      'bg-blue-50 text-blue-700 dark:bg-blue-950 dark:text-blue-400',
  CAMPO:       'bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-400',
  CLIENTE:     'bg-cyan-50 text-cyan-700 dark:bg-cyan-950 dark:text-cyan-400',
  REMOTO:      'bg-indigo-50 text-indigo-700 dark:bg-indigo-950 dark:text-indigo-400',
};
