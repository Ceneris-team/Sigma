/**
 * HU-34 · recolecta las evidencias de SIG-298, SIG-299 y SIG-300.
 * Uso, desde backend/:  node qa/sigma/03_Evidencias/HU-34/recolectar_evidencias_HU-34.mjs
 *
 * La base de desarrollo (sigma_db) solo se lee: se clona en sigma_hu34_clon,
 * donde se revierte 0130 para volver al estado de la copia de CV, se aplica de
 * nuevo, se repite (idempotencia) y se revierte otra vez. El clon se borra al
 * terminar. Escribe evidencias-HU-34.json, jest-hu34.json y log-*.txt aquí.
 */
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { readFileSync, readdirSync, writeFileSync, statSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const AQUI = dirname(fileURLToPath(import.meta.url));
const BACKEND = join(AQUI, '..', '..', '..', '..');
const RAIZ = join(BACKEND, '..');
const require = createRequire(join(BACKEND, 'package.json'));
require('dotenv').config({ path: join(BACKEND, '.env'), quiet: true });
const postgres = require('postgres');

const BASE_DEV = 'sigma_db';
const CLON = 'sigma_hu34_clon';
const M0130 = '0130_migrar_gases_cv_a_minsur.sql';
const TABLAS = [
  'gas_importaciones', 'gas_lecturas', 'gas_lectura_fuentes', 'gas_archivos_originales', 'gas_umbrales',
  'gas_detectores', 'gas_registro_seguridad', 'gas_justificaciones', 'gas_alarma_justificaciones', 'gas_analisis_ia',
];

const host = new URL(process.env.DATABASE_URL).hostname;
if (!['localhost', '127.0.0.1'].includes(host)) throw new Error('Solo corre contra el PostgreSQL local.');

const url = (db) => {
  const u = new URL(process.env.DATABASE_URL);
  u.pathname = '/' + db;
  return u.toString();
};
const avisos = [];
const conectar = (db) => postgres(url(db), { max: 1, onnotice: (n) => avisos.push(n.message) });

async function admin(sentencia) {
  const s = conectar('postgres');
  try {
    await s.unsafe(sentencia);
  } finally {
    await s.end();
  }
}

function correr(cmd, args, env = {}) {
  const inicio = Date.now();
  const r = spawnSync(cmd, args, {
    cwd: BACKEND, env: { ...process.env, ...env }, encoding: 'utf8', shell: process.platform === 'win32',
    maxBuffer: 64 * 1024 * 1024,
  });
  return { codigo: r.status, ms: Date.now() - inicio, salida: (r.stdout ?? '') + (r.stderr ?? '') };
}

async function conteos(s) {
  const out = {};
  for (const t of TABLAS) {
    const filas = t === 'gas_lectura_fuentes'
      ? await s.unsafe(`SELECT p.codigo, count(*)::int n FROM gas_lectura_fuentes f JOIN gas_lecturas l ON l.id = f.lectura_id
                         JOIN programas p ON p.id = l.programa_id WHERE p.codigo IN ('CV','MINSUR') GROUP BY 1`)
      : await s.unsafe(`SELECT p.codigo, count(*)::int n FROM ${t} x JOIN programas p ON p.id = x.programa_id
                         WHERE p.codigo IN ('CV','MINSUR') GROUP BY 1`);
    out[t] = { CV: 0, MINSUR: 0 };
    for (const f of filas) out[t][f.codigo] = f.n;
  }
  return out;
}

function buscar(dir, re, filtro) {
  const hallados = [];
  const recorrer = (d) => {
    for (const n of readdirSync(d)) {
      if (['node_modules', '.next', 'dist', '.git'].includes(n)) continue;
      const p = join(d, n);
      if (statSync(p).isDirectory()) recorrer(p);
      else if (filtro(p)) {
        readFileSync(p, 'utf8').split(/\r?\n/).forEach((l, i) => {
          if (re.test(l)) hallados.push(`${relative(RAIZ, p).replaceAll('\\', '/')}:${i + 1}`);
        });
      }
    }
  };
  recorrer(dir);
  return hallados;
}

async function main() {
  const ev = { fecha: new Date().toISOString(), commit: correr('git', ['rev-parse', '--short', 'HEAD']).salida.trim() };

  // ── SIG-298 / SIG-300: lo que el código ya no hace ──────────────────────
  const esTs = (p) => /\.(ts|tsx)$/.test(p) && !/\.spec\.ts$/.test(p);
  ev.estatico = {
    comparaMinsurEnBackend: buscar(join(BACKEND, 'src'), /===\s*'MINSUR'|codigo\.toUpperCase\(\)\s*===/, esTs),
    soloDemoEnFrontend: buscar(join(RAIZ, 'frontend'), /soloDemo/, (p) => /\.(ts|tsx|js|jsx)$/.test(p)),
    soloDemoEnScripts: buscar(join(BACKEND, 'scripts'), /módulos marcados `soloDemo`/, (p) => p.endsWith('.ts')),
  };

  // ── SIG-299: la migración sobre un clon ────────────────────────────────
  await admin(`DROP DATABASE IF EXISTS "${CLON}" WITH (FORCE)`);
  await admin(`CREATE DATABASE "${CLON}" TEMPLATE "${BASE_DEV}" STRATEGY FILE_COPY`);
  const s = conectar(CLON);
  try {
    const down = readFileSync(join(BACKEND, 'drizzle', M0130.replace('.sql', '.down.sql')), 'utf8');
    await s.unsafe(down);
    await s.unsafe(`DELETE FROM _manual_migrations WHERE filename = '${M0130}'`);
    const antes = await conteos(s);

    const r1 = correr('npx', ['ts-node', 'scripts/run-migrations.ts'], { DATABASE_URL: url(CLON), DATABASE_URL_ADMIN: url(CLON) });
    writeFileSync(join(AQUI, 'log-migracion-corrida1.txt'), r1.salida);
    const despues = await conteos(s);
    const traza = await s.unsafe(`SELECT tabla, accion, count(*)::int n FROM gas_migracion_espacio GROUP BY 1, 2 ORDER BY 1, 2`);
    const cruces = await s.unsafe(`SELECT count(*)::int n FROM gas_lectura_fuentes f JOIN gas_lecturas l ON l.id = f.lectura_id
                                    JOIN gas_importaciones i ON i.id = f.importacion_id WHERE l.programa_id <> i.programa_id`);
    const tenants = await s.unsafe(`SELECT count(*)::int n FROM gas_lecturas l JOIN programas p ON p.id = l.programa_id
                                     WHERE p.codigo = 'MINSUR' AND l.tenant_id <> p.id`);
    const rls = await s.unsafe(`SELECT c.relrowsecurity rls, array_agg(p.policyname ORDER BY p.policyname) politicas
                                 FROM pg_class c LEFT JOIN pg_policies p ON p.tablename = c.relname
                                 WHERE c.relname = 'gas_migracion_espacio' GROUP BY 1`);
    const programas = await s.unsafe(`SELECT p.codigo, p.norma_gases,
        COALESCE((SELECT array_agg(modulo_clave ORDER BY modulo_clave) FROM programa_modulos m WHERE m.programa_id = p.id AND m.activo), '{}') modulos
        FROM programas p WHERE p.codigo IN ('CV','MINSUR') ORDER BY 1`);

    const r2 = correr('npx', ['ts-node', 'scripts/run-migrations.ts'], { DATABASE_URL: url(CLON), DATABASE_URL_ADMIN: url(CLON) });
    writeFileSync(join(AQUI, 'log-migracion-corrida2.txt'), r2.salida);
    avisos.length = 0;
    const bloques = readFileSync(join(BACKEND, 'drizzle', M0130), 'utf8').split(/-->\s*statement-breakpoint\s*/i);
    await s.unsafe(bloques[bloques.length - 1]);
    const segundaPasada = avisos.filter((a) => a.startsWith('HU-34'));
    const tras2 = await conteos(s);

    await s.unsafe(down);
    const revertido = await conteos(s);

    ev.migracion = {
      origen: `clon de ${BASE_DEV}`,
      corrida1: { codigo: r1.codigo, ms: r1.ms, aviso: (r1.salida.match(/HU-34: lote[^'\n]*/) ?? [''])[0] },
      corrida2: { codigo: r2.codigo, yaAplicada: r2.salida.includes(`${M0130} (ya aplicada)`) },
      segundaPasada, antes, despues, tras2, revertido,
      reversionIgualAntes: JSON.stringify(revertido) === JSON.stringify(antes),
      segundaIgual: JSON.stringify(tras2) === JSON.stringify(despues),
      traza, fuentesCruzadas: cruces[0].n, lecturasConTenantAjeno: tenants[0].n, rls: rls[0], programas,
    };
  } finally {
    await s.end();
    await admin(`DROP DATABASE IF EXISTS "${CLON}" WITH (FORCE)`);
  }

  // ── Pruebas automatizadas ──────────────────────────────────────────────
  const jest = correr('npx', ['jest', '--runInBand', '--json', `--outputFile=${join(AQUI, 'jest-hu34.json')}`,
    'src/modules/monitoreo/normas-gases.spec.ts', 'src/modules/monitoreo/qa-cp-importacion.spec.ts',
    'src/modules/monitoreo/qa-hu16-limites.spec.ts', 'src/modules/monitoreo/detectores.spec.ts',
    'src/modules/configuracion-espacio']);
  ev.jest = { codigo: jest.codigo, ms: jest.ms };
  const verif = correr('npm', ['run', 'db:verificar-migraciones']);
  ev.verificarMigraciones = { codigo: verif.codigo, linea: verif.salida.split(/\r?\n/).find((l) => l.startsWith('Migraciones')) ?? '' };

  writeFileSync(join(AQUI, 'evidencias-HU-34.json'), JSON.stringify(ev, null, 2));
  console.log('Evidencias en', relative(BACKEND, AQUI));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
