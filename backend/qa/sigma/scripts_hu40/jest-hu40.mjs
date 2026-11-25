import { randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import postgres from 'postgres';
import { config } from 'dotenv';

// QA SIG-657: copia de scripts/qa-hu40.mjs que corre las 4 suites unitarias y la integrada en una sola
// ejecución de Jest con salida JSON y HTML en QA_HU40_SALIDA (fuera de backend/).
const raiz = resolve(dirname(fileURLToPath(import.meta.url)), '..', '..', '..');
const SALIDA = process.env.QA_HU40_SALIDA;
if (!SALIDA) throw new Error('Falta QA_HU40_SALIDA.');
config({ path: resolve(raiz, '.env'), quiet: true });
// Con QA_HU40_SIN_SMTP=1 no se pasan SMTP_* a Jest: notificaciones.spec.ts depende de que no estén (OBS de SIG-656).
if (process.env.QA_HU40_SIN_SMTP === '1') for (const k of ['SMTP_HOST', 'SMTP_PORT', 'SMTP_USER', 'SMTP_PASS']) delete process.env[k];
const origen = new URL(process.env.DATABASE_URL ?? '');
if (!['localhost', '127.0.0.1', '[::1]'].includes(origen.hostname)) {
  throw new Error(
    'HU-40: se requiere PostgreSQL local; no se usa una base remota.',
  );
}
const nombre = 'sigma_hu40_test';
const sufijo = randomBytes(6).toString('hex');
const rol = 'sigma_hu40_qa_' + sufijo;
const clave = randomBytes(32).toString('hex');
const adminUrl = new URL(origen);
adminUrl.pathname = '/postgres';
const admin = postgres(adminUrl.toString(), {
  max: 1,
  connect_timeout: 5,
  onnotice: () => {},
});
let creada = false;
let conexion;
let rolCreado = false;
function ejecutar(args, env) {
  const silencioso = args[0].includes('drizzle-kit');
  const r = spawnSync(process.execPath, args, {
    cwd: raiz,
    env: { ...process.env, ...env },
    stdio: silencioso ? 'pipe' : 'inherit',
    encoding: 'utf8',
    maxBuffer: 16 * 1024 * 1024,
  });
  if (silencioso && r.status !== 0)
    console.error(
      String(r.stderr || r.stdout)
        .split('\n')
        .slice(-30)
        .join('\n'),
    );
  if (silencioso && r.status === 0) console.log('Esquema de prueba creado.');
  if (r.error) throw r.error;
  if (r.status !== 0)
    throw new Error(
      'HU-40: una preparación o prueba falló (código ' + r.status + ').',
    );
}
try {
  const existentes =
    await admin`SELECT 1 FROM pg_database WHERE datname = ${nombre}`;
  if (existentes.length)
    throw new Error(
      'HU-40: sigma_hu40_test ya existe. No se modifica ni se elimina una base anterior.',
    );
  await admin.unsafe('CREATE DATABASE "' + nombre + '"');
  creada = true;
  const testUrl = new URL(origen);
  testUrl.hostname = '127.0.0.1';
  testUrl.pathname = '/' + nombre;
  const entorno = { DATABASE_URL: testUrl.toString(), NODE_ENV: 'test' };
  console.log(
    'HU-40: preparando únicamente la base desechable sigma_hu40_test.',
  );
  ejecutar(['node_modules/drizzle-kit/bin.cjs', 'push', '--force'], entorno);
  ejecutar(
    ['node_modules/ts-node/dist/bin.js', 'scripts/ci-preparar-base.ts'],
    entorno,
  );
  conexion = postgres(testUrl.toString(), { max: 1, onnotice: () => {} });
  for (const archivo of [
    '0127_rls_tenant.sql',
    '0128_rol_aplicacion_rls.sql',
    '0142_notificaciones_organizacion.sql',
    '0146_lmp_excedencias.sql',
  ]) {
    await conexion.unsafe(
      readFileSync(resolve(raiz, 'drizzle', archivo), 'utf8'),
    );
  }
  await admin.unsafe(
    'CREATE ROLE "' + rol + '" LOGIN INHERIT PASSWORD ' + "'" + clave + "'",
  );
  rolCreado = true;
  await admin.unsafe('GRANT sigma_app TO "' + rol + '"');
  const appUrl = new URL(testUrl);
  appUrl.username = rol;
  appUrl.password = clave;
  ejecutar(
    [
      'node_modules/jest/bin/jest.js',
      '--runInBand',
      '--runTestsByPath',
      'src/modules/notificaciones-organizacion/notificaciones.spec.ts',
      'src/modules/push-notifications/push-notifications.service.spec.ts',
      'src/modules/roles-tenant/rol-tenant-permisos.guard.spec.ts',
      'src/modules/auth/endpoints-publicos.spec.ts',
      'src/modules/notificaciones-organizacion/notificaciones.integration.spec.ts',
      '--json',
      '--outputFile=' + SALIDA + '/Jest_HU-40.json',
    ],
    {
      ...entorno,
      HU40_TEST_ADMIN_URL: testUrl.toString(),
      HU40_TEST_APP_URL: appUrl.toString(),
      JEST_HTML_REPORTER_OUTPUT_PATH: SALIDA + '/Jest_HU-40.html',
      JEST_HTML_REPORTER_PAGE_TITLE: 'HU-40 · Notificaciones de la organización (SIG-657)',
    },
  );
} finally {
  await conexion?.end();
  try {
    // El nombre es fijo y solo se elimina si esta ejecución creó la base.
    if (creada) await admin.unsafe('DROP DATABASE "' + nombre + '"');
  } finally {
    try {
      if (rolCreado) await admin.unsafe('DROP ROLE "' + rol + '"');
    } finally {
      await admin.end();
    }
  }
}
