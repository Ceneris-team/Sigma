// HU-46 (SIG-594): panel de superadministración de Ceneris. Cliente de
// /organizaciones (backend/src/modules/organizaciones), solo para el owner.
// SIG-595: cambiar plan, suspender, reactivar y su historial de auditoría.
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
  /** SIG-595: null = no está suspendida; con valor, `estado` es 'suspendido'. */
  suspension: { desde: string; motivo: string } | null;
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
  /** `planes`/`estados` para filtrar; `planesDisponibles` para cambiar de plan. */
  opciones: { planes: string[]; estados: string[]; planesDisponibles: string[] };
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
  suspendido: 'Suspendida',
};

// SS-44 (DEF-28): los códigos de plan van sin tilde; la etiqueta, con ella.
const ETIQUETAS_PLAN: Record<string, string> = {
  basico: 'Básico',
  estandar: 'Estándar',
  profesional: 'Profesional',
};

export function etiquetaPlan(plan: string): string {
  return (
    ETIQUETAS_PLAN[plan] ??
    plan.replace(/_/g, ' ').replace(/^./, (c) => c.toUpperCase())
  );
}

// ── SIG-595: operaciones del owner ──────────────────────────────────────────

export interface OrganizacionActualizada {
  id: string;
  nombre: string;
  plan: string;
  estado: string;
  suspension: { desde: string; motivo: string } | null;
}

export interface EntradaAuditoria {
  id: string;
  accion: string;
  antes: Record<string, unknown> | null;
  despues: Record<string, unknown> | null;
  usuario: { id: string; nombre: string; email: string } | null;
  ip: string | null;
  fecha: string;
}

function rutaOrganizacion(id: string, accion: string): string {
  return `/organizaciones/${encodeURIComponent(id)}/${accion}`;
}

export function cambiarPlan(id: string, plan: string, motivo: string): Promise<OrganizacionActualizada> {
  return apiFetch(rutaOrganizacion(id, 'plan'), { method: 'PATCH', body: { plan, motivo } });
}

export function suspenderOrganizacion(id: string, motivo: string): Promise<OrganizacionActualizada> {
  return apiFetch(rutaOrganizacion(id, 'suspender'), { method: 'POST', body: { motivo } });
}

export function reactivarOrganizacion(id: string, motivo: string): Promise<OrganizacionActualizada> {
  return apiFetch(rutaOrganizacion(id, 'reactivar'), { method: 'POST', body: { motivo } });
}

export function fetchAuditoriaOrganizacion(id: string): Promise<EntradaAuditoria[]> {
  return apiFetch(rutaOrganizacion(id, 'auditoria'));
}

/** Una línea legible por entrada del historial. */
export function describirAuditoria(e: EntradaAuditoria): string {
  const antes = e.antes ?? {};
  const despues = e.despues ?? {};
  switch (e.accion) {
    case 'organizacion.cambiar_plan':
      return `Plan: ${etiquetaPlan(String(antes.plan ?? '?'))} → ${etiquetaPlan(String(despues.plan ?? '?'))}`;
    case 'organizacion.suspender':
      return 'Suspendida';
    case 'organizacion.reactivar':
      return 'Reactivada';
    default:
      return e.accion;
  }
}

/** Motivo con que se hizo la operación, si lo hay. */
export function motivoAuditoria(e: EntradaAuditoria): string | null {
  const m = e.despues?.motivo;
  return typeof m === 'string' && m.trim() ? m : null;
}

/** Igual que el backend (MotivoOperacionDto): entre 5 y 500 caracteres sin los espacios de los bordes. */
export const MOTIVO_MIN = 5;
export const MOTIVO_MAX = 500;
export function motivoValido(motivo: string): boolean {
  const t = motivo.trim();
  return t.length >= MOTIVO_MIN && t.length <= MOTIVO_MAX;
}

// ── SIG-596: indicadores del negocio ────────────────────────────────────────

export interface Churn {
  /** Fracción entre 0 y 1; null si no había activos al empezar el mes. */
  tasa: number | null;
  bajas: number;
  base: number;
}

export interface PuntoMes {
  mes: string;
  enCurso: boolean;
  tenantsActivos: number;
  mrr: number | null;
  altas: number;
  churn: Churn;
}

export interface Indicadores {
  moneda: string;
  preciosConfigurados: boolean;
  configuracionInvalida: boolean;
  planesSinPrecio: string[];
  actual: {
    tenantsActivos: number;
    mrr: number | null;
    churnMesActual: Churn;
    churnUltimoMesCerrado: Churn;
  };
  serie: PuntoMes[];
  historiaDesde: string | null;
  generadoEn: string;
}

export function fetchIndicadores(meses = 6): Promise<Indicadores> {
  return apiFetch<Indicadores>(`/organizaciones/indicadores?meses=${meses}`);
}

export function formatoDinero(valor: number, moneda: string): string {
  try {
    return new Intl.NumberFormat('es-PE', { style: 'currency', currency: moneda, maximumFractionDigits: 0 }).format(valor);
  } catch {
    // Código de moneda que Intl no conoce: número con el código delante.
    return `${moneda} ${new Intl.NumberFormat('es-PE', { maximumFractionDigits: 0 }).format(valor)}`;
  }
}

export function formatoPorcentaje(tasa: number | null): string {
  if (tasa === null) return '—';
  return `${new Intl.NumberFormat('es-PE', { maximumFractionDigits: 1 }).format(tasa * 100)} %`;
}

const MESES = ['ene', 'feb', 'mar', 'abr', 'may', 'jun', 'jul', 'ago', 'sep', 'oct', 'nov', 'dic'];

/** '2026-11' → 'nov 2026'. */
export function etiquetaMes(mes: string): string {
  const [anio, m] = mes.split('-');
  return `${MESES[Number(m) - 1] ?? m} ${anio}`;
}
