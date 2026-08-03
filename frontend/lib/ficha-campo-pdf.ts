/** URL del endpoint que regenera y sirve la FICHA DE CAMPO (plantilla 2 páginas). */
export function urlFichaCampoPdf(fichaId: string): string {
  const api = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';
  return `${api}/monitoreo/fichas/${fichaId}/ficha-campo/pdf`;
}

/**
 * Descarga la FICHA DE CAMPO como Blob (con la cookie de sesión). El endpoint
 * responde con `Cache-Control: no-store` y regenera el PDF en cada request, por
 * lo que apuntar un `<iframe src>` directo al endpoint lo recarga en cada
 * re-render (parpadeo). Traer el PDF una sola vez y visualizarlo desde un
 * `blob:` URL estable elimina esas recargas.
 */
export async function fetchFichaCampoPdfBlob(fichaId: string): Promise<Blob> {
  const res = await fetch(urlFichaCampoPdf(fichaId), { credentials: 'include' });
  if (!res.ok) {
    throw new Error(`No se pudo cargar el PDF de la ficha de campo (${res.status})`);
  }
  const raw = await res.blob();
  if (raw.type === 'application/pdf') return raw;
  return new Blob([await raw.arrayBuffer()], { type: 'application/pdf' });
}
