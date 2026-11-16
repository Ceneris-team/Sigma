// SIG-845 · HT-21 · flujos con la API conectada como sigma_app (puerto 3011, base desechable sigma_ht21_qa). Datos ficticios QA845.
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
const require = createRequire('C:/Proyectos/Sigma/backend/package.json');
const ExcelJS = require('exceljs');
const PSQL = 'C:/Program Files/PostgreSQL/18/bin/psql.exe';
const psql = (q) => execFileSync(PSQL, ['-h', 'localhost', '-p', '5435', '-U', 'qa', '-d', 'sigma_ht21_qa', '-Atc', q], { encoding: 'utf8' }).trim();
const BACK = 'C:/Proyectos/Sigma/backend';
const pass = readFileSync(`${BACK}/scripts/seed-minsur-access-local.mjs`, 'utf8').match(/const password = '([^']+)'/)[1];
const API = 'http://localhost:3011';
async function login(email, clave = pass) {
  const r = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: clave }) });
  const ck = (r.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).join('; ');
  return { status: r.status, cookie: ck };
}
async function llamar(metodo, ruta, cookie, cuerpo, extra = {}) {
  const r = await fetch(`${API}${ruta}`, { method: metodo, headers: { cookie, ...(cuerpo ? { 'content-type': 'application/json' } : {}), ...extra }, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
  const buf = Buffer.from(await r.arrayBuffer());
  let json = null; try { json = JSON.parse(buf.toString('utf8')); } catch {}
  return { status: r.status, json, buf, tipo: r.headers.get('content-type') };
}
const cuenta = (j) => (Array.isArray(j) ? j.length : Array.isArray(j?.items) ? j.items.length : Array.isArray(j?.data) ? j.data.length : Array.isArray(j?.programas) ? j.programas.length : j == null ? -1 : -2);
const res = [];
const reg = (id, prueba, esperado, obtenido, ok) => res.push({ id, prueba, esperado, obtenido: String(obtenido), ok });

const S = {};
for (const e of ['sm.admin', 'minsur.admin', 'minsur.higienista', 'minsur.soporte', 'qa.owner']) {
  const l = await login(`${e}@local.test`);
  S[e] = l.cookie;
  reg(`L-${e}`, `login de ${e}`, '2xx con cookie', `${l.status} ${l.cookie.includes('sigma_token') ? 'con cookie' : 'SIN cookie'}`, l.status < 300 && l.cookie.includes('sigma_token'));
}
const mala = await login('sm.admin@local.test', 'clave-equivocada-123');
reg('L-mala', 'login con clave equivocada', '401', mala.status, mala.status === 401);

// Programas (espacios)
for (const [e, esp] of [['sm.admin', 1], ['minsur.admin', 1], ['qa.owner', Number(psql('select count(*) from programas'))]]) {
  const r = await llamar('GET', '/programas', S[e]);
  reg(`P-${e}`, `GET /programas como ${e}`, esp === 1 ? '1 espacio (el suyo)' : `${esp} espacios (todos)`, `${r.status}, ${cuenta(r.json)}`, r.status === 200 && cuenta(r.json) === esp);
}
// Personal
const idSM = psql("select id from programas where codigo='SM'"), idMN = psql("select id from programas where codigo='MINSUR'");
const pSM = await llamar('GET', '/personal', S['sm.admin']), pMN = await llamar('GET', '/personal', S['minsur.admin']);
const dnisSM = JSON.stringify(pSM.json ?? '').match(/99988\d{3}/g) ?? [], dnisMN = JSON.stringify(pMN.json ?? '').match(/99988\d{3}/g) ?? [];
reg('PE-SM', 'GET /personal como sm.admin', '3 trabajadores de SM (99988801-03)', `${pSM.status}; DNIs QA845: ${[...new Set(dnisSM)].join(',')}`, pSM.status === 200 && [...new Set(dnisSM)].length === 3 && [...new Set(dnisSM)].every((d) => d.startsWith('999888') && ['01', '02', '03'].includes(d.slice(-2))));
reg('PE-MN', 'GET /personal como minsur.admin', '2 trabajadores de MINSUR (99988811-12)', `${pMN.status}; DNIs QA845: ${[...new Set(dnisMN)].join(',')}`, pMN.status === 200 && [...new Set(dnisMN)].length === 2 && [...new Set(dnisMN)].every((d) => ['11', '12'].includes(d.slice(-2))));
// Export (fuga corregida)
for (const [e, esp, ajeno] of [['sm.admin', 3, '9998881'], ['minsur.admin', 2, '9998880']]) {
  const r = await llamar('GET', '/personal/export', S[e]);
  let dnis = [];
  try { const wb = new ExcelJS.Workbook(); await wb.xlsx.load(r.buf); wb.eachSheet((ws) => ws.eachRow((row) => row.eachCell((c) => { const m = String(c.value ?? '').match(/99988\d{3}/); if (m) dnis.push(m[0]); }))); } catch { dnis = (r.buf.toString('utf8').match(/99988\d{3}/g) ?? []); }
  const u = [...new Set(dnis)];
  reg(`EX-${e}`, `GET /personal/export como ${e} (antes exportaba todas las organizaciones)`, `${esp} trabajadores, ninguno de la otra organización`, `${r.status}; ${u.length} DNIs: ${u.join(',')}`, r.status === 200 && u.length === esp && !u.some((d) => d.startsWith(ajeno)));
}
// proyectos asignables
const nMN = Number(psql(`select count(*) from proyectos where tenant_id='${idMN}'`));
const paSM = await llamar('GET', '/personal/proyectos-asignables', S['sm.admin']), paMN = await llamar('GET', '/personal/proyectos-asignables', S['minsur.admin']);
reg('PA-SM', 'GET /personal/proyectos-asignables como sm.admin (SM no tiene proyectos)', '0', `${paSM.status}, ${cuenta(paSM.json)}`, paSM.status === 200 && cuenta(paSM.json) === 0);
reg('PA-MN', 'GET /personal/proyectos-asignables como minsur.admin', `los de MINSUR (BD: ${nMN} proyectos)`, `${paMN.status}, ${cuenta(paMN.json)}`, paMN.status === 200 && cuenta(paMN.json) > 0 && cuenta(paMN.json) <= nMN);
// fichas revisadas-mias
for (const e of ['sm.admin', 'minsur.soporte']) {
  const r = await llamar('GET', '/monitoreo/fichas/revisadas-mias', S[e]);
  reg(`RM-${e}`, `GET /monitoreo/fichas/revisadas-mias como ${e}`, '0 fichas', `${r.status}, ${cuenta(r.json)}`, r.status === 200 && cuenta(r.json) === 0);
}
// cliente: crear y borrar, aislamiento
const c = await llamar('POST', '/clientes', S['sm.admin'], { razonSocial: 'QA845 Cliente SM', ruc: '20' + String(Date.now()).slice(-9) });
const cid = c.json?.id;
const tenantC = cid ? psql(`select tenant_id from clientes where id='${cid}'`) : '(no se creó)';
reg('CL-1', 'sm.admin crea un cliente', '201 y tenant_id = SM', `${c.status}; tenant=${tenantC === idSM ? 'SM' : tenantC}`, c.status < 300 && tenantC === idSM);
const lMN = await llamar('GET', '/clientes', S['minsur.admin']);
reg('CL-2', 'minsur.admin no ve el cliente de SM en su lista', 'no aparece', `${lMN.status}; ${JSON.stringify(lMN.json ?? '').includes('QA845 Cliente SM') ? 'APARECE' : 'no aparece'}`, lMN.status === 200 && !JSON.stringify(lMN.json ?? '').includes('QA845 Cliente SM'));
const dMN = await llamar('DELETE', `/clientes/${cid}`, S['minsur.admin']);
reg('CL-3', 'minsur.admin intenta borrar el cliente de SM', '404 (y sigue existiendo)', `${dMN.status}; sigue=${psql(`select count(*) from clientes where id='${cid}'`)}`, dMN.status === 404 && psql(`select count(*) from clientes where id='${cid}'`) === '1');
const dSM = await llamar('DELETE', `/clientes/${cid}`, S['sm.admin']);
reg('CL-4', 'sm.admin borra su cliente (baja lógica)', '2xx y queda inactivo', `${dSM.status}; activo=${psql(`select activo from clientes where id='${cid}'`)}`, dSM.status < 300 && psql(`select activo from clientes where id='${cid}'`) === 'f');
// owner con X-Programa
for (const [cod, id, n] of [['SM', idSM, 3], ['MINSUR', idMN, 2]]) {
  const r = await llamar('GET', '/personal', S['qa.owner'], null, { 'x-programa': cod });
  const u = [...new Set(JSON.stringify(r.json ?? '').match(/99988\d{3}/g) ?? [])];
  reg(`OW-${cod}`, `owner con X-Programa de ${cod}: GET /personal`, `${n} trabajadores de ${cod}`, `${r.status}; ${u.length} DNIs: ${u.join(',')}`, r.status === 200 && u.length === n);
}
// concurrencia ligera: 60 peticiones mezcladas, ninguna con datos de otro
const lote = [];
for (let i = 0; i < 30; i++) for (const [e, ajeno] of [['sm.admin', '9998881'], ['minsur.admin', '9998880']]) lote.push(llamar('GET', '/personal', S[e]).then((r) => ({ e, ajeno, txt: JSON.stringify(r.json ?? '') , status: r.status })));
const rr = await Promise.all(lote);
const cruces = rr.filter((x) => new RegExp(x.ajeno + '\\d').test(x.txt) || x.status !== 200).length;
reg('CC-1', '60 peticiones simultáneas de SM y MINSUR a GET /personal', '0 con datos de la otra organización', `${rr.length} peticiones, ${cruces} con cruce o error`, cruces === 0);
writeFileSync(new URL('./EV-HT21-07_flujos.json', import.meta.url), JSON.stringify(res, null, 1));
for (const r of res) console.log(`${r.ok ? 'OK   ' : 'FALLA'} ${r.id} · ${r.prueba} → esperado: ${r.esperado} | obtenido: ${r.obtenido}`);
