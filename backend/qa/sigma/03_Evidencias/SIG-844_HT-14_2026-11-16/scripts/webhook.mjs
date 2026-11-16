// SIG-844 · HT-14 · webhook RRHH (INT-03, I-01). Datos ficticios DNI 99999901 (SM y MINSUR) y 99999902 (solo SM).
import { readFileSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const PSQL = 'C:/Program Files/PostgreSQL/18/bin/psql.exe';
const psql = (q) => execFileSync(PSQL, ['-h', 'localhost', '-p', '5435', '-U', 'qa', '-d', 'sigma_qa_local', '-Atc', q], { encoding: 'utf8' }).trim();
const KEY = readFileSync(new URL('./llave_qa.txt', import.meta.url), 'utf8').trim();
const URL_ = 'http://localhost:3001/ausencias/sync';
const cuenta = () => Number(psql("select count(*) from ausencias a join personal p on p.id=a.personal_id where p.dni like '999999%'"));
async function enviar(body, headers = { 'x-api-key': KEY }) {
  const r = await fetch(URL_, { method: 'POST', headers: { 'content-type': 'application/json', ...headers }, body: JSON.stringify(body) });
  let t = ''; try { t = await r.text(); } catch {}
  return { status: r.status, cuerpo: t.slice(0, 160) };
}
const base = { tipo: 'permiso', fechaInicio: '2031-03-10', fechaFin: '2031-03-11', estado: 'pendiente' };
const res = [];
function caso(id, prueba, esperado, r, extra = '') {
  const ok = String(r.status) === String(esperado.status ?? esperado) && (esperado.nuevas === undefined || esperado.nuevas === r.nuevas);
  res.push({ id, prueba, esperado: JSON.stringify(esperado), obtenido: `${r.status} ${r.cuerpo}${r.nuevas !== undefined ? ' | ausencias nuevas: ' + r.nuevas : ''}${extra}`, ok });
}
async function con(id, prueba, esperadoStatus, body, headers, esperaNuevas) {
  const antes = cuenta();
  const r = await enviar(body, headers);
  r.nuevas = cuenta() - antes;
  caso(id, prueba, { status: esperadoStatus, nuevas: esperaNuevas }, r);
  return r;
}
// Errores
await con('E1', 'DNI en dos organizaciones y sin programaCodigo', 409, { ...base, dni: '99999901' }, undefined, 0);
await con('E2', 'programaCodigo inexistente (NOEXISTE)', 404, { ...base, dni: '99999901', programaCodigo: 'NOEXISTE' }, undefined, 0);
await con('E3', 'trabajador de SM (DNI 99999902) con programaCodigo MINSUR', 404, { ...base, dni: '99999902', programaCodigo: 'MINSUR' }, undefined, 0);
await con('E4', 'sin cabecera x-api-key', 401, { ...base, dni: '99999901', programaCodigo: 'SM' }, {}, 0);
await con('E5', 'x-api-key incorrecta', 401, { ...base, dni: '99999901', programaCodigo: 'SM' }, { 'x-api-key': 'incorrecta' }, 0);
await con('E6', 'programaCodigo de 21 caracteres', 400, { ...base, dni: '99999901', programaCodigo: 'ABCDEFGHIJKLMNOPQRSTU' }, undefined, 0);
await con('E7', 'sin dni ni personalId', 400, { ...base, programaCodigo: 'SM' }, undefined, 0);
// Flujos
const idExt = 'QA844-EXT-1';
const sm = await con('F1', 'idExternoRrhh QA844-EXT-1 con código SM', 200, { ...base, dni: '99999901', programaCodigo: 'SM', idExternoRrhh: idExt }, undefined, 1);
const q1 = psql(`select p.dni||'|'||pr.codigo||'|'||(a.tenant_id=pr.tenant_id) from ausencias a join personal p on p.id=a.personal_id join programas pr on pr.id=p.programa_origen_id where a.ref_externa_rrhh='${idExt}' order by pr.codigo`);
const min = await con('F2', 'mismo idExternoRrhh con código MINSUR', 200, { ...base, dni: '99999901', programaCodigo: 'MINSUR', idExternoRrhh: idExt }, undefined, 1);
const q2 = psql(`select p.dni||'|'||pr.codigo||'|'||(a.tenant_id=pr.tenant_id)||'|'||a.estado from ausencias a join personal p on p.id=a.personal_id join programas pr on pr.id=p.programa_origen_id where a.ref_externa_rrhh='${idExt}' order by pr.codigo`);
res.push({ id: 'F3', prueba: 'cada ausencia queda en su organización; la de SM no se tocó (2 filas, una por organización, tenant correcto)', esperado: 'MINSUR y SM, una fila cada una, tenant=organización del trabajador', obtenido: q2.replace(/\r?\n/g, ' ; '), ok: q2.split(/\r?\n/).length === 2 && q2.split(/\r?\n/).every((l) => l.includes('|true|')) });
// SM no cambió: reenviar a MINSUR con cambio de estado y comprobar que SM sigue igual
const antesSM = psql(`select a.estado||'|'||a.fecha_inicio||'|'||a.updated_at from ausencias a join personal p on p.id=a.personal_id join programas pr on pr.id=p.programa_origen_id where a.ref_externa_rrhh='${idExt}' and pr.codigo='SM'`);
const upd = await con('F4', 'actualizar (upsert) la de MINSUR a «aprobada» con el mismo idExternoRrhh', 200, { ...base, dni: '99999901', programaCodigo: 'MINSUR', idExternoRrhh: idExt, estado: 'aprobada' }, undefined, 0);
const despuesSM = psql(`select a.estado||'|'||a.fecha_inicio||'|'||a.updated_at from ausencias a join personal p on p.id=a.personal_id join programas pr on pr.id=p.programa_origen_id where a.ref_externa_rrhh='${idExt}' and pr.codigo='SM'`);
const estMin = psql(`select a.estado from ausencias a join personal p on p.id=a.personal_id join programas pr on pr.id=p.programa_origen_id where a.ref_externa_rrhh='${idExt}' and pr.codigo='MINSUR'`);
res.push({ id: 'F5', prueba: 'la ausencia de SM queda intacta cuando se actualiza la de MINSUR', esperado: 'SM igual; MINSUR = aprobada', obtenido: `SM antes=${antesSM} | SM despues=${despuesSM} | MINSUR=${estMin}`, ok: antesSM === despuesSM && estMin === 'aprobada' });
// Cabeceras alternativas del guard (INT-03)
await con('H1', 'cabecera alternativa x-rrhh-api-key', 200, { ...base, fechaInicio: '2031-04-01', fechaFin: '2031-04-02', dni: '99999902', programaCodigo: 'SM', idExternoRrhh: 'QA844-EXT-H1' }, { 'x-rrhh-api-key': KEY }, 1);
await con('H2', 'Authorization: Bearer <llave>', 200, { ...base, fechaInicio: '2031-05-01', fechaFin: '2031-05-02', dni: '99999902', programaCodigo: 'SM', idExternoRrhh: 'QA844-EXT-H2' }, { authorization: 'Bearer ' + KEY }, 1);
// DNI único (sin código) funciona, compatibilidad con emisores actuales
await con('H3', 'DNI en una sola organización y sin programaCodigo (compatibilidad)', 200, { ...base, fechaInicio: '2031-06-01', fechaFin: '2031-06-02', dni: '99999902', idExternoRrhh: 'QA844-EXT-H3' }, undefined, 1);
writeFileSync(new URL('./EV-HT14-05_webhook.json', import.meta.url), JSON.stringify(res, null, 1));
for (const r of res) console.log(`${r.ok ? 'OK   ' : 'FALLA'} ${r.id} · ${r.prueba} → ${r.obtenido}`);
