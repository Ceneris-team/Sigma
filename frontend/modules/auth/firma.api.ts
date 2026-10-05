import { apiFetch } from '@/lib/api';

/** Guarda (o reemplaza) la firma propia del usuario logueado — se estampa en
 *  el PDF exportado cuando este usuario firma una cadena. */
export async function guardarMiFirma(imagenBase64: string): Promise<{ firmaImagenUrl: string }> {
  return apiFetch<{ firmaImagenUrl: string }>('/auth/me/firma', {
    method: 'POST',
    body: { imagenBase64 },
  });
}

export async function eliminarMiFirma(): Promise<{ firmaImagenUrl: null }> {
  return apiFetch<{ firmaImagenUrl: null }>('/auth/me/firma', { method: 'DELETE' });
}
