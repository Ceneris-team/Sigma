import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { createRequire } from 'node:module';
export const S = new URL('.', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1');
export const CLAVE = readFileSync(S + 'clave.txt', 'utf8').trim();
export const API = 'http://localhost:3001';
export async function login(email, password = CLAVE) {
  const r = await fetch(API + '/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password }) });
  const cookies = r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  return { status: r.status, cookies, body: await r.json().catch(() => null) };
}
export async function http(sesion, metodo, ruta, cuerpo, extra = {}) {
  const r = await fetch(API + ruta, { method: metodo, headers: { 'content-type': 'application/json', cookie: sesion?.cookies ?? '', ...extra }, body: cuerpo === undefined ? undefined : JSON.stringify(cuerpo) });
  const tipo = r.headers.get('content-type') ?? '';
  const datos = tipo.includes('json') ? await r.json().catch(() => null) : tipo.includes('zip') || tipo.includes('octet') || tipo.includes('csv') || tipo.includes('pdf') ? Buffer.from(await r.arrayBuffer()) : await r.text();
  return { status: r.status, datos, cab: r.headers };
}
export async function subir(sesion, ruta, nombre, contenido, campos = {}, campo = 'archivo') {
  const fd = new FormData();
  fd.append(campo, new Blob([contenido], { type: 'text/csv' }), nombre);
  for (const [k, v] of Object.entries(campos)) fd.append(k, v);
  const r = await fetch(API + ruta, { method: 'POST', headers: { cookie: sesion.cookies }, body: fd });
  const t = await r.text(); let d; try { d = JSON.parse(t); } catch { d = t; }
  return { status: r.status, datos: d };
}
const req = createRequire('C:/Proyectos/Sigma/backend/package.json');
export const postgres = req('postgres');
export const bd = () => postgres('postgresql://qa@localhost:5435/sigma_hu46', { max: 1, onnotice() {} });
export const espera = (ms) => new Promise((r) => setTimeout(r, ms));
const RES = S + 'resultados.json';
export function registrador(fase) {
  const lista = [];
  const chk = (id, desc, ok, detalle = '') => {
    lista.push({ id, desc, ok: !!ok, detalle: String(detalle).slice(0, 400) });
    console.log((ok ? 'OK   ' : 'FALLA') + ' ' + id + ' ' + desc + (detalle ? ' :: ' + String(detalle).slice(0, 220) : ''));
  };
  const guardar = () => {
    const prev = existsSync(RES) ? JSON.parse(readFileSync(RES, 'utf8')) : {};
    prev[fase] = lista;
    writeFileSync(RES, JSON.stringify(prev, null, 1));
  };
  return { chk, guardar, lista };
}
export async function sondear(fn, ok, intentos = 60, ms = 1000) {
  let u;
  for (let i = 0; i < intentos; i++) { u = await fn(); if (ok(u)) return u; await espera(ms); }
  return u;
}
export function csv(gas = 'H2S (ppm)', dia = '22/11/2026', n = 10, base = 1) {
  const f = ['Time,' + gas];
  for (let i = 0; i < n; i++) { const m = 360 + i * 5; f.push(`${dia} ${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}:00,${(base + (i % 3) * 0.2).toFixed(1)}`); }
  return f.join('\n') + '\n';
}
export const PASS_MINSUR = readFileSync('C:/Proyectos/Sigma/backend/scripts/seed-minsur-access-local.mjs', 'utf8').match(/const password = '([^']+)'/)[1];
export const mins = (n) => login(`minsur.${n}@local.test`, PASS_MINSUR);
// CSV Crowcon: columnas por gas; cada fila [hora HH:MM, valor]
export function csvGas(gasCol, dia, filas) { return ['Time,' + gasCol, ...filas.map(([m, v]) => `${dia} ${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}:00,${v}`)].join('\n') + '\n'; }
