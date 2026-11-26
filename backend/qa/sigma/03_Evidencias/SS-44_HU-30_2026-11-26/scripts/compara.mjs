// SS-44 · mismas operaciones del owner con la API como sigma_app (RLS, :3016) y como dueño de las tablas (:3017).
import { readFileSync, writeFileSync } from 'node:fs';
const CLAVE = readFileSync('clave.txt', 'utf8').trim();
const R = {};
const prueba = async (api, nombre) => {
  const L = async (e) => (await fetch(api + '/auth/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: e, password: CLAVE }) })).headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  const ck = await L('owner@sigma.pe');
  const h = { 'content-type': 'application/json', cookie: ck };
  const u = (x) => ({ nombres: 'QA', apellidos: 'Comp', email: `qa.${Date.now()}${Math.random().toString(36).slice(2, 6)}@qa-ss44.example.com`, contrasena: CLAVE, rol: 'administrador', ...x });
  const out = [];
  for (const [d, body, extra] of [['crear usuario con el campo programa: QAHU46A', u({ programa: 'QAHU46A' }), {}], ['crear usuario con la cabecera X-Programa: QAHU46A', u(), { 'x-programa': 'QAHU46A' }], ['crear usuario con programa: MINSUR', u({ programa: 'MINSUR' }), {}]]) {
    const r = await fetch(api + '/usuarios', { method: 'POST', headers: { ...h, ...extra }, body: JSON.stringify(body) });
    out.push([d, r.status, (await r.text()).slice(0, 110)]);
  }
  const d = await fetch(api + '/programas/demo', { method: 'POST', headers: h, body: JSON.stringify({ nombre: 'QA Demo ' + nombre, codigo: 'QADM' + Math.floor(Math.random() * 999), plantilla: 'MINSUR' }) });
  out.push(['crear espacio demo desde la plantilla MINSUR', d.status, (await d.text()).slice(0, 130)]);
  const l = await fetch(api + '/usuarios', { headers: { cookie: ck, 'x-programa': 'QAHU46A' } });
  out.push(['listar usuarios de QAHU46A', l.status, `${(await l.text()).length} caracteres`]);
  R[nombre] = out;
  console.log('== ' + nombre);
  for (const x of out) console.log('  ' + x.join(' | '));
};
await prueba('http://localhost:3016', 'sigma_app (RLS)');
await prueba('http://localhost:3017', 'dueño de las tablas (sin RLS)');
writeFileSync('compara.json', JSON.stringify(R, null, 1));
