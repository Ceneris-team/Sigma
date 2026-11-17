/**
 * HT-92 · las migraciones 0074–0086 de "Análisis de gases" en el proceso
 * oficial.
 *
 * El proceso oficial es `npm run db:migrate` (`scripts/run-migrations.ts`):
 * aplica la lista `MIGRATION_FILES` en orden y anota cada archivo en
 * `_manual_migrations`. El journal de drizzle-kit se dejó de usar en 0008 para
 * todo el proyecto, así que "estar en el proceso" es estar en esa lista.
 *
 * - Sin base: comprueba que las trece estén en la lista, una vez y en orden.
 * - Con una base local: las ejecuta dos veces seguidas dentro de una
 *   transacción que se deshace al final. Si alguna no fuera idempotente, la
 *   segunda pasada fallaría. No deja cambios.
 */
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { config } from 'dotenv';
import postgres from 'postgres';

// Como los demás specs con base: sin esto la idempotencia se omitía sin aviso.
config({ quiet: true });

const RAIZ = join(__dirname, '..', '..', '..');
const DRIZZLE = join(RAIZ, 'drizzle');
const ESPERADAS = Array.from({ length: 13 }, (_, i) =>
  String(74 + i).padStart(4, '0'),
);

function listaOficial(): string[] {
  const fuente = readFileSync(
    join(RAIZ, 'scripts', 'run-migrations.ts'),
    'utf8',
  );
  const inicio = fuente.indexOf('const MIGRATION_FILES');
  const bloque = fuente.slice(inicio, fuente.indexOf('];', inicio));
  return [...bloque.matchAll(/'([^']+\.sql)'/g)].map((m) => m[1]);
}

/** El mismo corte en bloques que usa `run-migrations.ts`. */
function bloques(archivo: string): string[] {
  return readFileSync(join(DRIZZLE, archivo), 'utf8')
    .split(/-->\s*statement-breakpoint\s*/i)
    .map((s) => s.replace(/--.*$/gm, '').trim())
    .filter(Boolean);
}

const lista = listaOficial();
const delRango = lista.filter((f) => ESPERADAS.includes(f.slice(0, 4)));

describe('HT-92 · migraciones 0074–0086 en el proceso oficial', () => {
  it('las trece están en MIGRATION_FILES, una vez cada una y en orden', () => {
    expect(delRango.map((f) => f.slice(0, 4))).toEqual(ESPERADAS);
    const posiciones = delRango.map((f) => lista.indexOf(f));
    expect(posiciones).toEqual([...posiciones].sort((a, b) => a - b));
  });

  it('cada archivo de la lista existe en drizzle/', () => {
    const enDisco = new Set(readdirSync(DRIZZLE));
    expect(delRango.filter((f) => !enDisco.has(f))).toEqual([]);
  });
});

const url = process.env.DATABASE_URL;
const esLocal =
  !!url && ['localhost', '127.0.0.1', '[::1]'].includes(new URL(url).hostname);
const describeLocal = esLocal ? describe : describe.skip;

describeLocal('HT-92 · las migraciones 0074–0086 son idempotentes', () => {
  let sql: postgres.Sql;
  beforeAll(() => {
    sql = postgres(url!, { max: 1, onnotice: () => {} });
  });
  afterAll(async () => {
    await sql.end();
  });

  it('aplicarlas dos veces seguidas no falla (y se deshace)', async () => {
    const DESHACER = new Error('deshacer');
    const aplicadas: string[] = [];
    await expect(
      sql.begin(async (tx) => {
        for (const pasada of [1, 2])
          for (const archivo of delRango) {
            for (const bloque of bloques(archivo)) await tx.unsafe(bloque);
            aplicadas.push(`${pasada}:${archivo}`);
          }
        throw DESHACER;
      }),
    ).rejects.toBe(DESHACER);
    expect(aplicadas).toHaveLength(delRango.length * 2);
  });
});
