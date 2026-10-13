/**
 * Snapshots de "versión de campo" / "versión de oficina" de una cadena de
 * Cerro Verde (`fichas_monitoreo.datos_agente_campo` / `…_oficina`, migración
 * `0063`), tal como los lee el visor de Versiones del modal "Visualizar".
 *
 * ## Por qué existe este archivo
 *
 * Los snapshots guardaban **solo `datosAgente`**. Pero el formulario de cada
 * agente CV no se rehidrata únicamente desde ahí: una parte de lo que el
 * monitorista llena vive en columnas de la propia fila `fichas_monitoreo`
 * (fecha, horas, colaborador evaluado, Min/Máx/Pico/TWA, notas). Esas columnas
 * no se congelaban, así que el visor las mostraba **en vivo** — y "Versión de
 * campo" enseñaba valores que oficina (o gabinete) escribió después.
 *
 * La solución no necesita migración: los campos de fila viajan **dentro** del
 * mismo jsonb, bajo la clave reservada `__ficha`. Nada más en el sistema lee
 * estas dos columnas (ni los export a Excel/PDF ni la Base de Datos), así que
 * ampliar su forma es seguro; el único consumidor es el hook de carga del
 * frontend, que vuelve a separarlas (`aplicarSnapshotVersionCv`).
 *
 * ⚠ Las cadenas guardadas **antes** de este cambio no tienen `__ficha`: para
 * ellas el visor sigue mostrando esas columnas en vivo (comportamiento
 * anterior). No hay forma de reconstruir un valor que nunca se guardó.
 */

/** Clave reservada dentro del snapshot. No es un campo de `datosAgente`. */
export const CLAVE_FICHA_SNAPSHOT = '__ficha';

/** Columnas de `fichas_monitoreo` que los formularios de plantilla Excel rehidratan. */
const CAMPOS_FICHA_SNAPSHOT = [
  'fechaCampo',
  'horaInicio',
  'horaFin',
  'personalId',
  'dniEvaluado',
  'nombreEvaluado',
  'puestoEvaluado',
  'areaEvaluado',
  'valorMin',
  'valorMax',
  'valorPico',
  'valorTwa',
  'notasCampo',
] as const;

/**
 * Arma el snapshot de una etapa: `datosAgente` + las columnas de fila que el
 * formulario también rehidrata. `valoresFila` es el mismo objeto que se va a
 * escribir en `fichas_monitoreo` (se le toman solo las claves de arriba que
 * estén presentes).
 */
export function construirSnapshotVersion(
  datosAgente: Record<string, unknown>,
  valoresFila: Record<string, unknown>,
): Record<string, unknown> {
  const campos: Record<string, unknown> = {};
  for (const clave of CAMPOS_FICHA_SNAPSHOT) {
    if (clave in valoresFila) campos[clave] = valoresFila[clave];
  }
  return { ...datosAgente, [CLAVE_FICHA_SNAPSHOT]: campos };
}
