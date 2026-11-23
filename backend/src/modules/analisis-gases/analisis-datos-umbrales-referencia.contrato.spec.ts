/**
 * HT-88 · la tabla de referencia de SSOst0026 tiene una sola fuente.
 *
 * Los valores de referencia viven en `UMBRALES_REFERENCIA`
 * (analisis-datos-umbrales.ts): con ellos se inician los gases de MINSUR en
 * su primera importación y se enseña la norma al lado de los vigentes. Las
 * migraciones 0079 (completa y siembra) y 0113 (completa los gases importados
 * sin límites) llevan la misma tabla escrita en SQL, porque una migración no
 * puede leer el código.
 *
 * Esas migraciones ya están aplicadas en todas las bases (`_manual_migrations`)
 * y no se vuelven a ejecutar, así que reescribirlas no cambiaría nada y
 * rompería su historia. Lo que sí se puede asegurar es que no se separen:
 * este contrato lee cada `VALUES` de las dos y falla si un valor no coincide
 * con el código. Un cambio futuro de la norma va en el código y en una
 * migración nueva, y este contrato se amplía con ella.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  REFERENCIA_SSO,
  UMBRALES_REFERENCIA,
} from './umbrales/analisis-datos-umbrales';

const DRIZZLE = join(__dirname, '..', '..', '..', 'drizzle');
const leer = (archivo: string) => readFileSync(join(DRIZZLE, archivo), 'utf8');

type Fila = Record<string, string | null>;

/** Cada `VALUES (...) AS s(columnas)` del archivo, como filas por columna. */
function bloquesValues(archivo: string): Fila[][] {
  return [
    ...leer(archivo).matchAll(/VALUES\s*([\s\S]*?)\)\s*AS\s+s\s*\(([^)]*)\)/gi),
  ].map((m) => {
    const columnas = m[2].split(',').map((c) => c.trim());
    return [...`${m[1]})`.matchAll(/\(([^()]*)\)/g)].map((t) => {
      const valores = t[1]
        .split(',')
        .map((v) => v.trim().replace(/::\w+$/, ''))
        .map((v) =>
          v.toUpperCase() === 'NULL' ? null : v.replace(/^'|'$/g, ''),
        );
      return Object.fromEntries(columnas.map((c, i) => [c, valores[i]]));
    });
  });
}

/** Columna de la migración → campo de `UMBRALES_REFERENCIA`. */
const CAMPOS = {
  limite_inferior: 'limiteInferior',
  limite_superior: 'limiteSuperior',
  evacuacion: 'evacuacion',
  stel: 'stel',
  twa: 'twa',
  umbral_cambio: 'umbralCambio',
  fuente_norma: 'fuenteNorma',
} as const;

/** Lo que dice la migración y lo que dice el código, en las columnas que la migración trae. */
function comparar(fila: Fila) {
  const ref = UMBRALES_REFERENCIA[fila.gas!];
  const migracion: Record<string, unknown> = { gas: fila.gas };
  const codigo: Record<string, unknown> = { gas: fila.gas };
  for (const [columna, campo] of Object.entries(CAMPOS)) {
    if (!(columna in fila)) continue;
    const v = fila[columna];
    migracion[campo] = campo === 'fuenteNorma' || v === null ? v : Number(v);
    codigo[campo] = ref?.[campo] ?? null;
  }
  return { migracion, codigo };
}

describe('CP-109 · HT-88 · UMBRALES_REFERENCIA y las migraciones dicen lo mismo', () => {
  const gasesDelCodigo = Object.keys(UMBRALES_REFERENCIA).sort();
  const gasesDelEstandar = Object.entries(UMBRALES_REFERENCIA)
    .filter(([, r]) => r.fuenteNorma === REFERENCIA_SSO)
    .map(([gas]) => gas)
    .sort();

  it('0079: los dos VALUES (completar y sembrar) traen los gases y valores del código', () => {
    const bloques = bloquesValues('0079_gas_umbrales_setpoints.sql');
    expect(bloques).toHaveLength(2);
    for (const filas of bloques) {
      expect(filas.map((f) => f.gas).sort()).toEqual(gasesDelCodigo);
      for (const f of filas) {
        const { migracion, codigo } = comparar(f);
        expect(migracion).toEqual(codigo);
      }
    }
    // El de la siembra trae también el umbral de cambio.
    expect(bloques[1][0]).toHaveProperty('umbral_cambio');
  });

  it('0113: completa los gases que citan SSOst0026 con los mismos valores', () => {
    const archivo = '0113_minsur_referencia_gases_primera_importacion.sql';
    const [filas] = bloquesValues(archivo);
    expect(filas.map((f) => f.gas).sort()).toEqual(gasesDelEstandar);
    for (const f of filas) {
      const { migracion, codigo } = comparar(f);
      expect(migracion).toEqual(codigo);
    }
    // La fuente que escribe 0113 es la misma constante del código.
    expect(leer(archivo)).toContain(`fuente_norma = '${REFERENCIA_SSO}'`);
  });
});
