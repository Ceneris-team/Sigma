import { readdirSync } from 'fs';
import { join } from 'path';
import {
  CADENA_MIGRACIONES,
  MIGRACIONES_BASE,
  RENOMBRADAS,
  descripcionMigracion,
  esMigracion,
  prefijoMigracion,
  renombradasSinRegistrar,
  verificarMigraciones,
} from './migraciones';

/** HT-29: numeración única y orden determinista de backend/drizzle. */
describe('HT-29 numeración de migraciones', () => {
  const archivos = readdirSync(join(__dirname, '..', '..', 'drizzle'));

  it('el directorio real no tiene prefijos repetidos y coincide con la lista', () => {
    expect(verificarMigraciones(archivos)).toEqual([]);
  });

  it('la cadena empieza por el esquema base y sigue el orden alfabético', () => {
    expect(CADENA_MIGRACIONES.slice(0, MIGRACIONES_BASE.length)).toEqual(
      MIGRACIONES_BASE,
    );
    expect([...CADENA_MIGRACIONES].sort()).toEqual([...CADENA_MIGRACIONES]);
  });

  it('cada renombrada existe con su nombre nuevo y ya no con el anterior', () => {
    for (const [anterior, actual] of Object.entries(RENOMBRADAS)) {
      expect(archivos).toContain(actual);
      expect(archivos).not.toContain(anterior);
      expect(descripcionMigracion(anterior)).toBe(descripcionMigracion(actual));
      // Las de HT-29 conservan el número y suman la letra b.
      if (/^\d{4}b_/.test(actual))
        expect(prefijoMigracion(anterior)).toBe(actual.slice(0, 4));
    }
  });

  it('SS-33: cada migración de la cadena tiene una descripción única', () => {
    const d = CADENA_MIGRACIONES.map(descripcionMigracion);
    expect(d.filter((x, i) => d.indexOf(x) !== i)).toEqual([]);
  });

  it('SS-33 (DEF-23): detecta un registro renumerado sin pasar por RENOMBRADAS', () => {
    expect(
      renombradasSinRegistrar(
        ['0001_a.sql', '0007_b.sql', '0003_viejo_sin_equivalente.sql'],
        ['0001_a.sql', '0009_b.sql'],
        {},
      ),
    ).toEqual([{ registro: '0007_b.sql', actual: '0009_b.sql' }]);
    // Los nombres anteriores registrados en RENOMBRADAS no se reportan.
    expect(
      renombradasSinRegistrar(['0007_b.sql'], ['0009_b.sql'], {
        '0007_b.sql': '0009_b.sql',
      }),
    ).toEqual([]);
  });

  it('SS-33 (DEF-23): con la tabla actual, ningún nombre anterior queda sin registrar', () => {
    expect(
      renombradasSinRegistrar([
        ...Object.keys(RENOMBRADAS),
        '0122_versiones_agente_ficha.sql',
        '0129_editor_agentes.sql',
      ]),
    ).toEqual([]);
  });

  it('falla si se agrega una migración con un número ya usado', () => {
    const nueva = '0128_otra_cosa.sql';
    const errores = verificarMigraciones(
      [...archivos, nueva],
      [...CADENA_MIGRACIONES, nueva].sort(),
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

  it('rechaza un prefijo con letra que no sea de los renombrados', () => {
    const nueva = '0128b_parche.sql';
    const errores = verificarMigraciones(
      [...archivos, nueva],
      [...CADENA_MIGRACIONES, nueva].sort(),
    );
    expect(errores).toEqual([
      '0128b_parche.sql: los prefijos con letra son solo de los archivos renombrados en HT-29; usa un número nuevo.',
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
      'La lista no sigue el orden alfabético desde 0002_b.sql (se esperaba 0001_a.sql).',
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

  it('con los nombres de antes de HT-29 detecta los prefijos repetidos', () => {
    const deHt29 = Object.entries(RENOMBRADAS).filter(([, actual]) =>
      /^\d{4}b_/.test(actual),
    );
    const antes = archivos.map(
      (a) => deHt29.find(([, actual]) => actual === a)?.[0] ?? a,
    );
    const repetidos = verificarMigraciones(
      antes,
      antes.filter(esMigracion).sort(),
    ).filter((e) => e.startsWith('Prefijo'));
    // Los 14 pares que quedaban tras sacar a historico/ los no ejecutados.
    expect(repetidos).toHaveLength(14);
  });

  it('SS-33 (DEF-24): rechaza una migración con la extensión en mayúsculas', () => {
    for (const archivo of [
      '0146_repetida.SQL',
      '0199_nueva.Sql',
      '0199_x.DOWN.SQL',
    ]) {
      expect(verificarMigraciones([...archivos, archivo])).toEqual([
        `${archivo}: la extensión debe ser .sql en minúsculas; así db:migrate nunca la ejecutaría.`,
      ]);
    }
  });
});
