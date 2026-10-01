/**
 * Verifica el aislamiento entre programas contra el API (Fase 1).
 *
 * Firma un token por cada usuario real no-demo con el `JWT_SECRET` del .env y
 * cuenta cuántas filas devuelve cada endpoint del criterio de aceptación. Hace
 * una segunda pasada con el owner, que no tiene programa propio y cuyo
 * contexto sale solo de la cabecera `X-Programa`: ahí se comprueba que sin
 * cabecera no devuelve NADA (fallar cerrado).
 *
 * Solo hace GET; no escribe nada ni en la base ni por el API.
 *
 * Uso:
 *   node scripts/verificar-tenancy-fase1.mjs
 *   PROBE_API=http://otra-maquina:3001 node scripts/verificar-tenancy-fase1.mjs
 *
 * Qué esperar con TENANCY_ESTRICTA=true:
 *   · cada programa ve solo lo suyo y las columnas no coinciden;
 *   · el owner ve el programa de su cabecera y CEROS sin cabecera;
 *   · `/personal` no cambia: tiene su propio muro por `programa_origen_id`;
 *   · `/catalogos/*` da 0 en SM a propósito (las 248 opciones son de las
 *     fichas de Cerro Verde, ver 0087).
 */
import * as dotenv from 'dotenv';
import pg from 'pg';
import jwt from 'jsonwebtoken';

dotenv.config({ path: new URL('../.env', import.meta.url).pathname.replace(/^\//, '') });

const API = process.env.PROBE_API ?? 'http://localhost:3001';
const SECRET = process.env.JWT_SECRET;
if (!SECRET) {
  console.error('Falta JWT_SECRET en backend/.env');
  process.exit(1);
}

const ENDPOINTS = [
  '/proyectos',
  '/personal',
  '/equipos',
  '/clientes',
  '/sedes-mineras',
  '/monitoreo/agentes',
  '/catalogos/cv_estado_equipo',
  '/catalogos/dosimetria_fuente_ruido',
];

/** Cuenta filas sea la respuesta un array o un envoltorio con la lista dentro. */
function contar(cuerpo) {
  if (Array.isArray(cuerpo)) return cuerpo.length;
  if (cuerpo && typeof cuerpo === 'object') {
    for (const k of ['data', 'items', 'resultados', 'filas']) {
      if (Array.isArray(cuerpo[k])) return cuerpo[k].length;
    }
    if (typeof cuerpo.total === 'number') return cuerpo.total;
  }
  return null;
}

function firmar(u, programaId, programaCodigo) {
  return jwt.sign(
    {
      sub: u.id,
      email: u.email,
      rolNombre: u.rol_nombre,
      rolId: u.rol_id,
      permisos: ['*'],
      programaId,
      programaCodigo,
    },
    SECRET,
    { expiresIn: '10m' },
  );
}

async function medir(token, cabeceras = {}) {
  const fila = {};
  for (const ruta of ENDPOINTS) {
    try {
      const res = await fetch(`${API}${ruta}`, {
        headers: { Authorization: `Bearer ${token}`, ...cabeceras },
      });
      if (!res.ok) fila[ruta] = `HTTP ${res.status}`;
      else {
        const n = contar(await res.json());
        fila[ruta] = n === null ? '(no es lista)' : n;
      }
    } catch (e) {
      fila[ruta] = `ERROR ${e.message}`;
    }
  }
  return fila;
}

/** Vuelca { columna: { ruta: n } } como una tabla con una fila por endpoint. */
function volcar(columnas) {
  const tabla = {};
  for (const [columna, fila] of Object.entries(columnas)) {
    for (const [ruta, valor] of Object.entries(fila)) {
      tabla[ruta] ??= { endpoint: ruta };
      tabla[ruta][columna] = valor;
    }
  }
  console.table(Object.values(tabla));
}

async function main() {
  const c = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: false });
  await c.connect();
  const { rows: usuarios } = await c.query(`
    SELECT DISTINCT ON (g.codigo)
           u.id, u.email, r.nombre AS rol_nombre, r.id AS rol_id,
           u.programa_id, g.codigo AS programa_codigo
      FROM usuarios u
      JOIN roles r ON r.id = u.rol_id
      JOIN programas g ON g.id = u.programa_id
     WHERE u.activo AND g.es_demo = FALSE
     ORDER BY g.codigo, r.nombre`);
  const { rows: owners } = await c.query(`
    SELECT u.id, u.email, r.nombre AS rol_nombre, r.id AS rol_id
      FROM usuarios u JOIN roles r ON r.id = u.rol_id
     WHERE r.nombre = 'owner' AND u.activo LIMIT 1`);
  await c.end();

  console.log(`API: ${API}`);
  console.log('(la bandera que cuenta es la del proceso del backend, no la de este script)');

  console.log('\n── Usuarios con programa propio (contexto desde el JWT)');
  const porUsuario = {};
  for (const u of usuarios) {
    porUsuario[u.programa_codigo] = await medir(firmar(u, u.programa_id, u.programa_codigo));
  }
  volcar(porUsuario);
  for (const u of usuarios) console.log(`  ${u.programa_codigo}: ${u.email} (${u.rol_nombre})`);

  if (!owners[0]) {
    console.log('\n(no hay usuario owner activo: se omite la segunda pasada)');
    return;
  }
  console.log('\n── Owner sin programa propio (contexto desde la cabecera X-Programa)');
  const token = firmar(owners[0], null, null);
  const porCabecera = {};
  for (const codigo of ['SM', 'CV', 'DEMO-CV']) {
    porCabecera[`X-Programa: ${codigo}`] = await medir(token, { 'X-Programa': codigo });
  }
  porCabecera['SIN cabecera'] = await medir(token);
  volcar(porCabecera);
  console.log(`  owner: ${owners[0].email}`);
  console.log('  Con la tenancy estricta, la columna "SIN cabecera" tiene que ser todo ceros.');
}

main();
