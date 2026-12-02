/**
 * HU-11 (SIG-615): la pantalla de gases llegó a mostrar hasta cinco avisos a
 * la vez (alarma, deriva del sensor, motivos de calidad, muestreo irregular,
 * gas que no aplica a exposición) y un usuario nuevo no sabía cuál leer
 * primero. Aquí se ordenan por gravedad y solo los dos primeros quedan a la
 * vista; los demás se pliegan en «N observaciones de calidad del dato».
 *
 * Pura y sin React para probarla con `node --test`.
 */

export type TonoAviso = "alarma" | "red" | "amber" | "info";

/** Cuántos avisos se ven sin desplegar nada (criterio 2 de HU-11). */
export const MAX_AVISOS_VISIBLES = 2;

/** SS-17 / DEF-40: el motivo del backend ya explica la falta de cobertura.
 * El aviso del panel queda como respaldo para respuestas sin ese diagnóstico.
 * Los demás motivos (cadencia, sensor, etc.) se conservan.
 */
export function mostrarAvisoMuestreo(cobertura: number | null, motivos: readonly string[]): boolean {
  return cobertura !== null && cobertura < 50 && !motivos.some(m =>
    /^(?:\d{4}-\d{2}-\d{2}:\s*)?(Cobertura insuficiente(?: para el TWA)?|Indicadores no disponibles):/i.test(m.trim()),
  );
}

/** Menor = más grave = más arriba. */
const GRAVEDAD: Record<TonoAviso, number> = {
  alarma: 0,
  red: 1,
  amber: 2,
  info: 3,
};

export interface AvisoCalidad<T = unknown> {
  /** Estable entre renders: es la key de React. */
  clave: string;
  tono: TonoAviso;
  contenido: T;
}

export interface AvisosAgrupados<T> {
  visibles: AvisoCalidad<T>[];
  agrupados: AvisoCalidad<T>[];
}

/**
 * Los más graves primero; a igual gravedad, en el orden en que llegaron (el
 * de la página, que ya va de lo más concreto a lo más general).
 */
export function agruparAvisos<T>(
  avisos: AvisoCalidad<T>[],
  max: number = MAX_AVISOS_VISIBLES,
): AvisosAgrupados<T> {
  const ordenados = avisos
    .map((a, i) => ({ a, i }))
    .sort((x, y) => GRAVEDAD[x.a.tono] - GRAVEDAD[y.a.tono] || x.i - y.i)
    .map(({ a }) => a);
  return {
    visibles: ordenados.slice(0, max),
    agrupados: ordenados.slice(max),
  };
}

/** «1 observación de calidad del dato» / «3 observaciones de calidad del dato». */
export function tituloAgrupados(n: number): string {
  return `${n} ${n === 1 ? "observación" : "observaciones"} de calidad del dato`;
}
