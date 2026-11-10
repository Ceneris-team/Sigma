/**
 * HU-35: exportación Excel de la Base de Datos por agente.
 * Contrato en backend/src/modules/monitoreo/exportacion-excel.controller.ts.
 */
import { apiFetch } from '@/lib/api';
import { descargar } from './export.api';

export interface ColumnaCatalogo {
  codigo: string;
  encabezado: string;
  bloque: string;
  bloqueEtiqueta: string;
}

export interface OpcionesExportacion {
  agentes: { id: string; nombre: string }[];
  sedes: { id: string; nombre: string }[];
  monitoristas: string[];
  estados: string[];
  catalogoColumnas: ColumnaCatalogo[];
}

export interface ColumnasAgente {
  agenteId: string;
  agenteNombre: string;
  /** false = el agente aún usa el layout completo auditado. */
  configurada: boolean;
  columnas: string[];
  /** Comunes + las del bloque del agente: punto de partida al configurar. */
  sugeridas: string[];
  actualizadaEn: string | null;
}

export interface FiltrosExportacion {
  fechaDesde?: string;
  fechaHasta?: string;
  estados?: string[];
  sedeId?: string;
  monitorista?: string;
}

export type EstadoExportacion = 'pendiente' | 'procesando' | 'lista' | 'error';

export interface Exportacion {
  id: string;
  agenteId: string | null;
  agenteNombre: string | null;
  filtros: FiltrosExportacion;
  estado: EstadoExportacion;
  filas: number | null;
  nombreArchivo: string | null;
  error: string | null;
  creadaEn: string;
  terminadaEn: string | null;
  expiraEn: string | null;
  descargable: boolean;
  avisoPendiente: boolean;
}

const BASE = '/monitoreo/base-datos';

export function obtenerOpcionesExportacion(): Promise<OpcionesExportacion> {
  return apiFetch<OpcionesExportacion>(`${BASE}/exportacion/opciones`);
}

export function obtenerColumnasAgente(agenteId: string): Promise<ColumnasAgente> {
  return apiFetch<ColumnasAgente>(`${BASE}/columnas/${agenteId}`);
}

export function guardarColumnasAgente(agenteId: string, columnas: string[]): Promise<ColumnasAgente> {
  return apiFetch<ColumnasAgente>(`${BASE}/columnas/${agenteId}`, { method: 'PUT', body: { columnas } });
}

export function restablecerColumnasAgente(agenteId: string): Promise<ColumnasAgente> {
  return apiFetch<ColumnasAgente>(`${BASE}/columnas/${agenteId}`, { method: 'DELETE' });
}

export function solicitarExportacion(agenteId: string | null, filtros: FiltrosExportacion): Promise<Exportacion> {
  return apiFetch<Exportacion>(`${BASE}/exportaciones`, { method: 'POST', body: { agenteId, filtros } });
}

export function listarExportaciones(): Promise<Exportacion[]> {
  return apiFetch<Exportacion[]>(`${BASE}/exportaciones`);
}

export function marcarAvisoExportacion(id: string): Promise<{ ok: boolean }> {
  return apiFetch<{ ok: boolean }>(`${BASE}/exportaciones/${id}/aviso-visto`, { method: 'POST' });
}

export function descargarExportacion(e: Exportacion): Promise<void> {
  return descargar(`${BASE}/exportaciones/${e.id}/descargar`, e.nombreArchivo ?? 'base-datos.xlsx');
}

/** Etiqueta legible de cada estado de ficha. */
export const ETIQUETA_ESTADO_FICHA: Record<string, string> = {
  borrador: 'Borrador',
  completa: 'Completa',
  sincronizada: 'Sincronizada',
  con_incidencia: 'Con incidencia',
  aprobada: 'Aprobada',
  observado: 'Observada',
  anulado: 'Anulada',
  pendiente_oficina: 'Pendiente de oficina',
};
