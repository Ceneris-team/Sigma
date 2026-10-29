import { apiFetch } from '@/lib/api';
export type TipoRetencion = 'fichas' | 'fotos' | 'documentos';
export interface PoliticaRetencion { tipo: TipoRetencion; dias: number | null; activa: boolean; version: number }
export interface BloqueoLegal { id: string; tipo: TipoRetencion | null; recurso_id: string | null; proyecto_id: string | null;
  motivo: string; creado_en: string; creado_por: string | null; liberado_en: string | null; motivo_liberacion: string | null }
export interface EjecucionRetencion { id: string; origen: string; inicio: string; fin: string | null; usuario_id: string | null;
  candidatos: number; eliminados: number; bloqueados: number; errores: number; detalle_error: string | null }
export interface EstadoRetencion {
  politicas: PoliticaRetencion[]; bloqueos: BloqueoLegal[]; ejecuciones: EjecucionRetencion[];
  archivos: { estado: string; cantidad: number }[];
  proyectos: { id: string; nombre: string }[];
  vistaPrevia: { tipo: TipoRetencion; vencidos: number; bloqueados: number; con_dependencias: number; eliminables: number }[];
}
export interface RecursoRetencion { id: string; recurso_id?: string; tipo: TipoRetencion; fuente: string; nombre: string }
const ruta = (codigo: string) => `/configuracion-espacio/${encodeURIComponent(codigo)}/retencion`;
export const obtenerRetencion = (codigo: string) => apiFetch<EstadoRetencion>(ruta(codigo));
export const obtenerRecursosRetencion = (codigo: string) => apiFetch<RecursoRetencion[]>(`${ruta(codigo)}/recursos`);
export const guardarRetencion = (codigo: string, regla: PoliticaRetencion) => apiFetch(`${ruta(codigo)}/politicas/${regla.tipo}`,
  { method: 'PUT', body: { dias: regla.dias, activa: regla.activa, version: regla.version } });
export const crearBloqueo = (codigo: string, body: { motivo: string; tipo?: TipoRetencion; recursoRegistroId?: string; proyectoId?: string }) =>
  apiFetch(`${ruta(codigo)}/bloqueos`, { method: 'POST', body });
export const liberarBloqueo = (codigo: string, id: string, motivo: string) =>
  apiFetch(`${ruta(codigo)}/bloqueos/${id}/liberar`, { method: 'POST', body: { motivo } });
export const ejecutarRetencion = (codigo: string) => apiFetch<EjecucionRetencion>(`${ruta(codigo)}/ejecutar`, { method: 'POST' });
