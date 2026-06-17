import { apiFetch } from '@/lib/api';
import { getApiUrl } from '@/lib/api-url';
import type {
  HeadcountImportacion,
  HeadcountImportacionPreview,
  HeadcountItem,
  HeadcountResumen,
  ImportHeadcountResult,
  QueryHeadcountsFiltros,
  SincronizarPersonalResultado,
} from './types';

export async function fetchHeadcounts(
  proyectoId: string,
  filtros: QueryHeadcountsFiltros = {},
): Promise<HeadcountItem[]> {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filtros)) {
    if (value) params.set(key, value);
  }
  const query = params.toString();
  const path = `/proyectos/${proyectoId}/headcounts${query ? `?${query}` : ''}`;
  return apiFetch<HeadcountItem[]>(path);
}

export async function fetchResumenHeadcounts(proyectoId: string): Promise<HeadcountResumen> {
  return apiFetch<HeadcountResumen>(`/proyectos/${proyectoId}/headcounts/resumen`);
}

/** Sube Excel de headcount (hoja «Activos») y sincroniza por DNI/SAP. */
export async function importarHeadcountsExcel(
  proyectoId: string,
  archivo: File,
): Promise<ImportHeadcountResult> {
  const form = new FormData();
  form.append('archivo', archivo);
  const res = await fetch(`${getApiUrl()}/proyectos/${proyectoId}/headcounts/import`, {
    method: 'POST',
    credentials: 'include',
    body: form,
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    const msg = (data as { message?: string | string[] }).message;
    throw new Error(Array.isArray(msg) ? msg.join(', ') : (msg ?? 'Error al importar headcount'));
  }
  return res.json();
}

export async function eliminarHeadcount(proyectoId: string, headcountId: string): Promise<void> {
  await apiFetch<{ ok: boolean }>(`/proyectos/${proyectoId}/headcounts/${headcountId}`, {
    method: 'DELETE',
  });
}

/** Historial de archivos Excel importados al headcount del proyecto, más recientes primero. */
export async function fetchImportaciones(proyectoId: string): Promise<HeadcountImportacion[]> {
  return apiFetch<HeadcountImportacion[]>(`/proyectos/${proyectoId}/headcounts/importaciones`);
}

/** Vista previa cruda (encabezados y filas) de la hoja «Activos» de una importación. */
export async function fetchImportacionPreview(
  proyectoId: string,
  importacionId: string,
): Promise<HeadcountImportacionPreview> {
  return apiFetch<HeadcountImportacionPreview>(
    `/proyectos/${proyectoId}/headcounts/importaciones/${importacionId}/preview`,
  );
}

/** Crea/asigna en Personal (Recursos) los registros del headcount activo con DNI. */
export async function sincronizarHeadcountsConPersonal(proyectoId: string): Promise<SincronizarPersonalResultado> {
  return apiFetch<SincronizarPersonalResultado>(`/proyectos/${proyectoId}/headcounts/sincronizar-personal`, {
    method: 'POST',
  });
}

/** Descarga el archivo Excel original de una importación. */
export async function descargarImportacion(proyectoId: string, importacionId: string, nombreArchivo: string): Promise<void> {
  const res = await fetch(`${getApiUrl()}/proyectos/${proyectoId}/headcounts/importaciones/${importacionId}/descargar`, {
    credentials: 'include',
  });
  if (!res.ok) {
    const data = await res.json().catch(() => ({}));
    const msg = (data as { message?: string | string[] }).message;
    throw new Error(Array.isArray(msg) ? msg.join(', ') : (msg ?? 'Error al descargar el archivo.'));
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = nombreArchivo;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
