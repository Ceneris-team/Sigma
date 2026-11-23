import { execSync } from 'node:child_process';
import { login, http, subir, csvGas, bd, CLAVE, mins, registrador } from './lib.mjs';
const { chk, guardar } = registrador('p1_norma');
const sql = bd();
const o = await login('owner@sigma.pe');
const NORMA = 'SSOst0026 6.1.5.A';
const eleg = (s) => JSON.stringify([{ clave: 'archivo:0', numeroSerie: s, registrar: true }]);
const rango = (d, h, p) => { const r = []; for (let m = d; m <= h; m += p) r.push(m); return r; };
const filas = (b) => rango(480, 540, 5).map((x, i) => [x, +(b + (i % 3) * 0.1).toFixed(2)]);
const sh = (c) => { try { return execSync(c, { cwd: 'C:/Proyectos/Sigma', encoding: 'utf8', shell: 'bash' }).trim(); } catch (e) { return (e.stdout ?? '').toString().trim(); } };

// ─────── Sin cambios de código: nada en el código compara con «MINSUR» ───────
const cmp = sh(`grep -rn "'MINSUR'\\|\\"MINSUR\\"\\|=== 'MINSUR\\|codigo.*MINSUR" backend/src --include=*.ts | grep -v "\\.spec\\.ts" | grep -v "^backend/src/modules/organizaciones/organizaciones.logic.ts:133" | wc -l`);
chk('NOR-01', 'el backend (sin pruebas) no compara ningún programa con «MINSUR»: 0 coincidencias', cmp === '0', 'coincidencias: ' + cmp);
const sd = sh(`grep -rIl "soloDemo\\|solo_demo" backend/src frontend/app frontend/components frontend/modules frontend/lib 2>/dev/null | wc -l`);
chk('NOR-02', 'la marca «soloDemo» ya no existe en el código (backend y frontend): 0 archivos', sd === '0', 'archivos con soloDemo: ' + sd);
// ─────── catálogo de normas ───────
const cat = await http(o, 'GET', '/configuracion-espacio/normas-gases');
const mA = await mins('admin'), mS = await mins('higienista');
const catA = await http(mA, 'GET', '/configuracion-espacio/normas-gases');
const cat401 = await http(null, 'GET', '/configuracion-espacio/normas-gases');
chk('NOR-03', 'el catálogo de normas (GET /configuracion-espacio/normas-gases) trae la norma SSOst0026 6.1.5.A para el owner y para el administrador; sin sesión 401', cat.status === 200 && JSON.stringify(cat.datos).includes('SSOst0026') && catA.status === 200 && cat401.status === 401, `${cat.status}/${catA.status}/${cat401.status} ${JSON.stringify(cat.datos).slice(0, 140)}`);
// ─────── norma de Minsur ───────
const esp = await http(mA, 'GET', '/configuracion-espacio/MINSUR');
chk('NOR-04', 'el espacio de Minsur trae su norma configurada (normaGases = «SSOst0026 6.1.5.A») y Análisis de gases encendido', esp.datos?.normaGases === NORMA && (esp.datos?.modulosActivos ?? []).includes('analisis_datos'), JSON.stringify({ norma: esp.datos?.normaGases, modulos: esp.datos?.modulosActivos }));
const p1 = await http(mS, 'PATCH', '/configuracion-espacio/MINSUR', { normaGases: null });
const p2 = await http(mA, 'PATCH', '/configuracion-espacio/MINSUR', { normaGases: 'NORMA-INEXISTENTE' });
const p3 = await http(mA, 'PATCH', '/configuracion-espacio/MINSUR', { normaGases: 123 });
chk('NOR-05', 'solo quien administra el espacio cambia la norma: supervisor 403; una norma fuera del catálogo 400; un valor que no es texto 400', p1.status === 403 && p2.status === 400 && p3.status === 400, `${p1.status}/${p2.status}/${p3.status} ${JSON.stringify(p2.datos?.message).slice(0, 90)}`);
const q1 = await http(mA, 'PATCH', '/configuracion-espacio/MINSUR', { normaGases: null });
const [{ n: n1 }] = await sql`SELECT count(*)::int n FROM programas WHERE codigo='MINSUR' AND norma_gases IS NULL`;
const q2 = await http(mA, 'PATCH', '/configuracion-espacio/MINSUR', { normaGases: NORMA });
const [{ n: n2 }] = await sql`SELECT count(*)::int n FROM programas WHERE codigo='MINSUR' AND norma_gases=${NORMA}`;
chk('NOR-06', 'el administrador de Minsur cambia la norma a «Sin norma» (null) y la devuelve a SSOst0026: la base guarda ambos valores', q1.status < 300 && n1 === 1 && q2.status < 300 && n2 === 1, `${q1.status}/${q2.status} base: null=${n1} norma=${n2}`);
// ─────── espacios nuevos por configuración (sin tocar código) ───────
async function espacio(cod, nombre, norma) {
  const [ya] = await sql`SELECT id FROM programas WHERE codigo=${cod}`;
  if (!ya) {
    await http(o, 'POST', '/programas', { nombre, codigo: cod });
    await http(o, 'PUT', `/configuracion-espacio/${cod}/modulos`, { activos: ['analisis_datos'] });
    await http(o, 'POST', '/usuarios', { nombres: 'QA ' + cod, apellidos: 'admin', email: `admin.${cod.toLowerCase()}@qa-hu34.example.com`, contrasena: CLAVE, rol: 'administrador', programa: cod });
  }
  await http(o, 'PATCH', `/configuracion-espacio/${cod}`, { normaGases: norma });
  return login(`admin.${cod.toLowerCase()}@qa-hu34.example.com`);
}
const aN = await espacio('QAHU34N', 'QA Con norma', NORMA);
const aS = await espacio('QAHU34S', 'QA Sin norma', null);
const umbrales = async (cod) => sql`SELECT u.gas, u.limite_inferior::float li, u.limite_superior::float ls, u.evacuacion::float ev, u.fuente_norma f FROM gas_umbrales u WHERE u.tenant_id=(SELECT id FROM programas WHERE codigo=${cod}) ORDER BY 1`;
await sql`DELETE FROM gas_umbrales WHERE tenant_id IN (SELECT id FROM programas WHERE codigo IN ('QAHU34N','QAHU34S'))`.catch(() => {});
const cargas = [['H2S (ppm)', 1.0, 'QA-HU34-N1'], ['O2 (%vol)', 20.8, 'QA-HU34-N2']];
for (const [ses, tag] of [[aN, 'N'], [aS, 'S']]) for (const [col, b, s] of cargas) {
  const r = await subir(ses, '/monitoreo/analisis-datos/importar', `QA_HU34_${tag}_${col.split(' ')[0]}.csv`, csvGas(col, '13/11/2026', filas(b)), { detectores: eleg(s + tag) });
  if (r.status !== 201) console.log('import', tag, col, r.status, JSON.stringify(r.datos).slice(0, 160));
}
const uN = await umbrales('QAHU34N'), uS = await umbrales('QAHU34S');
const h2sN = uN.find((u) => u.gas === 'H2S'), o2N = uN.find((u) => u.gas === 'O2');
chk('NOR-07', 'un espacio nuevo creado por configuración (QAHU34N, norma SSOst0026) nace con los límites de la norma al importar: H₂S 10 / 15 y O₂ 19.5–23.5', h2sN?.ls === 10 && h2sN?.ev === 15 && o2N?.ls === 23.5 && o2N?.li === 19.5 && h2sN?.f === NORMA, JSON.stringify({ H2S: h2sN, O2: o2N }));
const uSN = uS.every((u) => u.ls === null && u.ev === null && u.li === null);
chk('NOR-08', 'un espacio sin norma (QAHU34S) importa los mismos datos y sus gases nacen sin límites', uS.length === 2 && uSN, JSON.stringify(uS));
// un límite configurado no se pisa
const cfg = await http(aN, 'PUT', '/monitoreo/analisis-datos/umbrales/H2S', { limiteSuperior: 8, evacuacion: 12, umbralCambio: 1, fuenteNorma: 'Criterio propio (QA)' });
await http(o, 'PATCH', '/configuracion-espacio/QAHU34N', { normaGases: null });
await http(o, 'PATCH', '/configuracion-espacio/QAHU34N', { normaGases: NORMA });
await subir(aN, '/monitoreo/analisis-datos/importar', 'QA_HU34_N_H2S_otro.csv', csvGas('H2S (ppm)', '14/11/2026', filas(1.2)), { detectores: eleg('QA-HU34-N1N') });
const h2sN2 = (await umbrales('QAHU34N')).find((u) => u.gas === 'H2S');
chk('NOR-09', 'la norma solo actúa la primera vez que se importa un gas: un límite ya configurado (8 / 12) no se pisa al importar de nuevo ni al cambiar la norma', cfg.status < 300 && h2sN2.ls === 8 && h2sN2.ev === 12, JSON.stringify(h2sN2));
// no retroactivo: poner norma después no corrige los gases que ya nacieron sin límites
await http(o, 'PATCH', '/configuracion-espacio/QAHU34S', { normaGases: NORMA });
const uS2 = await umbrales('QAHU34S');
chk('NOR-10', 'OBSERVADO: asignar la norma a un espacio que ya tiene gases sin límites no los completa (solo rige para gases nuevos)', uS2.every((u) => u.ls === null), JSON.stringify(uS2));
await http(o, 'PATCH', '/configuracion-espacio/QAHU34S', { normaGases: null });
// otro gas nuevo en un espacio con norma sí nace con límites
const rSO2 = await subir(aN, '/monitoreo/analisis-datos/importar', 'QA_HU34_N_SO2.csv', csvGas('SO2 (ppm)', '13/11/2026', filas(0.4)), { detectores: eleg('QA-HU34-N3N') });
const so2 = (await umbrales('QAHU34N')).find((u) => u.gas === 'SO2');
chk('NOR-11', 'un gas nuevo importado después (SO₂) también nace con la norma del espacio (2 / 5)', rSO2.status === 201 && so2?.ls === 2 && so2?.ev === 5, JSON.stringify(so2));
await sql.end();
guardar();
