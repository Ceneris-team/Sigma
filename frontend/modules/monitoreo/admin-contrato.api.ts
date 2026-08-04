import { apiFetch } from '@/lib/api';

/** Cadena de Cerro Verde ya aprobada por gabinete, en la bandeja del
 *  Administrador de Contrato. */
export interface FichaAprobadaParaFirmar {
  fichaId: string;
  fechaCampo: string;
  dniEvaluado: string | null;
  nombreEvaluado: string | null;
  codigoCadena: string | null;
  proyectoId: string;
  proyectoCodigo: string | null;
  proyectoNombre: string;
  agenteNombre: string;
  updatedAt: string;
  aprobadaPorNombre: string | null;
  firmada: boolean;
  firmadaPorNombre: string | null;
}

export function listarFichasAprobadasParaFirmar(): Promise<FichaAprobadaParaFirmar[]> {
  return apiFetch<FichaAprobadaParaFirmar[]>('/monitoreo/fichas/aprobadas-para-firmar');
}

/** El próximo PDF exportado de esta ficha lleva también la firma del
 *  administrador de contrato (bajo "Responsable de la revisión"). */
export function firmarComoAdminContrato(fichaId: string): Promise<{ firmada: true }> {
  return apiFetch(`/monitoreo/fichas/${fichaId}/firmar-admin-contrato`, { method: 'PATCH' });
}

export function quitarFirmaAdminContrato(fichaId: string): Promise<{ firmada: false }> {
  return apiFetch(`/monitoreo/fichas/${fichaId}/quitar-firma-admin-contrato`, { method: 'PATCH' });
}
