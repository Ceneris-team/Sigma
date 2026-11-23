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
  const datos = tipo.includes('json') ? await r.json().catch(() => null) : tipo.includes('zip') ? Buffer.from(await r.arrayBuffer()) : await r.text();
  return { status: r.status, datos, cab: r.headers };
}
const req = createRequire('C:/Proyectos/Sigma/backend/package.json');
export const postgres = req('postgres');
export const bd = () => postgres('postgresql://qa@localhost:5435/sigma_hu47', { max: 1, onnotice() {} });
export const espera = (ms) => new Promise((r) => setTimeout(r, ms));
export const progs = { A: '19c6dba4-6deb-4a30-8e00-a79dc208b9f4', B: '32f99ebe-6b50-4404-b6ca-aae6209db09b', C: '41986a5f-8c48-43c9-b956-0de259271f7d', D: '463a8eb0-c433-4b32-b5e7-15471b43b14e' };
const RES = S + 'resultados.json';
export function registrador(fase) {
  const lista = [];
  const chk = (id, desc, ok, detalle = '') => {
    lista.push({ id, desc, ok: !!ok, detalle: String(detalle).slice(0, 400) });
    console.log((ok ? 'OK   ' : 'FALLA') + ' ' + id + ' ' + desc + (detalle ? ' :: ' + String(detalle).slice(0, 200) : ''));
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
