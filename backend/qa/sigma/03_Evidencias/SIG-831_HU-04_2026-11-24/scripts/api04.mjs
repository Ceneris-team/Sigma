// HU-04 · API y base reales con el export real de Hanwei.
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { login, http, subir, csvGas, bd, CLAVE, S, API, registrador } from './lib.mjs';
const X = createRequire('C:/Proyectos/Sigma/backend/package.json')('xlsx');
const { chk, guardar } = registrador('api04');
const sql = bd(); const o = await login('owner@sigma.pe'); const AD = '/monitoreo/analisis-datos';
async function espacio(cod) {
  const [ya] = await sql`SELECT id FROM programas WHERE codigo=${cod}`;
  if (!ya) {
    await http(o, 'POST', '/programas', { nombre: 'QA Hanwei ' + cod, codigo: cod, presetFicha: 'sm' });
    const mods = (await sql`SELECT array_agg(pm.modulo_clave) a FROM programa_modulos pm JOIN programas p ON p.id=pm.programa_id WHERE p.codigo=${cod} AND pm.activo`)[0].a ?? [];
    await http(o, 'PUT', `/configuracion-espacio/${cod}/modulos`, { activos: [...new Set([...mods, 'analisis_datos'])] });
    await http(o, 'PATCH', `/configuracion-espacio/${cod}`, { normaGases: 'SSOst0026 6.1.5.A' });
    for (const [n, rol] of [['admin', 'administrador'], ['gab', 'gabinete'], ['sup', 'supervisor']]) await http(o, 'POST', '/usuarios', { nombres: 'QA ' + n, apellidos: cod, email: `${n}.${cod.toLowerCase()}@qa-hu04.example.com`, contrasena: CLAVE, rol, programa: cod });
  }
  return login(`admin.${cod.toLowerCase()}@qa-hu04.example.com`);
}
const A = await espacio('QAHW04'); const B = await espacio('QAHW04B'); await espacio('QAHW04U');
const real = readFileSync('C:/Users/ceneris/Downloads/s4.xls');
const det = (s) => JSON.stringify([{ clave: 'archivo:0', numeroSerie: s, registrar: true }]);
const lote = async (ses, ruta, archivos, campos = {}) => { const fd = new FormData(); for (const [n, c] of archivos) fd.append('archivos', new Blob([c]), n); for (const [k, v] of Object.entries(campos)) fd.append(k, v); const r = await fetch(API + ruta, { method: 'POST', headers: { cookie: ses.cookies }, body: fd }); const t = await r.text(); let d; try { d = JSON.parse(t); } catch { d = t; } return { status: r.status, datos: d }; };

const rev = await lote(A, AD + '/revisar-detectores', [['s4.xls', real]]);
chk('HW-01', 'CA-1 · el API reconoce el .xls como Hanwei y pide identificar el detector, porque el archivo no trae la serie', rev.status === 200 && rev.datos.pendientes?.length === 1 && rev.datos.pendientes[0].origen === 'hanwei' && rev.datos.pendientes[0].numeroSerie === null, JSON.stringify(rev.datos).slice(0, 180));
const sin = await subir(A, AD + '/importar', 's4.xls', real);
chk('HW-02', 'sin elegir detector no se importa (409) y no queda nada guardado', sin.status === 409 && (await sql`SELECT count(*)::int n FROM gas_lecturas l JOIN programas p ON p.id=l.programa_id WHERE p.codigo='QAHW04'`)[0].n === 0, `${sin.status} ${JSON.stringify(sin.datos).slice(0, 140)}`);
const prev = await lote(A, AD + '/importar-lote', [['s4.xls', real]], { previsualizar: 'true', detectores: det('HW-S4') });
chk('HW-03', 'la revisión de cadencia previa responde sin guardar', prev.status === 200 && (await sql`SELECT count(*)::int n FROM gas_importaciones i JOIN programas p ON p.id=i.programa_id WHERE p.codigo='QAHW04'`)[0].n === 0, `${prev.status} ${JSON.stringify(prev.datos).slice(0, 300)}`);
const t0 = Date.now();
const imp = await lote(A, AD + '/importar-lote', [['s4.xls', real]], { confirmarCadencia: 'true', detectores: det('HW-S4') });
const seg = ((Date.now() - t0) / 1000).toFixed(1);
const a0 = imp.datos.archivos?.[0] ?? {};
chk('HW-04', 'CA-1 · se importa el export real: 50 187 lecturas, 10 omitidas y los avisos del archivo', imp.status === 201 && a0.importacion?.filasImportadas === 50187 && a0.importacion?.filasOmitidas === 10 && a0.importacion?.origen === 'hanwei' && a0.importacion?.tipoExport === 'hanwei' && /fuera de secuencia/.test(a0.nota ?? ''), `${imp.status} en ${seg} s · ${JSON.stringify(a0.importacion ?? imp.datos).slice(0, 330)} · nota: ${a0.nota}`);
const P = (await sql`SELECT id FROM programas WHERE codigo='QAHW04'`)[0].id;
const porGas = await sql`SELECT gas, unidad, count(*)::int n, max(valor)::float8 mx, min(fecha_local)::text a, max(fecha_local)::text b, count(*) FILTER (WHERE evento IS NOT NULL)::int ev FROM gas_lecturas WHERE programa_id=${P} GROUP BY 1,2 ORDER BY 1`;
// Verdad independiente: se recalcula del .xls sin usar el parser.
const d = X.utils.sheet_to_json(X.read(real).Sheets.Sheet1, { header: 1, defval: '', raw: true }).slice(1).filter((r) => r[4] && !/\/202[67] /.test(r[8]));
const iso = (s) => { const m = /^(\d+)\/(\d+)\/(\d+) (\d+):(\d+):(\d+)$/.exec(s); return `${m[3]}-${m[2].padStart(2, 0)}-${m[1].padStart(2, 0)} ${m[4].padStart(2, 0)}:${m[5]}:${m[6]}`; };
const esp = new Map(); for (const r of d) esp.set([r[4], iso(r[8]), Number(String(r[7]).replace(',', '.'))].join('|'), r[6] === 'Normal' ? null : 'Alarma ' + r[6]);
const enBd = await sql`SELECT gas, to_char(fecha_local,'YYYY-MM-DD HH24:MI:SS') t, valor::float8 v, evento, equipo, origen FROM gas_lecturas WHERE programa_id=${P}`;
let dif = 0, difEv = 0; for (const r of enBd) { const k = [r.gas, r.t, r.v].join('|'); if (!esp.has(k)) dif++; else if (esp.get(k) !== r.evento) difEv++; }
chk('HW-05', 'CA-1 · cada lectura de la base coincide con el .xls (gas, hora, valor y alarma), comparado sin usar el parser', enBd.length === esp.size && dif === 0 && difEv === 0 && enBd.every((r) => r.equipo === 'HW-S4' && r.origen === 'hanwei'), `${enBd.length} en la base, ${esp.size} en el archivo; distintas ${dif}; alarma distinta ${difEv}; ${porGas.map((g) => `${g.gas} ${g.unidad} ${g.n} máx ${g.mx} ev ${g.ev}`).join(' · ')}`);
const orig = await sql`SELECT tipo_mime m, tamano_bytes::int n, sha256 FROM gas_archivos_originales WHERE programa_id=${P}`;
const impId = a0.importacion?.id;
const desc = await fetch(`${API}${AD}/importaciones/${impId}/original`, { headers: { cookie: A.cookies } }); const buf = Buffer.from(await desc.arrayBuffer());
chk('HW-06', 'el original se guarda y se descarga idéntico, como Excel 97-2003', orig[0]?.m === 'application/vnd.ms-excel' && createHash('sha256').update(buf).digest('hex') === createHash('sha256').update(real).digest('hex'), `${desc.status} ${desc.headers.get('content-type')} ${buf.length} bytes`);
const re2 = await lote(A, AD + '/importar-lote', [['s4.xls', real]], { confirmarCadencia: 'true', detectores: JSON.stringify([{ clave: 'archivo:0', equipoId: (await lote(A, AD + '/revisar-detectores', [['s4.xls', real]])).datos.catalogo.find((c) => c.numeroSerie === 'HW-S4').id }]) });
const n2 = (await sql`SELECT count(*)::int n FROM gas_lecturas WHERE programa_id=${P}`)[0].n;
chk('HW-07', 'volver a subir el mismo archivo, eligiendo el detector del catálogo, no duplica lecturas', re2.status === 201 && n2 === 50187, `${re2.status} nuevas ${re2.datos.archivos?.[0]?.importacion?.filasImportadas} duplicadas ${re2.datos.archivos?.[0]?.importacion?.filasDuplicadas}; en la base ${n2}`);
const um = (await http(A, 'GET', AD + '/resumen')).datos.umbrales;
const eq = await sql`SELECT count(*)::int n FROM information_schema.columns WHERE table_name='gas_umbrales' AND column_name LIKE '%equipo%'`;
chk('HW-08', 'CA-2 · el export no trae límites y no se inventan límites del equipo', um.every((u) => !u.equipo || Object.values(u.equipo).every((v) => v === null || typeof v === 'string')), um.map((u) => `${u.gas}: norma ${u.limiteSuperior}/${u.evacuacion}; equipo ${JSON.stringify(u.equipo)}`).join(' · ') + ` (${eq[0].n} columnas de equipo)`);
const errores = [];
const xls = (filas) => { const w = X.utils.book_new(); X.utils.book_append_sheet(w, X.utils.aoa_to_sheet(filas), 'S'); return X.write(w, { type: 'buffer', bookType: 'biff8' }); };
const C = 'Channel, Gas, Unit, Alarm, Value, Date';
for (const [n, c, espera] of [['otro.xls', xls([['Nombre', 'Cargo'], ['Ana', 'x']]), C], ['incompleto.xls', xls([['Channel', 'Gas', 'Unit', 'Value'], ['0', 'CO', 'ppm', '1']]), 'Faltan: Alarm, Date'], ['csv.xls', Buffer.from('Time,CO (ppm)\n'), C], ['roto.xls', real.subarray(0, 5000), /dañado|columnas/], ['vacio.xls', xls([C.split(', ')]), C], ['s4.txt', real, '.xls (export de Hanwei)'], ['hanwei.xlsx', X.write((() => { const w = X.utils.book_new(); X.utils.book_append_sheet(w, X.utils.aoa_to_sheet([C.split(', '), ['0', 'CO', 'ppm', 'Normal', '0', '28/10/2025 14:20:55']]), 'S'); return w; })(), { type: 'buffer', bookType: 'xlsx' }), /./]]) {
  const r = await lote(B, AD + '/importar-lote', [[n, c]], { confirmarCadencia: 'true', detectores: det('HW-X') }); const m = JSON.stringify(r.datos.message ?? r.datos);
  errores.push([n, r.status, m, r.status === 400 && (espera instanceof RegExp ? espera.test(m) : m.includes(espera))]);
}
writeFileSync(S + 'errores.json', JSON.stringify(errores, null, 1));
chk('HW-09', 'CA-3 · los formatos no reconocidos se rechazan (400) diciendo qué columnas se esperaban, y no guardan nada', errores.every((e) => e[3]) && (await sql`SELECT count(*)::int n FROM gas_importaciones i JOIN programas p ON p.id=i.programa_id WHERE p.codigo='QAHW04B'`)[0].n === 0, errores.map((e) => `${e[0]} ${e[1]} ${e[2].slice(0, 110)}${e[3] ? '' : ' ✗'}`).join(' | '));
const mix = await lote(B, AD + '/importar-lote', [['h.xls', xls([C.split(', '), ['0', 'CO', 'ppm', 'Low', '30', '28/10/2025 14:20:55'], ['0', 'CO', 'ppm', 'Normal', '1', '28/10/2025 14:19:55']])], ['c.csv', csvGas('CO (ppm)', '28/10/2025', [[600, 1], [601, 2]])]], { confirmarCadencia: 'true', detectores: JSON.stringify([{ clave: 'archivo:0', numeroSerie: 'HW-M', registrar: true }, { clave: 'archivo:1', numeroSerie: 'CW-M', registrar: true }]) });
const eqB = await sql`SELECT DISTINCT l.equipo, l.origen FROM gas_lecturas l JOIN programas p ON p.id=l.programa_id WHERE p.codigo='QAHW04B' ORDER BY 1`;
chk('HW-10', 'un lote con Hanwei y Crowcon importa los dos, cada uno con su detector (todos los detectores en un solo lugar)', mix.status === 201 && JSON.stringify(eqB.map((e) => e.equipo + e.origen)) === JSON.stringify(['CW-Mcrowcon', 'HW-Mhanwei']), `${mix.status} ${JSON.stringify(eqB)} ${mix.status === 201 ? '' : JSON.stringify(mix.datos).slice(0, 200)}`);
const marca = await lote(B, AD + '/importar-lote', [['h.xls', xls([C.split(', '), ['0', 'CO', 'ppm', 'Normal', '3', '27/10/2025 14:20:55']])]], { confirmarCadencia: 'true', detectores: det('CW-M') });
chk('HW-11', 'no se puede asignar un archivo de Hanwei a un detector registrado como Crowcon', marca.status === 400, `${marca.status} ${JSON.stringify(marca.datos).slice(0, 120)}`);
const sup = await login('sup.qahw04b@qa-hu04.example.com');
const ps = await lote(sup, AD + '/revisar-detectores', [['s4.xls', real]]); const pc = await lote(sup, AD + '/revisar-detectores', [['c.csv', csvGas('CO (ppm)', '28/10/2025', [[600, 1]])]]); const p0 = await fetch(API + AD + '/importar-lote', { method: 'POST' });
chk('HW-12', 'permisos: sin sesión 401, y el .xls exige lo mismo que un .csv para el supervisor', p0.status === 401 && ps.status === pc.status, `sin sesión ${p0.status}; supervisor .xls ${ps.status}, .csv ${pc.status}`);
for (const r of ['/serie?equipo=HW-S4&gas=SO2&desde=2025-08-08T00:00:00&hasta=2025-08-08T23:59:59', '/serie?equipo=HW-S4&gas=CO', '/resumen', '/cobertura']) { const t = Date.now(); const x = await http(A, 'GET', AD + r); console.log('GET', r.slice(0, 60), x.status, Date.now() - t, 'ms', r.includes('SO2') ? JSON.stringify({ max: x.datos.exposicion?.pico, stel: x.datos.exposicion?.stel, eventos: x.datos.eventos?.length, alarmas: [...new Set(x.datos.eventos?.map((e) => e.evento))], limite: x.datos.umbral?.limiteSuperior }) : r === '/cobertura' ? JSON.stringify(x.datos).slice(0, 200) : ''); }
await sql.end(); guardar();
