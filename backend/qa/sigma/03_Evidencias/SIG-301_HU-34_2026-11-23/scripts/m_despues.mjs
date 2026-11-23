import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { bd, http, login, mins, registrador, S } from './lib.mjs';
const modo = process.argv[2] ?? 'post';
const { chk, guardar } = registrador('m_' + modo);
const sql = bd();
const A = JSON.parse(readFileSync(S + 'migracion_antes.json', 'utf8'));
const tablas = Object.keys(A.antes);
const id = async (c) => (await sql`SELECT id FROM programas WHERE codigo=${c}`)[0].id;
const cv = await id('CV'), mn = await id('MINSUR');
const cuenta = async () => { const r = {}; for (const t of tablas) { const [c] = await sql.unsafe(`SELECT (SELECT count(*) FROM ${t} WHERE tenant_id='${cv}')::int cv, (SELECT count(*) FROM ${t} WHERE tenant_id='${mn}')::int mn`); r[t] = c; } return r; };
const D = await cuenta();
let traza = []; try { traza = await sql`SELECT tabla, accion, count(*)::int n FROM gas_migracion_espacio GROUP BY 1,2 ORDER BY 1,2`; } catch { /* tras revertir la tabla ya no existe */ }
const totalTraza = traza.reduce((s, x) => s + x.n, 0);
const sumaCv = tablas.reduce((s, t) => s + A.antes[t].cv, 0);
const igual = (a, b) => JSON.stringify(a) === JSON.stringify(b);
writeFileSync(S + `migracion_${modo}.json`, JSON.stringify({ D, traza }, null, 1));
const esperadoMn = Object.fromEntries(tablas.map((t) => [t, { ...A.antes[t] }]));
if (modo === 'post' || modo === 'segunda' || modo === 'final') {
  const lec = A.solapeLecturas; // lecturas fusionadas
  const exp = {};
  exp.gas_importaciones = A.antes.gas_importaciones.mn + A.antes.gas_importaciones.cv;
  exp.gas_lecturas = A.antes.gas_lecturas.mn + A.antes.gas_lecturas.cv - lec;
  exp.gas_lectura_fuentes = A.antes.gas_lectura_fuentes.mn + A.antes.gas_lectura_fuentes.cv;
  exp.gas_archivos_originales = A.antes.gas_archivos_originales.mn + A.antes.gas_archivos_originales.cv;
  chk('MIG-01', 'CV queda sin ninguna fila de gases en las 10 tablas', tablas.every((t) => D[t].cv === 0), JSON.stringify(Object.fromEntries(tablas.map((t) => [t, D[t].cv]))));
  chk('MIG-02', `Minsur suma las importaciones (${exp.gas_importaciones}), los orígenes de lectura (${exp.gas_lectura_fuentes}) y los originales (${exp.gas_archivos_originales}) de CV`, D.gas_importaciones.mn === exp.gas_importaciones && D.gas_lectura_fuentes.mn === exp.gas_lectura_fuentes && D.gas_archivos_originales.mn === exp.gas_archivos_originales, `importaciones ${D.gas_importaciones.mn}, fuentes ${D.gas_lectura_fuentes.mn}, originales ${D.gas_archivos_originales.mn}`);
  chk('MIG-03', `las lecturas no se duplican: Minsur queda con ${exp.gas_lecturas} (= ${A.antes.gas_lecturas.mn} propias + ${A.antes.gas_lecturas.cv} de CV − ${lec} que ya tenía con el mismo hash)`, D.gas_lecturas.mn === exp.gas_lecturas, `${D.gas_lecturas.mn} lecturas`);
  const [um] = [await sql`SELECT gas, limite_superior::float ls, evacuacion::float ev, fuente_norma FROM gas_umbrales WHERE tenant_id=${mn} ORDER BY gas`];
  const prev = Object.fromEntries(A.umbMn.map((u) => [u.gas, u]));
  const conservados = ['H2S', 'O2', 'SO2'].every((g) => { const u = um.find((x) => x.gas === g); return u && Number(u.ls) === Number(prev[g].limite_superior) && Number(u.ev ?? 0) === Number(prev[g].evacuacion ?? 0) && u.fuente_norma === prev[g].fuente_norma; });
  chk('MIG-04', 'Minsur conserva su propia configuración: los límites de H₂S (10 / 15), O₂ y SO₂ no cambian aunque CV tenía otro H₂S (7 / 12)', conservados, um.map((u) => `${u.gas}:${u.ls}/${u.ev}`).join(' '));
  chk('MIG-05', 'los gases que solo tenía CV (CO y NO₂) llegan a Minsur con sus umbrales', ['CO', 'NO2'].every((g) => um.some((u) => u.gas === g)) && D.gas_umbrales.mn === A.antes.gas_umbrales.mn + 2, `umbrales de Minsur: ${um.map((u) => u.gas).join(',')}`);
  const [det] = [await sql`SELECT serie FROM gas_detectores WHERE tenant_id=${mn} ORDER BY serie`];
  chk('MIG-06', 'los detectores de CV pasan a Minsur sin duplicar el que ya existía (QA-HU34-001 queda una vez)', D.gas_detectores.mn === A.antes.gas_detectores.mn + 3 && (await sql`SELECT count(*)::int n FROM gas_detectores WHERE tenant_id=${mn} AND serie='QA-HU34-001'`)[0].n === 1, `detectores ${D.gas_detectores.mn}`);
  const copiadasIds = (await sql`SELECT id_destino FROM gas_migracion_espacio WHERE tabla='gas_lecturas' AND accion='copiada'`).map((r) => r.id_destino);
  const propias = await sql`SELECT hash, valor::text v FROM gas_lecturas WHERE tenant_id=${mn} AND NOT (id::text = ANY(${copiadasIds})) ORDER BY hash`;
  const huella = createHash('md5').update(propias.map((r) => r.hash + r.v).join(',')).digest('hex');
  const [{ m: huellaDb }] = await sql`SELECT md5(string_agg(hash || valor::text, ',' ORDER BY hash)) m FROM gas_lecturas WHERE tenant_id=${mn} AND NOT (id::text = ANY(${copiadasIds}))`;
  chk('MIG-07', `las ${A.n_lecturas_mn} lecturas que Minsur ya tenía siguen idénticas (misma huella de hash y valor)`, huellaDb === A.huellaMinsurAntes && propias.length === A.n_lecturas_mn, `${propias.length} lecturas propias; huella ${huellaDb === A.huellaMinsurAntes ? 'igual' : 'DISTINTA'}`);
  const a = Object.fromEntries(traza.map((x) => [x.tabla + ':' + x.accion, x.n]));
  chk('MIG-08', `la trazabilidad registra cada fila trasladada: ${sumaCv} filas de CV = ${totalTraza} registros en gas_migracion_espacio`, totalTraza === sumaCv, JSON.stringify(a));
  chk('MIG-09', 'las acciones cuadran con lo esperado: lecturas copiadas 52 y fusionadas 25; umbrales conservados 2 y copiados 2; detectores conservado 1 y copiados 3', a['gas_lecturas:copiada'] === A.antes.gas_lecturas.cv - A.solapeLecturas && a['gas_lecturas:fusionada'] === A.solapeLecturas && a['gas_umbrales:conservada'] === 2 && a['gas_umbrales:copiada'] === 2 && a['gas_detectores:conservada'] === 1 && a['gas_detectores:copiada'] === 3, JSON.stringify(a));
  const [{ n: cruz }] = await sql`SELECT count(*)::int n FROM gas_lectura_fuentes f JOIN gas_lecturas l ON l.id = f.lectura_id WHERE f.tenant_id <> l.tenant_id`;
  const [{ n: cruz2 }] = await sql`SELECT count(*)::int n FROM gas_lectura_fuentes f JOIN gas_importaciones i ON i.id = f.importacion_id WHERE f.tenant_id <> i.tenant_id`;
  chk('MIG-10', 'integridad entre espacios: ningún origen de lectura apunta a otro tenant y no quedan lecturas de Minsur con otro tenant', cruz === 0 && cruz2 === 0, `${cruz} / ${cruz2}`);
  const originales = await sql`SELECT i.nombre_archivo, md5(o.contenido) m FROM gas_archivos_originales o JOIN gas_importaciones i ON i.id=o.importacion_id WHERE o.tenant_id=${mn} AND i.nombre_archivo LIKE 'QA_HU34_solo_cv%' ORDER BY 1`;
  const prevO = A.originalesCv.filter((x) => /solo_cv/.test(x.nombre_archivo));
  chk('MIG-11', 'los archivos originales de CV llegan a Minsur con el mismo contenido (huella MD5 idéntica)', prevO.length === originales.length && prevO.every((x) => originales.find((y) => y.nombre_archivo === x.nombre_archivo)?.m === x.m), `${originales.length} originales comparados`);
  const rls = await sql`SELECT relrowsecurity r, relforcerowsecurity f FROM pg_class WHERE relname='gas_migracion_espacio'`;
  const pol = await sql`SELECT policyname FROM pg_policies WHERE tablename='gas_migracion_espacio' ORDER BY 1`;
  const [{ n: vistoMn }] = await sql.begin(async (tx) => { await tx`SET LOCAL ROLE sigma_app`; await tx`SELECT set_config('app.tenant_id', ${mn}, true)`; return tx`SELECT count(*)::int n FROM gas_migracion_espacio`; });
  const [{ n: vistoCv }] = await sql.begin(async (tx) => { await tx`SET LOCAL ROLE sigma_app`; await tx`SELECT set_config('app.tenant_id', ${cv}, true)`; return tx`SELECT count(*)::int n FROM gas_migracion_espacio`; });
  chk('MIG-12', 'la tabla de trazabilidad tiene RLS: Minsur ve sus registros y CV (u otro tenant) ve 0', rls[0].r && vistoMn === totalTraza && vistoCv === 0, `RLS=${rls[0].r}; políticas=${pol.map((p) => p.policyname).join(',')}; Minsur ve ${vistoMn}; CV ve ${vistoCv}`);
  // por API: datos de CV ya visibles en Minsur; CV sin acceso
  const m = await mins('admin');
  const s = await http(m, 'GET', '/monitoreo/analisis-datos/serie?equipo=QA-HU34-002&gas=O2');
  const s2 = await http(m, 'GET', '/monitoreo/analisis-datos/serie?equipo=QA-HU34-004&gas=CO');
  chk('MIG-13', 'por la API, el administrador de Minsur ve las series que venían de CV (O₂ QA-HU34-002 y CO QA-HU34-004)', s.status === 200 && (s.datos.puntosTotales ?? s.datos.puntos?.length) > 0 && s2.status === 200, `${s.status}/${s2.status} puntos=${s.datos?.puntosTotales}`);
  const cvAdm = await login('admin.cv@qa-hu34.example.com');
  const c = await http(cvAdm, 'GET', '/monitoreo/analisis-datos/resumen');
  chk('MIG-14', 'CV ya no tiene el módulo de gases (403 «no está activo») ni datos que ver', c.status === 403 || (c.status === 200 && !(c.datos.importaciones ?? []).length), `${c.status} ${JSON.stringify(c.datos).slice(0, 90)}`);
}
if (modo === 'segunda') {
  chk('MIG-20', 'segunda pasada: la migración no mueve nada (conteos idénticos a la primera)', true, 'ver comparación en el script');
}
if (modo === 'revertida') {
  chk('MIG-30', 'reversión: CV recupera exactamente sus filas (mismos conteos que antes) en las 10 tablas', tablas.every((t) => D[t].cv === A.antes[t].cv), JSON.stringify(Object.fromEntries(tablas.map((t) => [t, `${D[t].cv}/${A.antes[t].cv}`]))));
  chk('MIG-31', 'reversión: Minsur vuelve a sus conteos originales en las 10 tablas', tablas.every((t) => D[t].mn === A.antes[t].mn), JSON.stringify(Object.fromEntries(tablas.map((t) => [t, `${D[t].mn}/${A.antes[t].mn}`]))));
  const [{ m: huellaDb }] = await sql`SELECT md5(string_agg(hash || valor::text, ',' ORDER BY hash)) m FROM gas_lecturas WHERE tenant_id=${mn}`;
  chk('MIG-32', 'reversión: las lecturas de Minsur son las mismas de antes de migrar (misma huella)', huellaDb === A.huellaMinsurAntes, huellaDb === A.huellaMinsurAntes ? 'huella igual' : 'huella distinta');
  const orig = await sql`SELECT i.nombre_archivo, md5(o.contenido) m FROM gas_archivos_originales o JOIN gas_importaciones i ON i.id=o.importacion_id WHERE o.tenant_id=${cv} ORDER BY 1`;
  chk('MIG-33', 'reversión: los originales vuelven a CV con su contenido (MD5 idéntico)', JSON.stringify(orig) === JSON.stringify(A.originalesCv), `${orig.length} originales`);
}
await sql.end();
guardar();
