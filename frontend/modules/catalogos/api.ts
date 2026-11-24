import { apiFetch } from '@/lib/api';
import { plantillaFetchCache } from '@/modules/fichas-plantilla/plantilla-offline';

export interface OpcionCatalogo {
  id: string;
  campo: string;
  valor: string;
  orden: number;
  activo: boolean;
  creadoPor: string | null;
  createdAt: string;
  updatedAt: string;
}

/**
 * Las dos lecturas van por `plantillaFetchCache` (no por `apiFetch` pelado) porque de
 * aquí salen desplegables que el monitorista necesita EN CAMPO, sin señal:
 * Jornada laboral y Régimen de Dosimetría, "Responsable de la revisión",
 * "Supervisor responsable". Sin caché la petición fallaba, los cargadores se
 * tragaban el error y el `<select>` quedaba solo con "Seleccione...", así que
 * no había forma de llenar esos campos offline.
 *
 * Solo las consumen las pantallas de la familia excel_plantilla, así que no cambia nada para
 * el resto del dashboard. Con conexión el comportamiento es idéntico: se pide
 * al API y de paso se cachea.
 */
export function listarCatalogo(campo: string, incluirInactivas = false) {
  return plantillaFetchCache<OpcionCatalogo[]>(`/catalogos/${encodeURIComponent(campo)}${incluirInactivas ? '?incluirInactivas=true' : ''}`);
}

export function listarTodosCatalogos() {
  return plantillaFetchCache<OpcionCatalogo[]>('/catalogos');
}

export function crearOpcionCatalogo(campo: string, valor: string) {
  return apiFetch<OpcionCatalogo>(`/catalogos/${encodeURIComponent(campo)}`, {
    method: 'POST',
    body: { valor },
  });
}

export function actualizarOpcionCatalogo(
  id: string,
  data: { valor?: string; orden?: number; activo?: boolean },
) {
  return apiFetch<OpcionCatalogo>(`/catalogos/opciones/${id}`, { method: 'PATCH', body: data });
}

export function eliminarOpcionCatalogo(id: string) {
  return apiFetch<{ eliminado: boolean; id: string }>(`/catalogos/opciones/${id}`, { method: 'DELETE' });
}
