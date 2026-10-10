import { apiFetch } from '@/lib/api';
import { getApiUrl } from '@/lib/api-url';
import type {
  ActualizarMonitoristaInput,
  CrearMonitoristaInput,
  MonitoristaAdmin,
} from './types';

const BASE = '/usuarios/monitoristas';

/** Monitoristas del programa (sin código, el de la petición en el backend). */
export function listarMonitoristas(programa: string): Promise<MonitoristaAdmin[]> {
  return apiFetch<MonitoristaAdmin[]>(`${BASE}?programa=${encodeURIComponent(programa)}`);
}

/** Alta de un monitorista del programa (sin código, el de la petición en el backend). */
export function crearMonitorista(input: CrearMonitoristaInput): Promise<MonitoristaAdmin> {
  return apiFetch<MonitoristaAdmin>(BASE, { method: 'POST', body: input });
}

/** Baja de la cuenta. La ficha de personal se conserva: la comparten el roster
 *  de los proyectos, los EMOs y los descansos. */
export function eliminarMonitorista(id: string): Promise<{ id: string }> {
  return apiFetch<{ id: string }>(`${BASE}/${encodeURIComponent(id)}`, { method: 'DELETE' });
}

export function actualizarMonitorista(
  id: string,
  input: ActualizarMonitoristaInput,
): Promise<MonitoristaAdmin> {
  return apiFetch<MonitoristaAdmin>(`${BASE}/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: input,
  });
}

/** `imagenBase64` es un data URL (`data:image/png;base64,...`) de PNG o JPG. */
export function guardarFirmaMonitorista(id: string, imagenBase64: string): Promise<MonitoristaAdmin> {
  return apiFetch<MonitoristaAdmin>(`${BASE}/${encodeURIComponent(id)}/firma`, {
    method: 'POST',
    body: { imagenBase64 },
  });
}

export function eliminarFirmaMonitorista(id: string): Promise<MonitoristaAdmin> {
  return apiFetch<MonitoristaAdmin>(`${BASE}/${encodeURIComponent(id)}/firma`, { method: 'DELETE' });
}

/** Firma a mostrar: la registrada por el propio monitorista y, si no tiene,
 *  la imagen versionada cuyo archivo lleva su nombre.
 *  `sello` (timestamp) evita que el navegador siga mostrando la imagen anterior
 *  desde su caché: reemplazar una firma reescribe el mismo archivo. */
export function urlFirmaMonitorista(m: MonitoristaAdmin, sello?: number): string | null {
  const ruta = m.firmaImagenUrl ?? m.firmaPredefinidaUrl;
  if (!ruta) return null;
  return `${getApiUrl()}${ruta}${sello ? `?v=${sello}` : ''}`;
}
