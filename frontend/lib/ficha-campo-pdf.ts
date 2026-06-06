/** URL del endpoint que regenera y sirve la FICHA DE CAMPO (plantilla 2 páginas). */
export function urlFichaCampoPdf(fichaId: string): string {
  const api = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001';
  return `${api}/monitoreo/fichas/${fichaId}/ficha-campo/pdf`;
}
