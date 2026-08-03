// frontend/modules/proyectos/edicion-basica.api.ts
// HU-12: edición de la información básica del proyecto (nombre, cliente, sede,
// fechas y tipo de servicio) desde el detalle del cronograma.

import type { ConflictosReprogramacion } from './historial.api';

const API = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';

// ── Tipos ─────────────────────────────────────────────────────────────────

export interface EdicionBasicaInput {
  nombre?: string;
  clienteId?: string;
  clienteNombre?: string;
  sedeMineraId?: string;
  sedeNombre?: string;
  fechaInicio?: string;
  fechaFin?: string;
  tipoServicio?: string;
  confirmarAdvertencias?: boolean;
}

export interface CambioCampo {
  campo: string;
  anterior: unknown;
  nuevo: unknown;
}

export interface DiasFueraDeRangoPorTipo {
  tipoDia: string;
  cantidad: number;
  fechas: string[];
}

export interface BloqueFueraDeRango {
  tipoBloque: string;
  fechaInicio: string;
  fechaFin: string;
}

export interface AdvertenciasEdicion {
  fechasCambian: boolean;
  conflictosRecursos: ConflictosReprogramacion;
  recursosAsignados: { personal: number; equipos: number };
  diasFueraDeRango: { total: number; porTipo: DiasFueraDeRangoPorTipo[] };
  bloquesFueraDeRango: BloqueFueraDeRango[];
  cronogramaActivado: boolean;
  tieneAdvertencias: boolean;
}

export interface PreviewEdicionBasica {
  cambios: CambioCampo[];
  advertencias: AdvertenciasEdicion;
}

/** 409 devuelto cuando hay advertencias sin confirmar. */
export class AdvertenciasEdicionError extends Error {
  advertencias: AdvertenciasEdicion;
  constructor(message: string, advertencias: AdvertenciasEdicion) {
    super(message);
    this.name = 'AdvertenciasEdicionError';
    this.advertencias = advertencias;
  }
}

// ── Etiquetas ─────────────────────────────────────────────────────────────

export const CAMPO_LABEL: Record<string, string> = {
  nombre: 'Nombre',
  cliente: 'Cliente',
  sedeMinera: 'Sede minera',
  fechaInicio: 'Fecha de inicio',
  fechaFin: 'Fecha de fin',
  tipoServicio: 'Tipo de servicio',
};

export const TIPO_DIA_LABEL: Record<string, string> = {
  campo: 'Campo',
  traslado: 'Traslado',
  induccion: 'Inducción',
  gabinete: 'Gabinete',
  descanso: 'Descanso',
};

// ── API ───────────────────────────────────────────────────────────────────

async function unwrap<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let body: Record<string, unknown> | null = null;
    try {
      body = await res.json();
    } catch {
      // respuesta sin cuerpo JSON
    }
    if (res.status === 409 && body?.advertencias) {
      throw new AdvertenciasEdicionError(
        (body.message as string | undefined) ??
          'La edición genera advertencias.',
        body.advertencias as AdvertenciasEdicion,
      );
    }
    const msg = (body?.message as string | string[] | undefined) ?? `Error ${res.status}`;
    throw new Error(Array.isArray(msg) ? msg.join(' · ') : msg);
  }
  return (await res.json()) as T;
}

export async function previewEdicionBasica(
  proyectoId: string,
  data: EdicionBasicaInput,
  opts: { signal?: AbortSignal } = {},
): Promise<PreviewEdicionBasica> {
  const res = await fetch(`${API}/proyectos/${proyectoId}/basico/preview`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(data),
    signal: opts.signal,
  });
  return unwrap<PreviewEdicionBasica>(res);
}

export async function guardarEdicionBasica(
  proyectoId: string,
  data: EdicionBasicaInput,
  opts: { signal?: AbortSignal } = {},
): Promise<Record<string, unknown>> {
  const res = await fetch(`${API}/proyectos/${proyectoId}/basico`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'include',
    body: JSON.stringify(data),
    signal: opts.signal,
  });
  return unwrap<Record<string, unknown>>(res);
}
