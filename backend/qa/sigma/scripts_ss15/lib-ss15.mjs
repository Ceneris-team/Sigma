// SS-252 · QA de SS-15 (SS HU-08) · utilidades comunes.
// Solo se ejecuta contra un PostgreSQL local desechable con «ss15» en el nombre de la base.
//
// Variables:
//   BACKEND      ruta del backend del worktree de develop (d5a41f8e)
//   PG           postgresql://postgres:<clave>@127.0.0.1:55415   (superusuario del clúster temporal, sin base)
//   API          http://127.0.0.1:3915  (backend de develop apuntando a la base de la prueba)
//   SS15_CLAVE   contraseña de los usuarios *@sigma.test creados por QA
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

export const BACKEND = process.env.BACKEND;
if (!BACKEND) throw new Error('Falta BACKEND (backend del worktree de develop).');
export const PG = process.env.PG ?? 'postgresql://postgres:postgres@127.0.0.1:55415';
export const API = process.env.API ?? 'http://127.0.0.1:3915';
export const CLAVE = process.env.SS15_CLAVE;
const req = createRequire(join(BACKEND, 'package.json'));
export const postgres = req('postgres');
export const bcrypt = req('bcrypt');

export function urlBase(base) {
  const u = new URL(PG);
  if (!['localhost', '127.0.0.1'].includes(u.hostname) || !/ss15/.test(base))
    throw new Error('Solo se ejecuta contra una base local desechable con «ss15» en el nombre.');
  u.pathname = '/' + base;
  return u.toString();
}
export const conectar = (base) => postgres(urlBase(base), { max: 2, onnotice: () => {} });

export const TABLAS = [
  'gas_importaciones', 'gas_lecturas', 'gas_lectura_fuentes', 'gas_umbrales', 'gas_detectores',
  'gas_registro_seguridad', 'gas_justificaciones', 'gas_alarma_justificaciones', 'gas_analisis_ia',
  'gas_archivos_originales',
];

/** Filas por tabla y espacio (por tenant_id, que es lo que separa los datos). */
export async function conteos(sql) {
  const r = {};
  for (const t of TABLAS) {
    const filas = await sql.unsafe(`SELECT p.codigo, count(*)::int AS n FROM ${t} g
      JOIN programas p ON p.tenant_id = g.tenant_id GROUP BY 1 ORDER BY 1`);
    r[t] = Object.fromEntries(filas.map((f) => [f.codigo, f.n]));
  }
  return r;
}

/** Huella de cada tabla por espacio sin ids (contenido comparable entre antes y después). */
export async function huellas(sql, codigo) {
  const r = {};
  const ign = new Set(['id', 'tenant_id', 'programa_id', 'importacion_id', 'lectura_id', 'created_at', 'updated_at']);
  for (const t of TABLAS) {
    const cols = (await sql`SELECT column_name FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = ${t} ORDER BY ordinal_position`)
      .map((c) => c.column_name).filter((c) => !ign.has(c));
    if (!cols.length) { r[t] = ''; continue; }
    const filas = await sql.unsafe(`SELECT md5(row(${cols.map((c) => `g."${c}"`).join(',')})::text) AS h
      FROM ${t} g JOIN programas p ON p.tenant_id = g.tenant_id WHERE p.codigo = $1 ORDER BY 1`, [codigo]);
    r[t] = createHash('sha256').update(filas.map((f) => f.h).join('\n')).digest('hex').slice(0, 16) + `·${filas.length}`;
  }
  return r;
}

// ── HTTP ────────────────────────────────────────────────────────────────────
export async function login(email, password = CLAVE) {
  const r = await fetch(`${API}/auth/login`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  const cookies = (r.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).join('; ');
  if (r.status !== 200) throw new Error(`login ${email}: ${r.status} ${await r.text()}`);
  return { email, cookies };
}
export async function http(ses, metodo, ruta, cuerpo, programa) {
  const headers = {};
  if (ses) headers.cookie = ses.cookies;
  if (programa) headers['x-programa'] = programa;
  let body;
  if (cuerpo instanceof FormData) body = cuerpo;
  else if (cuerpo !== undefined) { headers['content-type'] = 'application/json'; body = JSON.stringify(cuerpo); }
  const r = await fetch(`${API}${ruta}`, { method: metodo, headers, body });
  const tipo = r.headers.get('content-type') ?? '';
  let datos;
  if (tipo.includes('json')) datos = await r.json().catch(() => null);
  else if (/text\/(csv|plain)|octet|spreadsheet|zip/.test(tipo)) datos = Buffer.from(await r.arrayBuffer());
  else datos = await r.text();
  return { status: r.status, datos, cab: r.headers };
}
export const gases = (ses, metodo, ruta, cuerpo, programa) =>
  http(ses, metodo, `/monitoreo/analisis-datos${ruta}`, cuerpo, programa);

/** CSV Crowcon: una columna de gas; filas cada 5 min desde `desdeMin`. */
export function csvGas(columna, dia, desdeMin, hastaMin, base, paso = 0.1) {
  const f = ['Time,' + columna];
  for (let m = desdeMin, i = 0; m <= hastaMin; m += 5, i++) {
    f.push(`${dia} ${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}:00,${(base + (i % 4) * paso).toFixed(2)}`);
  }
  return f.join('\r\n') + '\r\n';
}
export async function importar(ses, nombre, contenido, serie, programa) {
  const fd = new FormData();
  fd.append('archivo', new Blob([contenido], { type: 'text/csv' }), nombre);
  fd.append('detectores', JSON.stringify([{ clave: 'archivo:0', numeroSerie: serie, registrar: true }]));
  fd.append('confirmarCadencia', 'true');
  return gases(ses, 'POST', '/importar', fd, programa);
}

export const espera = (ms) => new Promise((r) => setTimeout(r, ms));

export function registrador() {
  const resultados = [];
  const log = [];
  const anota = (l) => { log.push(l); console.log(l); };
  const registra = (cp, que, esperado, observado, ok, extra = {}) => {
    resultados.push({ cp, que, esperado, observado, resultado: ok ? 'Aprobado' : 'Fallido', ...extra });
    anota(`${ok ? 'PASA ' : 'FALLA'} ${cp} · ${que} · esperado: ${esperado} · observado: ${observado}`);
    return ok;
  };
  return { resultados, log, anota, registra };
}
