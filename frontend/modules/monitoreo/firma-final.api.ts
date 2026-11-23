import { apiFetch } from '@/lib/api';

/** Cadena ya aprobada por gabinete, en la bandeja del aprobador firmante
 *  (programas cuyo preset tiene firma final). */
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
  /** HT-43-T04: ficha única → exportación genérica. */
  formularioDisenado?: boolean;
  updatedAt: string;
  aprobadaPorNombre: string | null;
  firmada: boolean;
  firmadaPorNombre: string | null;
}

export function listarFichasAprobadasParaFirmar(): Promise<FichaAprobadaParaFirmar[]> {
  return apiFetch<FichaAprobadaParaFirmar[]>('/monitoreo/fichas/aprobadas-para-firmar');
}

/** El próximo PDF exportado de esta ficha lleva también la firma del
 *  aprobador firmante (bajo "Responsable de la revisión"). */
export function firmarFinal(fichaId: string): Promise<{ firmada: true }> {
  return apiFetch(`/monitoreo/fichas/${fichaId}/firma-final`, { method: 'PATCH' });
}

export function quitarFirmaFinal(fichaId: string): Promise<{ firmada: false }> {
  return apiFetch(`/monitoreo/fichas/${fichaId}/quitar-firma-final`, { method: 'PATCH' });
}
