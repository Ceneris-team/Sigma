/** SS-415: informar el contrato sucesor sin procesar ni reenviar los datos. */
export function rutaSustituta(metodo: string, ruta: string): string | null {
  const exportacion =
    /^\/monitoreo\/fichas\/[\w-]+\/export\/(vibracion|iluminacion|sonometria)-cv-(excel|pdf)\/?$/;
  const carga =
    /^\/monitoreo\/(vibracion-cv\/extraer-pdf|fichas\/vibracion-cv)\/?$/;
  if (metodo === 'GET' && exportacion.test(ruta))
    return ruta.replace(/-cv-(excel|pdf)/, '-plantilla-$1');
  if (metodo === 'POST' && carga.test(ruta))
    return ruta.replace('-cv', '-plantilla');
  return null;
}
