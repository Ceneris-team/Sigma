/**
 * HU-27 — criterio 2 (sync en segundo plano). OBS-57: el PO eligió que TODAS
 * las fichas se suban solas al volver la conexión (antes, opción B, solo las
 * que el monitorista marcaba como revisadas).
 *  - `lista`: se sube SOLA en cuanto vuelve la conexión, desde cualquier
 *    pantalla de la app. Es el estado de toda ficha nueva.
 *  - `revision`: el servidor la rechazó por sus datos (error permanente). No se
 *    reintenta sola hasta que el monitorista la corrija; al guardar la
 *    corrección vuelve a `lista`. Las que quedaron en `revision` SIN error (las
 *    no marcadas en la opción B) también se suben solas.
 * Llega al servidor como borrador (o con la acción original).
 *
 * Módulo sin dependencias para poder probar la regla con `node --test`.
 */
export type EstadoEnvioFicha = 'revision' | 'lista';

/** ¿Entra en la subida automática? Todas, salvo las rechazadas por el servidor
 *  (en `revision` con error) mientras el monitorista no las corrija. */
export function seSubeSola(envio: EstadoEnvioFicha | undefined, conError: boolean): boolean {
  return envio !== 'revision' || !conError;
}
