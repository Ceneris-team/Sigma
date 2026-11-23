// CA-1 (backend): cada endpoint de un módulo responde 403 cuando el módulo está apagado en el espacio y deja de bloquearse cuando se enciende.
import { readFileSync, writeFileSync } from 'node:fs';
import { login, http, bd, registrador, S, API } from './lib.mjs';
const { chk, guardar } = registrador('p1_backend');
const sql = bd();
const o = await login('owner@sigma.pe');
const adm = await login('admin.qaht25@qa-ht25.example.com');
const inv = JSON.parse(readFileSync(S + 'inventario.json', 'utf8'));
const cat = (await http(o, 'GET', '/configuracion-espacio/modulos')).datos;
const claves = cat.map((m) => m.clave);
const porClave = Object.fromEntries(cat.map((m) => [m.clave, m]));
const cierre = (k) => { const s = new Set(['inicio']); const pila = [k]; while (pila.length) { const x = pila.pop(); if (s.has(x) && x !== k) continue; s.add(x); for (const r of porClave[x]?.requiere ?? []) pila.push(r); } return [...s]; };
const gated = inv.filter((e) => e.modulos?.length && !e.publico);
const refs = new Set(gated.flatMap((e) => e.modulos));
chk('FLG-01', `el catálogo define ${cat.length} módulos (1 base y ${cat.length - 1} apagables) con sus dependencias; todos los módulos que usan los endpoints existen en el catálogo`, [...refs].every((r) => claves.includes(r)), `módulos citados por endpoints: ${[...refs].sort().join(', ')}`);
chk('FLG-02', `de los ${inv.length} endpoints de la aplicación, ${gated.length} dependen de algún módulo (${Math.round((gated.length / inv.length) * 100)} %); los ${inv.length - gated.length} restantes son de sesión, usuarios, panel de configuración y organizaciones`, gated.length > 300, `${gated.length} con módulo / ${inv.length - gated.length} sin módulo`);
const ruta = (e) => e.ruta.replace(/:[A-Za-z]+/g, '00000000-0000-4000-8000-000000000000').replace(/\*[A-Za-z]*/g, 'x');
const llamar = async (e, ses = adm, extra = {}) => { const r = await fetch(API + ruta(e), { method: e.metodo, headers: { cookie: ses.cookies, 'content-type': 'application/json', ...extra }, body: ['POST', 'PUT', 'PATCH'].includes(e.metodo) ? '{}' : undefined }); const t = await r.text(); let d = null; try { d = JSON.parse(t); } catch { /* no json */ } return { status: r.status, d }; };
const clasifica = (r) => (r.status === 403 && r.d?.moduloInactivo ? 'bloqueado' : r.status === 403 && r.d?.moduloNoPermitido ? 'rol' : r.status === 401 ? 'sinsesion' : 'pasa');
async function lote(lista, fn, n = 8) { const out = new Array(lista.length); let i = 0; await Promise.all(Array.from({ length: n }, async () => { while (i < lista.length) { const k = i++; out[k] = await fn(lista[k]); } })); return out; }
// ───── Todo apagado: solo el módulo base ─────
const base = await http(o, 'PUT', '/configuracion-espacio/QAHT25/modulos', { activos: ['inicio'] });
chk('FLG-03', 'se apagan todos los módulos del espacio de prueba (queda solo «Inicio», que es base)', base.status === 200, base.status + ' ' + JSON.stringify(base.datos).slice(0, 100));
const apagado = await lote(gated, (e) => llamar(e));
const noBloq = gated.filter((e, i) => clasifica(apagado[i]) !== 'bloqueado').map((e, i) => `${e.metodo} ${e.ruta} → ${apagado[gated.indexOf(e)].status}`);
chk('FLG-04', `con todos los módulos apagados, los ${gated.length} endpoints de módulo responden 403 «módulo no activo» (todos los métodos), sin ejecutar nada`, noBloq.length === 0, noBloq.length ? 'NO bloqueados: ' + noBloq.slice(0, 8).join(' | ') : `${gated.length} / ${gated.length} bloqueados`);
const msg = apagado[0].d;
chk('FLG-05', 'la respuesta 403 dice qué módulo falta y en qué espacio (message y moduloInactivo)', /no está activo en QAHT25/.test(msg?.message ?? '') && Array.isArray(msg?.moduloInactivo), JSON.stringify(msg).slice(0, 180));
// ───── Un módulo (con sus dependencias) a la vez ─────
const filas = [];
let totalPasa = 0, totalBloq = 0, saltadas = 0; const fallos = [];
for (const m of claves.filter((k) => !porClave[k].esCore)) {
  const set = cierre(m);
  const put = await http(o, 'PUT', '/configuracion-espacio/QAHT25/modulos', { activos: set });
  if (put.status !== 200) { fallos.push(`${m}: PUT ${put.status} ${JSON.stringify(put.datos).slice(0, 100)}`); continue; }
  const esperaPasa = (e) => e.modulos.some((x) => set.includes(x));
  const llamadas = gated.filter((e) => !esperaPasa(e) || e.metodo === 'GET');
  const rs = await lote(llamadas, (e) => llamar(e));
  let pasa = 0, bloq = 0, mal = 0;
  llamadas.forEach((e, i) => { const c = clasifica(rs[i]); const ep = esperaPasa(e); if (ep && c === 'pasa') pasa++; else if (!ep && c === 'bloqueado') bloq++; else { mal++; fallos.push(`${m}: ${e.metodo} ${e.ruta} esperaba ${ep ? 'pasar' : 'bloquear'} y fue ${c} (${rs[i].status})`); } });
  const omitidas = gated.filter((e) => esperaPasa(e) && e.metodo !== 'GET').length;
  saltadas += omitidas; totalPasa += pasa; totalBloq += bloq;
  filas.push({ modulo: m, activos: set.join(','), pasa, bloq, mal, omitidas });
}
writeFileSync(S + 'matriz_por_modulo.json', JSON.stringify(filas, null, 1));
chk('FLG-06', `encendiendo un módulo a la vez (con sus dependencias) en ${filas.length} configuraciones: los GET de ese módulo dejan de bloquearse (${totalPasa}) y todo lo que pertenece a otros módulos sigue en 403 (${totalBloq}); ${saltadas} endpoints de escritura de módulos encendidos no se invocaron`, fallos.length === 0, fallos.length ? fallos.slice(0, 6).join(' | ') : `${filas.length} módulos · ${totalPasa + totalBloq} comprobaciones · 0 errores`);
// endpoints con más de un módulo: basta uno encendido
const multi = gated.filter((e) => e.modulos.length > 1);
const tablaMulti = multi.slice(0, 40).map((e) => `${e.metodo} ${e.ruta} [${e.modulos.join('|')}]`);
chk('FLG-07', `los ${multi.length} endpoints compartidos por varios módulos (p. ej. catálogos y equipos que usan también Campo o Cronograma) se abren con cualquiera de ellos encendido`, fallos.length === 0 && multi.length > 0, tablaMulti.slice(0, 3).join(' · '));
// ───── Owner, sin sesión, sin espacio ─────
await http(o, 'PUT', '/configuracion-espacio/QAHT25/modulos', { activos: ['inicio'] });
const muestra = gated.filter((e) => e.metodo === 'GET').slice(0, 25);
const ow = await lote(muestra, (e) => llamar(e, o, { 'X-Programa': 'QAHT25' }));
chk('FLG-08', 'el owner, entrando al espacio con X-Programa, tampoco pasa a un módulo apagado (403): «dentro de un espacio sin el módulo, el módulo no existe para nadie»', ow.every((r) => clasifica(r) === 'bloqueado'), `${ow.filter((r) => clasifica(r) === 'bloqueado').length} / ${ow.length} bloqueados`);
const sinS = await lote(muestra.slice(0, 10), (e) => llamar(e, { cookies: '' }));
chk('FLG-09', 'sin sesión los endpoints de módulo responden 401 (la sesión se evalúa antes que el módulo)', sinS.every((r) => r.status === 401), sinS.map((r) => r.status).join());
const gasesSinEspacio = await llamar(gated.find((e) => e.ruta.startsWith('/monitoreo/analisis-datos') && e.metodo === 'GET'), o);
chk('FLG-10', 'gases (módulo que nunca opera fuera de un espacio) responde 403 «Entra desde un espacio» al owner sin espacio', gasesSinEspacio.status === 403 && /Entra desde un espacio/.test(gasesSinEspacio.d?.message ?? ''), gasesSinEspacio.status + ' ' + JSON.stringify(gasesSinEspacio.d).slice(0, 100));
// ───── Otro espacio no se ve afectado ─────
await http(o, 'PUT', '/configuracion-espacio/QAHT25B/modulos', { activos: ['inicio', 'personal', 'subproyectos'] });
const admB = await login('admin.qaht25b@qa-ht25.example.com');
const ePersonal = gated.find((e) => e.ruta === '/personal' && e.metodo === 'GET');
const rA = await llamar(ePersonal, adm), rB = await llamar(ePersonal, admB);
chk('FLG-11', 'los flags son por espacio: con Personal apagado en QAHT25 y encendido en QAHT25B, el mismo endpoint (GET /personal) responde 403 en uno y pasa en el otro', clasifica(rA) === 'bloqueado' && clasifica(rB) === 'pasa', `QAHT25 → ${rA.status}; QAHT25B → ${rB.status}`);
await sql.end();
guardar();
