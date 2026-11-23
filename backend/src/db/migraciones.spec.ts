import { readdirSync } from 'fs';
import { join } from 'path';
import {
  CADENA_MIGRACIONES,
  MIGRACIONES_BASE,
  RENOMBRADAS,
  ordenarMigraciones,
  prefijoMigracion,
  verificarMigraciones,
} from './migraciones';

/** HT-29: numeración única y orden determinista de backend/drizzle. */
describe('HT-29 numeración de migraciones', () => {
  const archivos = readdirSync(join(__dirname, '..', '..', 'drizzle'));

  it('el directorio real no tiene prefijos repetidos y coincide con la lista', () => {
    expect(verificarMigraciones(archivos)).toEqual([]);
  });

  it('la cadena empieza por el esquema base y conserva el orden de ejecución', () => {
    expect(CADENA_MIGRACIONES.slice(0, MIGRACIONES_BASE.length)).toEqual(
      MIGRACIONES_BASE,
    );
    expect(
      ordenarMigraciones(
        [...archivos]
          .reverse()
          .filter((archivo) => CADENA_MIGRACIONES.includes(archivo)),
      ),
    ).toEqual(CADENA_MIGRACIONES);
  });

  it('cada renombrada existe con su nombre nuevo y ya no con el anterior', () => {
    for (const [anterior, actual] of Object.entries(RENOMBRADAS)) {
      expect(archivos).toContain(actual);
      expect(archivos).not.toContain(anterior);
      expect(prefijoMigracion(actual)).toMatch(/^\d{4}$/);
      if (/^\d{4}b_/.test(anterior)) {
        expect(RENOMBRADAS[anterior.replace('b_', '_')]).toBe(actual);
      }
    }
  });

  it('falla si se agrega una migración con un número ya usado', () => {
    const nueva = '0128_otra_cosa.sql';
    const errores = verificarMigraciones(
      [...archivos, nueva],
      ordenarMigraciones([...CADENA_MIGRACIONES, nueva]),
    );
    // El «siguiente libre» sube con cada migración: no se fija el número.
    expect(errores).toEqual([
      expect.stringMatching(
        /^Prefijo 0128 repetido: 0128_otra_cosa\.sql, 0128_rol_aplicacion_rls\.sql\. Renombra la nueva con el siguiente número libre \(\d{4}\)\.$/,
      ),
    ]);
  });

  it('falla aunque la repetida no se haya añadido a la lista', () => {
    const errores = verificarMigraciones([...archivos, '0050_duplicada.sql']);
    expect(errores).toEqual(
      expect.arrayContaining([
        expect.stringContaining('Prefijo 0050 repetido'),
        expect.stringContaining('0050_duplicada.sql no está en la lista'),
      ]),
    );
  });

  it('rechaza cualquier prefijo con letra', () => {
    const nueva = '0128b_parche.sql';
    const errores = verificarMigraciones(
      [...archivos, nueva],
      ordenarMigraciones([...CADENA_MIGRACIONES, nueva]),
    );
    expect(errores).toEqual([
      '0128b_parche.sql: el nombre debe ser NNNN_descripcion.sql (cuatro dígitos, minúsculas y guion bajo).',
    ]);
  });

  it('rechaza nombres fuera de la convención y listas desordenadas', () => {
    expect(verificarMigraciones(['129_corta.sql'], ['129_corta.sql'])).toEqual([
      '129_corta.sql: el nombre debe ser NNNN_descripcion.sql (cuatro dígitos, minúsculas y guion bajo).',
    ]);
    expect(
      verificarMigraciones(
        ['0001_a.sql', '0002_b.sql'],
        ['0002_b.sql', '0001_a.sql'],
      ),
    ).toEqual([
      'La lista no sigue el orden de ejecución desde 0002_b.sql (se esperaba 0001_a.sql).',
    ]);
  });

  it('ignora semillas y reversiones, pero exige que la reversión tenga su migración', () => {
    expect(
      verificarMigraciones(
        ['0001_a.sql', '0001_a.down.sql', 'seed_demo.sql'],
        ['0001_a.sql'],
      ),
    ).toEqual([]);
    expect(
      verificarMigraciones(['0001_a.sql', '0002_b.down.sql'], ['0001_a.sql']),
    ).toEqual(['0002_b.down.sql no tiene su migración 0002_b.sql.']);
  });

  it('impide mover una renumerada al final de la cadena', () => {
    const renumerada = RENOMBRADAS['0005b_hu09_trigger_descanso.sql'];
    const cadena = [
      ...CADENA_MIGRACIONES.filter((archivo) => archivo !== renumerada),
      renumerada,
    ];
    expect(verificarMigraciones(archivos, cadena)).toEqual([
      expect.stringContaining('La lista no sigue el orden de ejecución'),
    ]);
  });
});
