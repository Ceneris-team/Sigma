/**
 * Reintento de una subida offline cuando el servidor responde 409 «la misma
 * operación se está procesando» (interceptor de Idempotency-Key).
 *
 * Pasa al recargar o cambiar de pantalla con una subida en vuelo: el navegador
 * corta la petición, pero el servidor la sigue procesando. La página nueva
 * vuelve a subir la misma ficha con la misma clave y recibe 409. Esperar unos
 * segundos y repetir devuelve la respuesta guardada de la primera petición, en
 * vez de dejar la ficha con error hasta el siguiente disparo de sincronización.
 */
export const ESPERAS_REINTENTO_EN_CURSO_MS = [1_000, 2_000, 4_000] as const;

export function esOperacionEnCurso(e: unknown): boolean {
  return typeof e === 'object' && e !== null && (e as { status?: unknown }).status === 409;
}

export async function reintentarSiEnCurso<T>(
  operacion: () => Promise<T>,
  esperas: readonly number[] = ESPERAS_REINTENTO_EN_CURSO_MS,
  dormir: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
): Promise<T> {
  for (let intento = 0; ; intento++) {
    try {
      return await operacion();
    } catch (e) {
      if (!esOperacionEnCurso(e) || intento >= esperas.length) throw e;
      await dormir(esperas[intento]);
    }
  }
}
