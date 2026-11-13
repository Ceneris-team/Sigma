import { apiFetch, ApiError } from '@/lib/api';
import { getApiUrl } from '@/lib/api-url';
import { headersPrograma } from '@/lib/programa-activo';
export const SECCIONES_ENTREGABLE = ['proyecto', 'resumen', 'resultados', 'sustento', 'firmas', 'legal'] as const;
export type SeccionEntregable = typeof SECCIONES_ENTREGABLE[number];
export type TipoEntregable = 'informe' | 'cadena';
export interface AjusteSeccion { titulo?: string; visible?: boolean }
export interface AjustesPlantilla {
  titulo?: string; textoLegal?: string; omitirVacios?: boolean;
  orden?: SeccionEntregable[]; secciones?: Partial<Record<SeccionEntregable, AjusteSeccion>>;
}
export interface ConfiguracionPlantilla {
  titulo: string; textoLegal: string; omitirVacios: boolean; orden: SeccionEntregable[];
  secciones: Record<SeccionEntregable, Required<AjusteSeccion>>;
}
export interface EstadoPlantilla {
  ajustes: AjustesPlantilla; heredada: ConfiguracionPlantilla;
  resuelta: { revision: string; versionBase: number; versionAgente: number; configuracion: ConfiguracionPlantilla };
}
export interface RevisionPlantilla { id: string; version: number; createdAt: string; creadoPor: string; ajustes: AjustesPlantilla }
const ruta = (codigo: string) => `/plantillas-entregables/${encodeURIComponent(codigo)}`;
const query = (tipo: TipoEntregable, agenteId: string) => new URLSearchParams({ tipo, ...(agenteId ? { agenteId } : {}) });
export const obtenerPlantilla = (codigo: string, tipo: TipoEntregable, agenteId: string) => apiFetch<EstadoPlantilla>(`${ruta(codigo)}?${query(tipo, agenteId)}`);
export const historialPlantilla = (codigo: string, tipo: TipoEntregable, agenteId: string) => apiFetch<RevisionPlantilla[]>(`${ruta(codigo)}/historial?${query(tipo, agenteId)}`);
export const guardarPlantilla = (codigo: string, tipo: TipoEntregable, agenteId: string, ajustes: AjustesPlantilla, revision: string) => apiFetch<EstadoPlantilla>(ruta(codigo), { method: 'PUT', body: { tipo, ...(agenteId ? { agenteId } : {}), ajustes, revision } });
export async function previewPlantilla(codigo: string, tipo: TipoEntregable, agenteId: string, ajustes: AjustesPlantilla): Promise<Blob> {
  const res = await fetch(`${getApiUrl()}${ruta(codigo)}/vista-previa`, {
    method: 'POST', credentials: 'include', headers: { ...headersPrograma(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ tipo, ...(agenteId ? { agenteId } : {}), ajustes }),
  });
  if (!res.ok) { const error = await res.json().catch(() => ({})); throw new ApiError(res.status, error.message ?? 'No se pudo generar la vista previa.'); }
  return res.blob();
}
