/**
 * HT-29 · recolecta las evidencias de SIG-234, SIG-235 y SIG-236.
 * Uso, desde backend/:  node qa/sigma/03_Evidencias/HT-29/recolectar_evidencias_HT-29.mjs
 *
 * Usa el PostgreSQL de backend/.env y solo bases desechables (sigma_ht29_*),
 * que borra al terminar. La base de desarrollo (sigma_db) solo se lee: se
 * clona para probar el camino de una base existente.
 * Escribe evidencias-HT-29.json y los logs en esta misma carpeta.
 */
import { createRequire } from 'node:module';
import { execFileSync, spawnSync } from 'node:child_process';
import { readdirSync, writeFileSync, unlinkSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const AQUI = dirname(fileURLToPath(import.meta.url));
const BACKEND = join(AQUI, '..', '..', '..', '..');
const require = createRequire(join(BACKEND, 'package.json'));
require('dotenv').config({ path: join(BACKEND, '.env'), quiet: true });
const postgres = require('postgres');

const COMMIT_ANTES = 'ca63aaaf'; // último commit antes de HT-29
const BASE_DEV = 'sigma_db';
const VACIA = 'sigma_ht29_vacia';
const EXISTENTE = 'sigma_ht29_existente';
const DUPLICADO = '0128_prueba_duplicado_ht29.sql';

const url = (db) => {
  const u = new URL(process.env.DATABASE_URL);
  u.pathname = '/' + db;
  return u.toString();
};
const conectar = (db) => postgres(url(db), { max: 1, onnotice: () => {} });

async function admin(sentencia) {
  const s = conectar('postgres');
  try {
    await s.unsafe(sentencia);
  } finally {
    await s.end();
  }
}

const esMigracion = (f) =>
  f.endsWith('.sql') && !f.endsWith('.down.sql') && !f.startsWith('seed_');

function repetidos(archivos) {
  const grupos = new Map();
  for (const f of archivos.filter(esMigracion)) {
    const m = /^(\d{4}[a-z]?)_/.exec(f);
    if (!m) continue;
    grupos.set(m[1], [...(grupos.get(m[1]) ?? []), f]);
  }
  return [...grupos].filter(([, g]) => g.length > 1).map(([prefijo, archivos]) => ({ prefijo, archivos }));
}

function correr(cmd, args, env = {}) {
  const inicio = Date.now();
  const r = spawnSync(cmd, args, {
    cwd: BACKEND,
    env: { ...process.env, ...env },
    encoding: 'utf8',
    shell: process.platform === 'win32',
  });
  return { codigo: r.status, ms: Date.now() - inicio, salida: (r.stdout ?? '') + (r.stderr ?? '') };
}

const migrar = (db) =>
  correr('npx', ['ts-node', 'scripts/run-migrations.ts'], {
    DATABASE_URL: url(db),
    DATABASE_URL_ADMIN: url(db),
  });

const lineas = (salida, re) => salida.split(/\r?\n/).filter((l) => re.test(l));

const FIRMA = [
  `select 'col '||table_name||'.'||column_name||' '||udt_name||' null='||is_nullable from information_schema.columns where table_schema='public' and table_name not like '\\_%'`,
  `select 'tabla '||tablename from pg_tables where schemaname='public' and tablename not like '\\_%'`,
  `select 'idx '||indexname||' '||regexp_replace(indexdef,'^CREATE (UNIQUE )?INDEX \\S+ ON ','') from pg_indexes where schemaname='public' and tablename not like '\\_%'`,
  `select 'con '||conrelid::regclass||' '||conname||' '||pg_get_constraintdef(oid) from pg_constraint where connamespace='public'::regnamespace and conrelid::regclass::text not like '\\_%'`,
  `select 'trg '||c.relname||' '||t.tgname from pg_trigger t join pg_class c on c.oid=t.tgrelid where not t.tgisinternal and c.relnamespace='public'::regnamespace`,
  `select 'fn '||p.proname from pg_proc p where p.pronamespace='public'::regnamespace and p.prokind='f' and not exists(select 1 from pg_depend d where d.objid=p.oid and d.deptype='e')`,
  `select 'pol '||tablename||' '||policyname from pg_policies where schemaname='public'`,
];

async function firma(db) {
  const s = conectar(db);
  try {
    const out = [];
    for (const q of FIRMA) for (const r of await s.unsafe(q)) out.push(Object.values(r)[0]);
    return new Set(out);
  } finally {
    await s.end();
  }
}

async function main() {
  const ev = { fecha: new Date().toISOString(), commit: execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: BACKEND, encoding: 'utf8' }).trim() };

  // ── SIG-234: prefijos repetidos antes y después ─────────────────────────
  const antes = execFileSync('git', ['ls-tree', '--name-only', COMMIT_ANTES, 'drizzle/'], { cwd: BACKEND, encoding: 'utf8' })
    .split('\n').filter(Boolean).map((f) => f.replace(/^drizzle\//, ''));
  const despues = readdirSync(join(BACKEND, 'drizzle'));
  const historico = readdirSync(join(BACKEND, 'drizzle', 'historico')).filter((f) => f.endsWith('.sql'));
  ev.sig234 = {
    antes: { commit: COMMIT_ANTES, migraciones: antes.filter(esMigracion).length, repetidos: repetidos(antes) },
    despues: { migraciones: despues.filter(esMigracion).length, repetidos: repetidos(despues) },
    historico,
  };

  // ── SIG-236: el check, en verde y con un duplicado forzado ──────────────
  const verde = correr('npx', ['ts-node', 'scripts/verificar-migraciones.ts']);
  writeFileSync(join(BACKEND, 'drizzle', DUPLICADO), 'SELECT 1;\n');
  let rojo;
  try {
    rojo = correr('npx', ['ts-node', 'scripts/verificar-migraciones.ts']);
  } finally {
    unlinkSync(join(BACKEND, 'drizzle', DUPLICADO));
  }
  const jestJson = join(AQUI, 'jest-ht29.json');
  const jest = correr('npx', ['jest', '--ci', '--runInBand', 'src/db/migraciones.spec.ts',
    'src/modules/monitoreo/analisis-datos-migraciones.spec.ts', '--json', `--outputFile=${jestJson}`]);
  ev.sig236 = {
    verde: { codigo: verde.codigo, salida: verde.salida.trim() },
    duplicadoForzado: { archivo: DUPLICADO, codigo: rojo.codigo, salida: rojo.salida.trim() },
    jest: { codigo: jest.codigo, resumen: lineas(jest.salida, /^Tests:|^Test Suites:/) },
  };

  // ── SIG-235: base vacía, dos corridas ───────────────────────────────────
  await admin(`DROP DATABASE IF EXISTS "${VACIA}" WITH (FORCE)`);
  await admin(`CREATE DATABASE "${VACIA}"`);
  try {
    const p1 = migrar(VACIA);
    const p2 = migrar(VACIA);
    writeFileSync(join(AQUI, 'log-base-vacia-corrida1.txt'), p1.salida);
    writeFileSync(join(AQUI, 'log-base-vacia-corrida2.txt'), p2.salida);
    const s = conectar(VACIA);
    const [{ registros }] = await s`SELECT count(*)::int AS registros FROM _manual_migrations`;
    await s.end();
    ev.sig235 = {
      corrida1: { codigo: p1.codigo, ms: p1.ms, ejecutadas: lineas(p1.salida, /^\s+✓ /).length,
        primera: lineas(p1.salida, /^▶ /)[0], ultima: lineas(p1.salida, /^▶ /).at(-1), errores: lineas(p1.salida, /^Error/) },
      corrida2: { codigo: p2.codigo, ejecutadas: lineas(p2.salida, /^▶ /).length, yaAplicadas: lineas(p2.salida, /ya aplicada/).length },
      registros,
    };

    // ── Base existente: clon de la base de desarrollo ─────────────────────
    await admin(`DROP DATABASE IF EXISTS "${EXISTENTE}" WITH (FORCE)`);
    await admin(`CREATE DATABASE "${EXISTENTE}" TEMPLATE "${BASE_DEV}" STRATEGY FILE_COPY`);
    const viejos = Object.keys(JSON.parse(execFileSync('node', ['-e',
      "require('ts-node').register({transpileOnly:true});console.log(JSON.stringify(require('./src/db/migraciones.ts').RENOMBRADAS))"],
      { cwd: BACKEND, encoding: 'utf8' })));
    const contar = async () => {
      const c = conectar(EXISTENTE);
      const [r] = await c`SELECT count(*)::int AS total, count(*) FILTER (WHERE filename = ANY(${viejos}))::int AS viejos FROM _manual_migrations`;
      await c.end();
      return r;
    };
    const previo = await contar();
    const pe = migrar(EXISTENTE);
    writeFileSync(join(AQUI, 'log-base-existente.txt'), pe.salida);
    const posterior = await contar();
    ev.existente = {
      origen: `clon de ${BASE_DEV}`, codigo: pe.codigo, antes: previo, despues: posterior,
      traslado: lineas(pe.salida, /^◆ HT-29/)[0] ?? null,
      ejecutadas: lineas(pe.salida, /^▶ /).map((l) => l.replace(/^▶ | \(.*$/g, '')),
    };

    // ── Esquema de la base vacía frente a la de desarrollo ────────────────
    const fv = await firma(VACIA);
    const fd = await firma(EXISTENTE); // dev ya al día con lo pendiente
    const solo = (a, b) => [...a].filter((x) => !b.has(x)).sort();
    const tipo = (xs) => xs.reduce((m, x) => ((m[x.split(' ')[0]] = (m[x.split(' ')[0]] ?? 0) + 1), m), {});
    const soloDev = solo(fd, fv);
    const soloVacia = solo(fv, fd);
    ev.esquema = {
      comparada: `${VACIA} frente a ${BASE_DEV} migrada`,
      objetosVacia: fv.size, objetosDev: fd.size,
      soloEnDev: tipo(soloDev), soloEnVacia: tipo(soloVacia),
    };
    writeFileSync(join(AQUI, 'diferencias-esquema.txt'),
      ['### Solo en la base de desarrollo', ...soloDev, '', '### Solo en la base creada desde cero', ...soloVacia].join('\n') + '\n');
  } finally {
    await admin(`DROP DATABASE IF EXISTS "${VACIA}" WITH (FORCE)`);
    await admin(`DROP DATABASE IF EXISTS "${EXISTENTE}" WITH (FORCE)`);
  }

  writeFileSync(join(AQUI, 'evidencias-HT-29.json'), JSON.stringify(ev, null, 2) + '\n');
  console.log(JSON.stringify({ sig234: ev.sig234.despues.repetidos.length, sig235: ev.sig235.corrida1, existente: ev.existente, esquema: ev.esquema, jest: ev.sig236.jest }, null, 2));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
