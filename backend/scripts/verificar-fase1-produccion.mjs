/**
 * Precondición de la Fase 3, tarea 6 (baja del entorno demo): ¿está la Fase 1
 * viva EN PRODUCCIÓN? Antes de la Fase 1, `es_demo` era el único aislamiento
 * real entre clientes; quitarlo sin tenancy estricta deja a SM, CV y Minsur
 * compartiendo filas. SOLO LECTURA: un SELECT tras otro y peticiones GET al
 * backend local. Se corre EN EL SERVIDOR, desde /var/www/sigma/backend:
 *
 *   node scripts/verificar-fase1-produccion.mjs
 *
 * Comprueba las tres condiciones:
 *   1. TENANCY_ESTRICTA activa (en el .env; mira también el entorno de pm2,
 *      que es el que manda: `pm2 env <id de sigma-backend> | grep TENANCY`).
 *   2. Un usuario de CV no recibe ni una fila de SM en /proyectos, /personal,
 *      /equipos, /monitoreo/agentes y /clientes. Para preguntar como él firma
 *      un token de 2 minutos con el JWT_SECRET del .env (no hace falta su
 *      contraseña ni queda ninguna sesión abierta).
 *   3. Las migraciones de la Fase 1 aplicadas (tabla `_manual_migrations`) y
 *      sus efectos presentes en el esquema.
 *
 * Variables opcionales:
 *   VERIFICAR_API_URL     backend al que preguntar (por defecto http://127.0.0.1:3000,
 *                         el puerto de producción; en local es el 3001)
 *   VERIFICAR_USUARIO_CV  email del usuario de CV a usar (por defecto, uno activo cualquiera)
 *
 * Sale con código 1 si alguna condición falla.
 */
import 'dotenv/config';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import pg from 'pg';
import jwt from 'jsonwebtoken';

const API = (process.env.VERIFICAR_API_URL ?? 'http://127.0.0.1:3000').replace(/\/$/, '');
const AQUI = dirname(fileURLToPath(import.meta.url));

/** Migraciones de la Fase 1 (tenancy y rol por programa). */
const MIGRACIONES_FASE1 = [
  '0073_programas_demo_tenancy.sql',
  '0087_tenancy_backfill_catalogos.sql',
  '0088_agentes_clave.sql',
  '0089_agentes_copia_cerro_verde.sql',
  '0090_usuario_programa_rol.sql',
  '0091_usuarios_permisos_version.sql',
];

/** Lo que cada endpoint devuelve y cómo saber si una fila es de SM. `$1` = id de SM. */
const ENDPOINTS = [
  { ruta: '/proyectos', tabla: 'proyectos', deSM: 'programa_id = $1', sinDueno: 'programa_id IS NULL' },
  {
    ruta: '/personal',
    tabla: 'personal',
    // En personal el null histórico ES de San Martín (ver muro-programa.ts).
    deSM: 'coalesce(programa_origen_id, $1) = $1',
    sinDueno: 'FALSE',
  },
  { ruta: '/equipos', tabla: 'equipos', deSM: 'programa_id = $1', sinDueno: 'programa_id IS NULL' },
  { ruta: '/monitoreo/agentes', tabla: 'agentes_monitoreo', deSM: 'programa_id = $1', sinDueno: 'programa_id IS NULL' },
  { ruta: '/clientes', tabla: 'clientes', deSM: 'programa_id = $1', sinDueno: 'programa_id IS NULL' },
];

const resultado = { ok: true };
const fallo = (msg) => {
  resultado.ok = false;
  console.log(`  ✗ ${msg}`);
};
const bien = (msg) => console.log(`  ✓ ${msg}`);

function idsDe(cuerpo) {
  const lista = Array.isArray(cuerpo)
    ? cuerpo
    : (cuerpo?.data ?? cuerpo?.items ?? cuerpo?.rows ?? cuerpo?.resultados ?? []);
  return Array.isArray(lista) ? lista.map((x) => x?.id).filter((id) => typeof id === 'string') : [];
}

const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
await db.connect();
const q = async (texto, valores = []) => (await db.query(texto, valores)).rows;

try {
  console.log('\n1. TENANCY_ESTRICTA');
  const bandera = (process.env.TENANCY_ESTRICTA ?? '').trim().toLowerCase();
  if (bandera === 'true') bien('TENANCY_ESTRICTA=true en el .env');
  else fallo(`TENANCY_ESTRICTA=${process.env.TENANCY_ESTRICTA ?? '(sin definir)'} en el .env`);
  console.log('    (confírmalo en el proceso vivo: pm2 env <id de sigma-backend> | grep TENANCY)');

  console.log('\n3. Migraciones de la Fase 1');
  const [{ existe }] = await q(`SELECT to_regclass('_manual_migrations') IS NOT NULL AS existe`);
  const aplicadas = new Set(existe ? (await q('SELECT filename FROM _manual_migrations')).map((r) => r.filename) : []);
  for (const m of MIGRACIONES_FASE1) (aplicadas.has(m) ? bien : fallo)(`${m}${aplicadas.has(m) ? '' : ' NO aplicada'}`);
  // HT-29: la lista ordenada vive en src/db/migraciones.ts (sin RENOMBRADAS).
  const fuente = readFileSync(join(AQUI, '..', 'src', 'db', 'migraciones.ts'), 'utf8');
  const listado = fuente.slice(fuente.indexOf('export const MIGRACIONES_BASE'), fuente.indexOf('export const CADENA_MIGRACIONES'));
  const todas = [...listado.matchAll(/^\s*'(\d{4}[a-z]?_[^']+\.sql)'/gm)].map((m) => m[1]);
  const pendientes = todas.filter((m) => !aplicadas.has(m));
  console.log(`    Pendientes de todo el listado (${pendientes.length}): ${pendientes.join(', ') || 'ninguna'}`);

  const esquema = [
    ['tabla usuario_programa_rol (0090)', `SELECT to_regclass('usuario_programa_rol') IS NOT NULL AS ok`],
    [
      'columna usuarios.permisos_version (0091)',
      `SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='usuarios' AND column_name='permisos_version') AS ok`,
    ],
    [
      'columna agentes_monitoreo.clave (0088)',
      `SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name='agentes_monitoreo' AND column_name='clave') AS ok`,
    ],
  ];
  for (const [et, sql] of esquema) {
    const [{ ok }] = await q(sql);
    (ok ? bien : fallo)(`${et}${ok ? '' : ': falta'}`);
  }
  for (const t of ['agentes_monitoreo', 'catalogo_opciones', 'tipos_equipo', 'clientes', 'sedes_mineras', 'equipos']) {
    const [{ hay }] = await q(
      `SELECT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name=$1 AND column_name='programa_id') AS hay`,
      [t],
    );
    if (!hay) {
      fallo(`${t}.programa_id no existe (0073)`);
      continue;
    }
    const [{ n }] = await q(`SELECT count(*)::int AS n FROM ${t} WHERE programa_id IS NULL`);
    (n === 0 ? bien : fallo)(`${t}: ${n} filas sin programa dueño${n ? ' (0087 debía dejarlas en 0)' : ''}`);
  }

  console.log('\n2. Un usuario de CV no ve filas de SM');
  const programas = await q(`SELECT id, codigo FROM programas WHERE codigo IN ('SM', 'CV')`);
  const sm = programas.find((p) => p.codigo === 'SM');
  const cv = programas.find((p) => p.codigo === 'CV');
  if (!sm || !cv) throw new Error('No encuentro los programas SM y CV.');

  const email = process.env.VERIFICAR_USUARIO_CV;
  const [u] = await q(
    `SELECT u.id, u.email, u.permisos_version, r.id AS rol_id, r.nombre AS rol
       FROM usuarios u JOIN roles r ON r.id = u.rol_id
      WHERE u.programa_id = $1 AND u.activo AND r.nombre <> 'owner' ${email ? 'AND u.email = $2' : ''}
      ORDER BY (r.nombre = 'administrador') DESC, u.email LIMIT 1`,
    email ? [cv.id, email] : [cv.id],
  );
  if (!u) throw new Error('No hay ningún usuario activo de CV con el que preguntar.');
  const permisos = (
    await q(
      `SELECT p.modulo || ':' || p.accion AS p FROM roles_permisos rp JOIN permisos p ON p.id = rp.permiso_id WHERE rp.rol_id = $1`,
      [u.rol_id],
    )
  ).map((r) => r.p);
  const token = jwt.sign(
    {
      sub: u.id,
      email: u.email,
      rolNombre: u.rol,
      rolId: u.rol_id,
      permisos,
      programaId: cv.id,
      programaCodigo: 'CV',
      permisosVersion: u.permisos_version ?? undefined,
    },
    process.env.JWT_SECRET,
    { expiresIn: '2m' },
  );
  console.log(`    Preguntando como ${u.email} (${u.rol}) a ${API}`);

  for (const e of ENDPOINTS) {
    let res;
    try {
      res = await fetch(API + e.ruta, { headers: { Cookie: `sigma_token=${token}` } });
    } catch (err) {
      fallo(`${e.ruta}: backend inalcanzable (${err.message}). ¿VERIFICAR_API_URL?`);
      continue;
    }
    if (!res.ok) {
      const cuerpo = await res.json().catch(() => ({}));
      if (res.status === 403 && Array.isArray(cuerpo.moduloInactivo)) {
        // Fase 3: el módulo está apagado en CV, así que no puede devolver nada de nadie.
        bien(`${e.ruta}: 403, módulo ${cuerpo.moduloInactivo.join('/')} apagado en CV (no devuelve filas)`);
        continue;
      }
      fallo(`${e.ruta}: HTTP ${res.status}. Repite con VERIFICAR_USUARIO_CV=<un usuario con permiso de lectura>`);
      continue;
    }
    const ids = idsDe(await res.json());
    if (!ids.length) {
      console.log(`  · ${e.ruta}: 0 filas (no prueba nada; mira que CV tenga datos de este tipo)`);
      continue;
    }
    const [{ desm, sindueno }] = await q(
      `SELECT count(*) FILTER (WHERE ${e.deSM})::int AS desm, count(*) FILTER (WHERE ${e.sinDueno})::int AS sindueno
         FROM ${e.tabla} WHERE id = ANY($2::uuid[])`,
      [sm.id, ids],
    );
    if (desm === 0 && sindueno === 0) bien(`${e.ruta}: ${ids.length} filas, ninguna de SM`);
    else fallo(`${e.ruta}: ${ids.length} filas, ${desm} de SM y ${sindueno} sin programa dueño`);
  }
} catch (err) {
  fallo(err.message);
} finally {
  await db.end();
}

console.log(
  resultado.ok
    ? '\nFase 1 verificada: se puede retirar el entorno demo (Fase 3, tarea 6).\n'
    : '\nFase 1 NO verificada: la tarea 6 queda sin hacer.\n',
);
process.exit(resultado.ok ? 0 : 1);
