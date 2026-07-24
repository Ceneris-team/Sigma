import { apiFetch } from '@/lib/api';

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

export function listarCatalogo(campo: string) {
  return apiFetch<OpcionCatalogo[]>(`/catalogos/${encodeURIComponent(campo)}`);
}

export function listarTodosCatalogos() {
  return apiFetch<OpcionCatalogo[]>('/catalogos');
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
