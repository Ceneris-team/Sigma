// SIG-844 · HT-14 · F-10: descarga de certificados de salud (ausencias y habilitaciones). Datos ficticios, se limpian al terminar.
import { readFileSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const PSQL = 'C:/Program Files/PostgreSQL/18/bin/psql.exe';
const psql = (q) => execFileSync(PSQL, ['-h', 'localhost', '-p', '5435', '-U', 'qa', '-d', 'sigma_qa_local', '-Atc', q], { encoding: 'utf8' }).trim();
const BACK = 'C:/Proyectos/Sigma/backend';
const pass = readFileSync(`${BACK}/scripts/seed-minsur-access-local.mjs`, 'utf8').match(/const password = '([^']+)'/)[1];
const API = 'http://localhost:3001';
async function login(email) {
  const r = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: pass }) });
  const ck = (r.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).join('; ');
  if (r.status >= 300 || !ck.includes('sigma_token')) throw new Error(`login ${email}: ${r.status}`);
  return ck;
}
const get = async (ruta, cookie) => { const r = await fetch(`${API}${ruta}`, { headers: cookie ? { cookie } : {} }); const b = Buffer.from(await r.arrayBuffer()); return { status: r.status, bytes: b.length, tipo: r.headers.get('content-type'), cc: r.headers.get('cache-control'), nosniff: r.headers.get('x-content-type-options') }; };
// Datos
const pdf = Buffer.from('%PDF-1.4\n1 0 obj<</Type/Catalog>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF\n');
for (const d of ['ausencias', 'habilitaciones']) mkdirSync(`${BACK}/uploads/${d}`, { recursive: true });
const ids = {};
psql(`delete from ausencias where documento_respaldo_url like '/uploads/ausencias/qa844-%'; delete from personal_habilitaciones where archivo_pdf_url like '/uploads/habilitaciones/qa844-%'`);
const alta = (org, dni, nombre) => {
  const pid = psql(`select pe.id from personal pe join programas p on p.id=pe.programa_origen_id where p.codigo='${org}' and pe.dni='${dni}'`);
  const url = `/uploads/ausencias/qa844-${nombre}.pdf`;
  writeFileSync(`${BACK}/uploads/ausencias/qa844-${nombre}.pdf`, pdf);
  psql(`insert into ausencias(id, personal_id, tipo, fecha_inicio, fecha_fin, estado, fuente, documento_respaldo_url, documento_respaldo_nombre) values (gen_random_uuid(), '${pid}', 'enfermedad', '2031-07-01', '2031-07-02', 'pendiente', 'sync_rrhh', '${url}', 'qa844-${nombre}.pdf')`);
  return { pid, url };
};
const aSM = alta('SM', '99999902', 'sm');
const aMIN = alta('MINSUR', '99999901', 'min');
psql(`delete from personal_habilitaciones where archivo_pdf_url like '/uploads/habilitaciones/qa844-%'; delete from tipos_habilitacion where nombre='QA844 Aptitud'`);
const sede = psql(`select s.id from sedes_mineras s join programas p on p.tenant_id=s.tenant_id where p.codigo='MINSUR' limit 1`);
psql(`insert into tipos_habilitacion(sede_minera_id, nombre) values ('${sede}', 'QA844 Aptitud')`);
const tipoHab = psql(`select id from tipos_habilitacion where nombre='QA844 Aptitud'`);
writeFileSync(`${BACK}/uploads/habilitaciones/qa844-min.pdf`, pdf);
psql(`insert into personal_habilitaciones(id, personal_id, tipo_habilitacion_id, fecha_emision, archivo_pdf_url, archivo_pdf_nombre) values (gen_random_uuid(), '${aMIN.pid}', '${tipoHab}', '2031-01-01', '/uploads/habilitaciones/qa844-min.pdf', 'qa844-min.pdf')`);
const sesion = {};
for (const e of ['sm.admin', 'minsur.admin', 'minsur.higienista', 'minsur.soporte']) sesion[e] = await login(`${e}@local.test`);
const casos = [
  ['D1', 'certificado de ausencia de SM · sm.admin (administrador de SM)', aSM.url, 'sm.admin', 200],
  ['D2', 'certificado de ausencia de SM · minsur.admin (administrador de OTRA organización)', aSM.url, 'minsur.admin', 404],
  ['D3', 'certificado de ausencia de MINSUR · minsur.admin (administrador)', aMIN.url, 'minsur.admin', 200],
  ['D4', 'certificado de ausencia de MINSUR · minsur.higienista (supervisor: ve personal, no lo edita)', aMIN.url, 'minsur.higienista', 404],
  ['D5', 'certificado de ausencia de MINSUR · minsur.soporte (sin permiso de personal)', aMIN.url, 'minsur.soporte', 404],
  ['D6', 'certificado de ausencia de MINSUR · sm.admin (administrador de OTRA organización)', aMIN.url, 'sm.admin', 404],
  ['D7', 'certificado de ausencia de MINSUR · sin sesión', aMIN.url, null, 401],
  ['D8', 'certificado de aptitud (habilitación) de MINSUR · minsur.admin (administrador)', '/uploads/habilitaciones/qa844-min.pdf', 'minsur.admin', 200],
  ['D9', 'certificado de aptitud de MINSUR · sm.admin (otra organización)', '/uploads/habilitaciones/qa844-min.pdf', 'sm.admin', 404],
  ['D9b', 'certificado de aptitud de MINSUR · minsur.higienista (supervisor, sin personal:editar)', '/uploads/habilitaciones/qa844-min.pdf', 'minsur.higienista', 404],
  ['D10', 'archivo inexistente · sm.admin', '/uploads/ausencias/qa844-no-existe.pdf', 'sm.admin', 404],
];
const res = [];
for (const [id, prueba, ruta, quien, esperado] of casos) {
  const r = await get(ruta, quien ? sesion[quien] : null);
  const extra = esperado === 200 ? ` | ${r.bytes} bytes | ${r.tipo} | cache-control: ${r.cc} | nosniff: ${r.nosniff}` : '';
  res.push({ id, prueba, esperado, obtenido: `${r.status}${extra}`, ok: r.status === esperado && (esperado !== 200 || (r.cc === 'private, no-store' && r.nosniff === 'nosniff' && r.bytes === pdf.length)) });
}
// Limpieza
psql(`delete from ausencias where documento_respaldo_url like '/uploads/ausencias/qa844-%'; delete from personal_habilitaciones where archivo_pdf_url like '/uploads/habilitaciones/qa844-%'; delete from tipos_habilitacion where nombre='QA844 Aptitud'`);
for (const f of ['ausencias/qa844-sm.pdf', 'ausencias/qa844-min.pdf', 'habilitaciones/qa844-min.pdf']) rmSync(`${BACK}/uploads/${f}`, { force: true });
writeFileSync(new URL('./EV-HT14-06_descargas.json', import.meta.url), JSON.stringify(res, null, 1));
for (const r of res) console.log(`${r.ok ? 'OK   ' : 'FALLA'} ${r.id} · ${r.prueba} → esperado ${r.esperado}, obtenido ${r.obtenido}`);
