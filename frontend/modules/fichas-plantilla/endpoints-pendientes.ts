/** Compatibilidad con fichas cifradas guardadas antes de SS-50.
 * No cambia el DTO, las fotos ni la clave de idempotencia del borrador.
 */
export function endpointPendientePlantilla(endpoint: string): string {
  return endpoint === '/monitoreo/fichas/vibracion-cv'
    ? '/monitoreo/fichas/vibracion-plantilla'
    : endpoint;
}
