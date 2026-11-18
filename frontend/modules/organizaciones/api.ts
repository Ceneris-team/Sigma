// HU-46 (SIG-594): panel de superadministración de Ceneris. Cliente de
// GET /organizaciones (backend/src/modules/organizaciones), solo para el owner.
import { apiFetch } from '@/lib/api';

export type TipoOrganizacion = 'real' | 'demo';

export interface OrganizacionListado {
  id: string;
  nombre: string;
  codigo: string;
  plan: string;
  estado: string;
  tipo: TipoOrganizacion;
  visibleEnSelector: boolean;
  creadaEn: string;
  uso: {
    usuarios: number;
    cupoUsuarios: number | null;
    proyectos: number;
    ultimoAcceso: string | null;
  };
}

export interface FiltrosOrganizaciones {
  q?: string;
  plan?: string;
  estado?: string;
  tipo?: TipoOrganizacion;
}

export interface ListadoOrganizaciones {
  items: OrganizacionListado[];
  total: number;
  opciones: { planes: string[]; estados: string[] };
}

/** Solo los filtros con valor viajan en la URL; un texto en blanco no filtra. */
export function queryOrganizaciones(filtros: FiltrosOrganizaciones): string {
  const params = new URLSearchParams();
  for (const [clave, valor] of Object.entries(filtros)) {
    const v = typeof valor === 'string' ? valor.trim() : '';
    if (v) params.set(clave, v);
  }
  const qs = params.toString();
  return qs ? `?${qs}` : '';
}

export function fetchOrganizaciones(filtros: FiltrosOrganizaciones): Promise<ListadoOrganizaciones> {
  return apiFetch<ListadoOrganizaciones>(`/organizaciones${queryOrganizaciones(filtros)}`);
}

export const ETIQUETA_ESTADO: Record<string, string> = {
  activo: 'Activa',
  en_construccion: 'En construcción',
  completado: 'Completada',
  inactivo: 'Inactiva',
};

export function etiquetaPlan(plan: string): string {
  return plan
    .replace(/_/g, ' ')
    .replace(/^./, (c) => c.toUpperCase())
    .replace('Estandar', 'Estándar');
}
