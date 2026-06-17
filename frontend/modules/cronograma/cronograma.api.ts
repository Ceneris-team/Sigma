// frontend/modules/cronograma/cronograma.api.ts

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

// ── Tipos del cronograma consolidado (HU-20) ───────────────────────────

export type TipoDiaConsolidado = 'traslado' | 'induccion' | 'campo' | 'gabinete' | 'descanso';
export type TipoBloqueConsolidado = 'traslado' | 'induccion' | 'campo' | 'gabinete';

export interface DiaConsolidado {
  id: string;
  fecha: string;        // 'YYYY-MM-DD'
  tipo_dia: TipoDiaConsolidado;
  notas: string | null;
  regimen: {
    id: string;
    codigo: string;
    nombre: string;
  } | null;
}

export interface BloqueConsolidado {
  id: string;
  tipo_bloque: TipoBloqueConsolidado;
  fecha_inicio: string;
  fecha_fin: string;
  duracion_dias: number;
}

export interface ResumenDiasProyecto {
  campo: number;
  traslado: number;
  induccion: number;
  gabinete: number;
  descanso: number;
}

export interface ProyectoConsolidado {
  id: string;
  codigo: string | null;
  nombre: string;
  estado: string;
  fecha_inicio: string;
  fecha_fin: string;
  sede: { id: string; nombre: string } | null;
  cliente: { id: string; razon_social: string } | null;
  bloques: BloqueConsolidado[];
  dias: DiaConsolidado[];
  resumen_dias: ResumenDiasProyecto;
}

export interface SolapamientoItem {
  proyecto_a_id: string;
  proyecto_a_nombre: string;
  proyecto_b_id: string;
  proyecto_b_nombre: string;
  fecha_inicio: string;
  fecha_fin: string;
  dias_solapados: number;
  proyectos_involucrados: string[];
}

export interface ConsolidadoProyectoResponse {
  proyecto: ProyectoConsolidado;
  fecha_consulta: string;
}

export interface VistaGeneralResponse {
  rango: { fecha_min: string; fecha_max: string };
  total_proyectos: number;
  proyectos: ProyectoConsolidado[];
  solapamientos: SolapamientoItem[];
  generado_en: string;
}

// ── Funciones API ──────────────────────────────────────────────────────

async function parseError(res: Response): Promise<string> {
  try {
    const err = await res.json() as { message?: string | string[] };
    return Array.isArray(err.message) ? err.message.join(' · ') : err.message ?? res.statusText;
  } catch {
    return res.statusText;
  }
}

/** Devuelve el cronograma completo de un proyecto (HU-20). */
export async function fetchConsolidadoProyecto(
  proyectoId: string,
): Promise<ConsolidadoProyectoResponse> {
  const res = await fetch(`${API}/cronograma/proyectos/${proyectoId}/cronograma-completo?_=${Date.now()}`, {
    credentials: 'include',
    cache: 'no-store',
  });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

/** Devuelve el consolidado de todos los proyectos activos (HU-20). */
export async function fetchVistaGeneralCronograma(filtros: {
  sedeId?: string;
  clienteId?: string;
} = {}): Promise<VistaGeneralResponse> {
  const qs = new URLSearchParams();
  if (filtros.sedeId) qs.set('sedeId', filtros.sedeId);
  if (filtros.clienteId) qs.set('clienteId', filtros.clienteId);
  const url = `${API}/cronograma/vista-general${qs.toString() ? '?' + qs.toString() : ''}`;
  const res = await fetch(url, { credentials: 'include' });
  if (!res.ok) throw new Error(await parseError(res));
  return res.json();
}

// ── Helpers UI ─────────────────────────────────────────────────────────

/** Mapea un tipo de día/bloque a sus clases Tailwind de color. */
export function colorClasesTipo(tipo: TipoDiaConsolidado | TipoBloqueConsolidado): {
  bg: string;
  border: string;
  text: string;
  label: string;
} {
  switch (tipo) {
    case 'traslado':
      return {
        bg: 'bg-orange-500',
        border: 'border-orange-500',
        text: 'text-orange-700 dark:text-orange-300',
        label: 'Traslado',
      };
    case 'induccion':
      return {
        bg: 'bg-blue-500',
        border: 'border-blue-500',
        text: 'text-blue-700 dark:text-blue-300',
        label: 'Inducción',
      };
    case 'campo':
      return {
        bg: 'bg-amber-500',
        border: 'border-amber-500',
        text: 'text-amber-700 dark:text-amber-300',
        label: 'Campo',
      };
    case 'gabinete':
      return {
        bg: 'bg-gray-500',
        border: 'border-gray-500',
        text: 'text-gray-700 dark:text-gray-300',
        label: 'Gabinete',
      };
    case 'descanso':
      return {
        bg: 'bg-green-500',
        border: 'border-green-500',
        text: 'text-green-700 dark:text-green-300',
        label: 'Descanso',
      };
  }
}

/** Convierte un YYYY-MM-DD a un objeto Date local. */
export function parseFecha(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1);
}

/** Formatea fecha YYYY-MM-DD a '01 jun 2026'. */
export function fmtFechaCorta(iso: string): string {
  return parseFecha(iso).toLocaleDateString('es-PE', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

/** Devuelve la cantidad de meses enteros entre 2 fechas ISO (inclusivos). */
export function diffMeses(inicioIso: string, finIso: string): number {
  const inicio = parseFecha(inicioIso);
  const fin = parseFecha(finIso);
  return (
    (fin.getFullYear() - inicio.getFullYear()) * 12 +
    (fin.getMonth() - inicio.getMonth()) +
    1
  );
}

/** Devuelve la cantidad de días entre 2 fechas ISO (inclusive). */
export function diffDias(inicioIso: string, finIso: string): number {
  const inicio = parseFecha(inicioIso);
  const fin = parseFecha(finIso);
  return Math.round((fin.getTime() - inicio.getTime()) / 86_400_000) + 1;
}
