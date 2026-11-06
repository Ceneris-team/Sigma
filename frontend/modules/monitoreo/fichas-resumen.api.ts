import { apiFetch } from '@/lib/api';

/** Conteos de las fichas del espacio, sin anuladas. */
export interface ResumenFichas {
  porEstado: { estado: string; cantidad: number }[];
  porAgente: { agente: string; cantidad: number }[];
  porFecha: { fecha: string; cantidad: number }[];
}

export function obtenerResumenFichas(): Promise<ResumenFichas> {
  return apiFetch<ResumenFichas>('/monitoreo/fichas/resumen');
}
