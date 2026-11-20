import { sql, type SQL } from 'drizzle-orm';

/**
 * Cuándo una lectura está fuera de límite. Es una sola regla y vive aquí:
 * antes estaba escrita seis veces (alarmas, horas de la serie, puntos del
 * gráfico, estado por gas, alertas de importación y asistente), en SQL y en
 * TypeScript, y bastaba con que una usara `>` para que la pantalla y el PDF
 * contaran distinto.
 *
 * **Tocar el límite ya es cruzarlo** (`>=` / `<=`): el detector alarma en ese
 * mismo valor. Con comparaciones estrictas el O₂ en 19.5 %vol contra un
 * límite de 19.5 no salía, y el propio detector sí registró su alarma ahí.
 *
 * Un límite `null` no se cruza nunca: los gases tóxicos solo tienen techo y
 * el O₂ es el único con suelo.
 */

/** La lectura está en el límite inferior o por debajo. */
export function cruzaInferior(
  valor: number | null,
  limiteInferior: number | null,
): boolean {
  return valor !== null && limiteInferior !== null && valor <= limiteInferior;
}

/** La lectura está en el límite superior o por encima. */
export function cruzaSuperior(
  valor: number | null,
  limiteSuperior: number | null,
): boolean {
  return valor !== null && limiteSuperior !== null && valor >= limiteSuperior;
}

/**
 * Un tramo (una hora, un bloque) está fuera si su mínimo toca el suelo o su
 * máximo toca el techo. Con una lectura suelta, `minimo` y `maximo` son la
 * misma.
 */
export function fueraDeLimites(
  minimo: number | null,
  maximo: number | null,
  limites: { limiteInferior: number | null; limiteSuperior: number | null },
): boolean {
  return (
    cruzaInferior(minimo, limites.limiteInferior) ||
    cruzaSuperior(maximo, limites.limiteSuperior)
  );
}

/**
 * `cruzaInferior` en SQL. Siempre da `true` o `false`, nunca `NULL`: un
 * límite nulo deja la comparación en `false`, que es lo que se espera al
 * combinarla con `OR` o filtrar con ella.
 */
export function sqlCruzaInferior(valor: SQL, limiteInferior: SQL): SQL {
  return sql`(${limiteInferior} IS NOT NULL AND ${valor} <= ${limiteInferior})`;
}

/** `cruzaSuperior` en SQL, con la misma garantía de no devolver `NULL`. */
export function sqlCruzaSuperior(valor: SQL, limiteSuperior: SQL): SQL {
  return sql`(${limiteSuperior} IS NOT NULL AND ${valor} >= ${limiteSuperior})`;
}

/** `fueraDeLimites` en SQL. */
export function sqlFueraDeLimites(
  minimo: SQL,
  maximo: SQL,
  limiteInferior: SQL,
  limiteSuperior: SQL,
): SQL {
  return sql`(${sqlCruzaInferior(minimo, limiteInferior)} OR ${sqlCruzaSuperior(maximo, limiteSuperior)})`;
}

/** Un límite conocido en TypeScript como parámetro SQL tipado (`NULL::float8` si no hay). */
export function sqlLimite(valor: number | null): SQL {
  return sql`${valor}::float8`;
}
