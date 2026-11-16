import { readFileSync } from 'node:fs';
export const pass = readFileSync('C:/Proyectos/Sigma/backend/scripts/seed-minsur-access-local.mjs','utf8').match(/const password = '([^']+)'/)[1];
export const API = 'http://localhost:3001';
export async function login(email) {
  const r = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: pass }) });
  const ck = (r.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).join('; ');
  if (r.status >= 300) throw new Error('login ' + email + ' ' + r.status);
  return ck;
}
export async function get(ruta, cookie) {
  const r = await fetch(API + ruta, { headers: { cookie } });
  const buf = Buffer.from(await r.arrayBuffer()); let json = null; try { json = JSON.parse(buf.toString('utf8')); } catch {}
  return { status: r.status, json, buf, tipo: r.headers.get('content-type'), cd: r.headers.get('content-disposition') };
}
