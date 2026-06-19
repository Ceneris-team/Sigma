// frontend/modules/proyectos/historial.api.ts
// HU-49: Gestión de reprogramaciones y estados

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

// ── Tipos ─────────────────────────────────────────────────────────────────

export type EstadoProyecto =
  | 'en_planificacion'
  | 'activo'
  | 'reprogramado'
  | 'completado'
  | 'cerrado';

export type TipoCambioProyecto =
  | 'edicion_basica'
  | 'reprogramacion'
  | 'cambio_estado'
  | 'reactivacion';

export interface ConflictoPersonal {
  personalId: string;
  nombres: string;
  apellidos: string;
  dni: string;
  proyectoId: string;
  proyectoNombre: string;
}

export interface ConflictoEquipo {
  equipoId: string;
  equipoCodigo: string;
  proyectoId: string;
  proyectoNombre: string;
}

export interface ConflictoAusencia {
  personalId: string;
  nombres: string;
  apellidos: string;
  dni: string;
  fechaInicio: string;
  fechaFin: string;
  tipoAusencia: string;
  estadoAusencia: string;
}

export interface ConflictosReprogramacion {
  personales: ConflictoPersonal[];
  equipos: ConflictoEquipo[];
  ausencias: ConflictoAusencia[];
  tieneConflictos: boolean;
}

export interface HistorialItem {
  id: string;
  tipoCambio: TipoCambioProyecto;
  campoModificado: string | null;
  valorAnterior: string | null;
  valorNuevo: string | null;
  motivo: string | null;
  estadoAnterior: string | null;
  estadoNuevo: string | null;
  fechaInicioAnterior: string | null;
  fechaFinAnterior: string | null;
  snapshotOriginal: { bloques: Record<string, unknown>[]; dias: Record<string, unknown>[] } | null;
  registradoPor: string | null;
  registradoPorUsuario: {
    id: string;
    nombres: string;
    apellidos: string;
  } | null;
  createdAt: string;
}

export interface HistorialResponse {
  items: HistorialItem[];
  total: number;
  page: number;
  limit: number;
}

export interface ReprogramarConMotivoDto {
  fecha_inicio: string;
  fecha_fin: string;
  dias_traslado?: number;
  dias_induccion?: number;
  headcount?: number;
  motivo: string;
}

export interface PreviewReprogramacionResult {
  bloques: Array<{
    tipo_bloque: string;
    fecha_inicio: string;
    fecha_fin: string;
    orden: number;
    duracion_dias: number;
  }>;
  conflictos: ConflictosReprogramacion;
  dias_traslado: number;
  dias_induccion: number;
}

export interface ChangeEstadoDto {
  estado: EstadoProyecto;
  motivo: string;
  observacion?: string;
}

export class ConflictoReprogramacionError extends Error {
  conflictos: ConflictosReprogramacion;
  motivo: string;
  constructor(message: string, conflictos: ConflictosReprogramacion, motivo: string) {
    super(message);
    this.name = 'ConflictoReprogramacionError';
    this.conflictos = conflictos;
    this.motivo = motivo;
  }
}

// ── API ──────────────────────────────────────────────────────────────────

interface FetchOptions {
  signal?: AbortSignal;
}

async function unwrap<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let body: Record<string, unknown> | null = null;
    try {
      body = await res.json();
    } catch {
      // ignore
    }
    if (res.status === 409 && body?.conflictos) {
      throw new ConflictoReprogramacionError(
        (body.message as string | undefined) ?? 'Conflicto de reprogramación',
        body.conflictos as ConflictosReprogramacion,
        (body.motivo_registrado as string | undefined) ?? '',
      );
    }
    const msg = (body?.message as string | string[] | undefined) ?? `Error ${res.status}`;
    throw new Error(Array.isArray(msg) ? msg.join(' · ') : msg);
  }
  return (await res.json()) as T;
}

export async function fetchHistorial(
  proyectoId: string,
  params: { page?: number; limit?: number; tipoCambio?: TipoCambioProyecto; desde?: string; hasta?: string } = {},
  opts: FetchOptions = {},
): Promise<HistorialResponse> {
  const qs = new URLSearchParams();
  if (params.page) qs.set('page', String(params.page));
  if (params.limit) qs.set('limit', String(params.limit));
  if (params.tipoCambio) qs.set('tipoCambio', params.tipoCambio);
  if (params.desde) qs.set('desde', params.desde);
  if (params.hasta) qs.set('hasta', params.hasta);

  const res = await fetch(
    `${API}/proyectos/${proyectoId}/historial?${qs.toString()}`,
    { credentials: 'include', signal: opts.signal },
  );
  return unwrap<HistorialResponse>(res);
}

export async function cambiarEstadoProyecto(
  proyectoId: string,
  dto: ChangeEstadoDto,
  opts: FetchOptions = {},
): Promise<Record<string, unknown>> {
  const res = await fetch(`${API}/proyectos/${proyectoId}/estado`, {
    method: 'PATCH',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(dto),
    signal: opts.signal,
  });
  return unwrap<Record<string, unknown>>(res);
}

export async function previewReprogramacion(
  proyectoId: string,
  dto: ReprogramarConMotivoDto,
  opts: FetchOptions = {},
): Promise<PreviewReprogramacionResult> {
  const res = await fetch(
    `${API}/cronograma/proyectos/${proyectoId}/preview-reprogramacion`,
    {
      method: 'POST',
      credentials: 'include',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(dto),
      signal: opts.signal,
    },
  );
  return unwrap<PreviewReprogramacionResult>(res);
}

export async function reprogramarProyecto(
  proyectoId: string,
  dto: ReprogramarConMotivoDto,
  opts: FetchOptions = {},
): Promise<Record<string, unknown>> {
  const res = await fetch(`${API}/cronograma/proyectos/${proyectoId}/bloques`, {
    method: 'PATCH',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(dto),
    signal: opts.signal,
  });
  return unwrap<Record<string, unknown>>(res);
}

export const ESTADO_LABEL: Record<EstadoProyecto, string> = {
  en_planificacion: 'En planificación',
  activo: 'Activo',
  reprogramado: 'Reprogramado',
  completado: 'Completado',
  cerrado: 'Cerrado',
};

export const ESTADO_COLOR: Record<EstadoProyecto, string> = {
  en_planificacion: 'bg-gray-100 text-gray-700 dark:bg-gray-800/40 dark:text-gray-300',
  activo: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-900/40 dark:text-emerald-300',
  reprogramado: 'bg-amber-100 text-amber-700 dark:bg-amber-900/40 dark:text-amber-300',
  completado: 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300',
  cerrado: 'bg-slate-200 text-slate-700 dark:bg-slate-700/40 dark:text-slate-300',
};

export const TIPO_CAMBIO_LABEL: Record<TipoCambioProyecto, string> = {
  edicion_basica: 'Edición',
  reprogramacion: 'Reprogramación',
  cambio_estado: 'Cambio de estado',
  reactivacion: 'Reactivación',
};
