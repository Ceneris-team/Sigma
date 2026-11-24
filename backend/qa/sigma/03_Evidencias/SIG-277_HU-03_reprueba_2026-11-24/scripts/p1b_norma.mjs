// HU-03 · norma de gases por cliente: catálogo por espacio, evaluación con la norma del espacio y estado del código (UMBRALES_REFERENCIA).
import { execSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { login, http, subir, csvGas, bd, CLAVE, registrador, S } from './lib.mjs';
const { chk, guardar } = registrador('p1b_norma');
const sql = bd();
const o = await login('owner@sigma.pe');
const NORMA = 'SSOst0026 6.1.5.A';
const sh = (c) => { try { return execSync(c, { cwd: 'C:/Proyectos/Sigma', encoding: 'utf8', shell: 'bash' }).trim(); } catch (e) { return (e.stdout ?? '').toString().trim(); } };
const eleg = (s) => JSON.stringify([{ clave: 'archivo:0', numeroSerie: s, registrar: true }]);
const rango = (d, h, p) => { const r = []; for (let m = d; m <= h; m += p) r.push(m); return r; };
const U = 'backend/src/modules/analisis-gases/umbrales/analisis-datos-umbrales.ts';

// ───────── CA-2: la tabla duplicada ─────────
const enCodigo = sh(`grep -rl "UMBRALES_REFERENCIA" backend/src --include=*.ts | grep -v "\.spec\.ts"`);
chk('NRM-01', 'CA-2 · «UMBRALES_REFERENCIA» ya no existe en el código productivo (solo en pruebas o comentarios): archivos de código que aún la nombran: ' + (enCodigo ? enCodigo.split('\n').length : 0), enCodigo === '', `archivos: ${enCodigo || 'ninguno'}`);
const mig = sh(`grep -c "SSOst0026 6.1.5.A" backend/drizzle/0079_gas_umbrales_setpoints.sql`);
const mig2 = sh(`grep -cE "30000|19\.5|23\.5" backend/drizzle/0079_gas_umbrales_setpoints.sql`);
chk('NRM-02', 'CA-2 · la migración 0079 ya no siembra valores de la norma (solo estructura): filas con «SSOst0026 6.1.5.A»: ' + mig + ', con valores de gases: ' + mig2, Number(mig) === 0 && Number(mig2) === 0, `0079: fuente ${mig}, valores ${mig2}`);
const contrato = sh(`grep -c "dicen lo mismo" backend/src/modules/analisis-gases/analisis-datos-umbrales-referencia.contrato.spec.ts`);
chk('NRM-03', 'CA-2 · la prueba que obligaba a mantener sincronizadas las dos copias (CP-109 «dicen lo mismo») ya no existe', Number(contrato) === 0, `apariciones: ${contrato}`);
const otras = sh(`grep -ln "30000" backend/drizzle/*.sql | tr '\n' ' '`);
writeFileSync(S + 'migraciones_con_valores_de_norma.txt', otras);
const catal = sh(`grep -c "30000" backend/src/modules/analisis-gases/umbrales/normas-gases.catalogo.ts`);
chk('NRM-04', 'CA-2 (observación) · los valores quedan en un solo lugar de código (el catálogo de plantillas «normas-gases.catalogo.ts») y en migraciones históricas ya desplegadas: ' + otras.trim().split(/\s+/).join(', '), Number(catal) >= 1 && !otras.includes('0079'), `catálogo: ${catal} aparición(es) de 30000; migraciones: ${otras.trim()}`);

// ───────── Espacios de prueba (por configuración) ─────────
async function espacio(cod, nombre, norma) {
  const [ya] = await sql`SELECT id FROM programas WHERE codigo=${cod}`;
  if (!ya) {
    await http(o, 'POST', '/programas', { nombre, codigo: cod, presetFicha: 'sm' });
    const mods = (await sql`SELECT array_agg(pm.modulo_clave) a FROM programa_modulos pm JOIN programas p ON p.id=pm.programa_id WHERE p.codigo=${cod} AND pm.activo`)[0].a;
    await http(o, 'PUT', `/configuracion-espacio/${cod}/modulos`, { activos: [...new Set([...(mods ?? []), 'analisis_datos'])] });
    for (const [n, rol] of [['admin', 'administrador'], ['sup', 'supervisor']]) await http(o, 'POST', '/usuarios', { nombres: 'QA ' + n, apellidos: cod, email: `${n}.${cod.toLowerCase()}@qa-hu03.example.com`, contrasena: CLAVE, rol, programa: cod });
  }
  await http(o, 'PATCH', `/configuracion-espacio/${cod}`, { normaGases: norma });
  return { admin: await login(`admin.${cod.toLowerCase()}@qa-hu03.example.com`), sup: await login(`sup.${cod.toLowerCase()}@qa-hu03.example.com`) };
}
const N = await espacio('QAHU03N', 'QA Con norma', NORMA);
const S0 = await espacio('QAHU03S', 'QA Sin norma', null);
const C = await espacio('QAHU03C', 'QA Norma propia', NORMA);
const AD = '/monitoreo/analisis-datos';
const umbrales = async (ses) => (await http(ses, 'GET', AD + '/resumen')).datos.umbrales ?? [];

// ───────── CA-1: catálogo de normas y catálogo por espacio ─────────
const cat = await http(o, 'GET', '/configuracion-espacio/normas-gases');
chk('NRM-10', 'CA-1 · el catálogo de normas (GET /configuracion-espacio/normas-gases) lista cada norma con su clave, etiqueta y los gases que cubre', cat.status === 200 && cat.datos.length >= 1 && ['clave', 'etiqueta', 'gases'].every((k) => k in cat.datos[0]), `${cat.datos.length} norma(s): ${cat.datos.map((n) => n.clave + ' (' + n.gases.length + ' gases)').join('; ')}`);
chk('NRM-11', 'CA-1 · OBSERVADO: el catálogo no es administrable por API ni por pantalla (hay una sola norma y vive en el código, igual que sus valores); el espacio solo elige una de ellas', cat.datos.length === 1, 'normas en el catálogo: ' + cat.datos.length);
// CP-018: los siete gases del caso, importados en el espacio con la norma
const CP018 = { H2S: ['H2S (ppm)', null, 10, 15, 15, 10], CL2: ['CL2 (ppm)', null, 0.5, 1, null, null], SO2: ['SO2 (ppm)', null, 2, 5, 5, 2], CO2: ['CO2 (ppm)', null, 5000, 30000, null, null], O2: ['O2 (%vol)', 19.5, 23.5, null, null, null], NH3: ['NH3 (ppm)', null, 25, 35, null, null], CO: ['CO (ppm)', null, 25, 50, null, 25] };
const falloImp = [];
for (const [gas, [col]] of Object.entries(CP018)) {
  const r = await subir(N.admin, AD + '/importar', `QA_HU03_N_${gas}.csv`, csvGas(col, '18/11/2026', rango(480, 540, 5).map((m, i) => [m, +(1 + (i % 3) * 0.1).toFixed(1)])), { detectores: eleg('QA-HU03-N-' + gas) });
  if (r.status !== 201) falloImp.push(gas + ':' + r.status + ' ' + JSON.stringify(r.datos).slice(0, 100));
}
const uN = await umbrales(N.admin);
chk('NRM-12', 'CA-1 · en un espacio con la norma, cada gas nace con su catálogo propio: gas, unidad, límites, evacuación, STEL, TWA y fuente (campos presentes en los 7 gases del CP-018)', falloImp.length === 0 && ['gas', 'unidad', 'limiteInferior', 'limiteSuperior', 'evacuacion', 'stel', 'twa', 'fuenteNorma'].every((k) => uN.every((u) => k in u)) && uN.length === 7, falloImp.length ? falloImp.join(' | ') : `gases: ${uN.map((u) => u.gas).join(',')}`);
// CA-3 · CP-018: valores
const dif = [];
for (const [gas, [, li, ls, ev, stel, twa]] of Object.entries(CP018)) {
  const u = uN.find((x) => x.gas === gas);
  const ok = u && (u.limiteInferior ?? null) === li && (u.limiteSuperior ?? null) === ls && (u.evacuacion ?? null) === ev && (u.stel ?? null) === stel && (u.twa ?? null) === twa && (gas === 'O2' ? /pendiente de fuente validada/.test(u.fuenteNorma ?? '') : u.fuenteNorma === NORMA);
  if (!ok) dif.push(`${gas}: esperado ${[li, ls, ev, stel, twa]} obtenido ${u ? [u.limiteInferior, u.limiteSuperior, u.evacuacion, u.stel, u.twa] : 'sin fila'}`);
}
chk('NRM-13', 'CA-3 · CP-018 reverificado contra la norma del espacio: H₂S 10/15, Cl₂ 0.5/1, SO₂ 2/5, CO₂ 5000/30000, O₂ 19.5–23.5, NH₃ 25/35 y CO 25/50 (con sus STEL, TWA y fuente SSOst0026 6.1.5.A)', dif.length === 0, dif.length ? dif.join(' | ') : '7 gases coinciden con la tabla del caso');
const o2 = uN.find((u) => u.gas === 'O2');
chk('NRM-14', 'CA-3 · OBS-02: la fuente del O₂ ya no atribuye el máximo a 6.1.5.A sin aclarar: ahora dice «' + (o2?.fuenteNorma) + '»', /pendiente de fuente validada/.test(o2?.fuenteNorma ?? '') && /19\.5|19,5/.test(String(o2?.limiteInferior)) , `fuente del O₂: ${o2?.fuenteNorma}; límites ${o2?.limiteInferior}–${o2?.limiteSuperior}`);
// espacio sin norma: gases sin límites
for (const gas of ['H2S', 'O2']) await subir(S0.admin, AD + '/importar', `QA_HU03_S_${gas}.csv`, csvGas(CP018[gas][0], '18/11/2026', rango(480, 540, 5).map((m, i) => [m, +(1 + (i % 3) * 0.1).toFixed(1)])), { detectores: eleg('QA-HU03-S-' + gas) });
const uS = await umbrales(S0.admin);
chk('NRM-15', 'CA-4 (API) · en un espacio sin norma los gases se registran con todos los límites en null (sin umbral): H₂S y O₂', uS.length === 2 && uS.every((u) => u.limiteInferior === null && u.limiteSuperior === null && u.evacuacion === null && u.stel === null && u.twa === null), JSON.stringify(uS.map((u) => ({ gas: u.gas, ls: u.limiteSuperior, ev: u.evacuacion, fuente: u.fuenteNorma }))));
// ───── Un administrador edita los umbrales de SU espacio ─────
for (const gas of ['H2S']) await subir(C.admin, AD + '/importar', `QA_HU03_C_${gas}.csv`, csvGas('H2S (ppm)', '18/11/2026', rango(480, 540, 5).map((m, i) => [m, 1])), { detectores: eleg('QA-HU03-C-' + gas) });
const edit = await http(C.admin, 'PUT', AD + '/umbrales/H2S', { limiteSuperior: 3, evacuacion: 6, stel: 6, twa: 3, umbralCambio: 1, fuenteNorma: 'Norma interna del cliente QA v1 §4' });
const uC = (await umbrales(C.admin)).find((u) => u.gas === 'H2S');
const uN2 = (await umbrales(N.admin)).find((u) => u.gas === 'H2S');
chk('NRM-16', 'CA-1 · el administrador carga los umbrales de su propia norma con su fuente (H₂S 3/6, STEL 6, TWA 3, «Norma interna del cliente QA v1 §4») y quedan solo en su espacio: el espacio con la norma SSOst0026 conserva 10/15', edit.status < 300 && uC.limiteSuperior === 3 && uC.evacuacion === 6 && uC.fuenteNorma === 'Norma interna del cliente QA v1 §4' && uN2.limiteSuperior === 10 && uN2.evacuacion === 15, `${edit.status} · propio: ${uC?.limiteSuperior}/${uC?.evacuacion} (${uC?.fuenteNorma}) · SSO: ${uN2?.limiteSuperior}/${uN2?.evacuacion}`);
const p1 = await http(C.sup, 'PUT', AD + '/umbrales/H2S', { limiteSuperior: 4, evacuacion: 8, umbralCambio: 1 });
const p2 = await http(N.admin, 'PUT', AD + '/umbrales/H2S', { limiteSuperior: 4, evacuacion: 8, umbralCambio: 1 });
const p3 = await http(null, 'PUT', AD + '/umbrales/H2S', { limiteSuperior: 4, evacuacion: 8, umbralCambio: 1 });
const uCdespues = (await umbrales(C.admin)).find((u) => u.gas === 'H2S');
chk('NRM-17', 'CA-1 · permisos: el supervisor no edita la norma (403), el administrador de otro espacio solo toca el suyo (el cambio no llega a QAHU03C) y sin sesión 401', p1.status === 403 && p3.status === 401 && uCdespues.limiteSuperior === 3, `supervisor ${p1.status}; administrador de otro espacio ${p2.status} (QAHU03C sigue en ${uCdespues.limiteSuperior}); sin sesión ${p3.status}`);

const neg = {};
for (const campo of ['limiteInferior', 'limiteSuperior', 'evacuacion', 'holgura', 'stel', 'twa']) neg[campo] = (await http(C.admin, 'PUT', AD + '/umbrales/H2S', { limiteSuperior: 3, evacuacion: 6, umbralCambio: 1, [campo]: -1 })).status;
const unidadNula = (await http(C.admin, 'PUT', AD + '/umbrales/H2S', { limiteSuperior: 3, evacuacion: 6, umbralCambio: 1, unidad: '   ' })).status;
const tras = (await umbrales(C.admin)).find((u) => u.gas === 'H2S');
chk('NRM-18c', 'DEF-HU03-01 corregido en los 6 campos: límite inferior, superior, evacuación, holgura, STEL y TWA negativos se rechazan (400) y una unidad en blanco también; lo guardado no cambia', Object.values(neg).every((x) => x === 400) && unidadNula === 400 && tras.limiteSuperior === 3, JSON.stringify({ ...neg, unidadBlanco: unidadNula, guardadoLS: tras.limiteSuperior }));
// registrar un gas ANTES de importar lecturas (SIG-274)
const R = await espacio('QAHU03R', 'QA Gas sin lecturas', null);
const reg = await http(R.admin, 'PUT', AD + '/umbrales/CO', { unidad: 'ppm', limiteSuperior: 25, evacuacion: 50, stel: 50, twa: 25, umbralCambio: 5, fuenteNorma: 'Norma del cliente QA §1' });
const uR = (await umbrales(R.admin)).find((u) => u.gas === 'CO');
const nLect = (await sql`SELECT count(*)::int n FROM gas_lecturas l JOIN programas p ON p.id=l.programa_id WHERE p.codigo='QAHU03R'`)[0].n;
chk('NRM-22', 'CA-1 (SIG-274) · el administrador registra un gas con unidad, límites, evacuación, STEL, TWA y fuente ANTES de importar lecturas (el espacio tiene 0 lecturas)', reg.status < 300 && uR?.limiteSuperior === 25 && uR?.unidad === 'ppm' && uR?.fuenteNorma === 'Norma del cliente QA §1' && nLect === 0, `${reg.status} ${JSON.stringify(reg.datos).slice(0, 120)} · lecturas ${nLect} · resumen: ${JSON.stringify(uR)?.slice(0, 160)}`);
await http(N.admin, 'PUT', AD + '/umbrales/H2S', { limiteSuperior: 10, evacuacion: 15, stel: 15, twa: 10, umbralCambio: 1, fuenteNorma: NORMA });
const v = {};
v.negativo = (await http(C.admin, 'PUT', AD + '/umbrales/H2S', { limiteSuperior: -1, umbralCambio: 1 })).status;
v.evacMenor = (await http(C.admin, 'PUT', AD + '/umbrales/H2S', { limiteSuperior: 10, evacuacion: 5, umbralCambio: 1 })).status;
v.fuenteLarga = (await http(C.admin, 'PUT', AD + '/umbrales/H2S', { limiteSuperior: 3, evacuacion: 6, umbralCambio: 1, fuenteNorma: 'x'.repeat(121) })).status;
v.sinCambio = (await http(C.admin, 'PUT', AD + '/umbrales/H2S', { limiteSuperior: 3, evacuacion: 6 })).status;
v.gasRaro = (await http(C.admin, 'PUT', AD + '/umbrales/XYZ', { limiteSuperior: 3, umbralCambio: 1 })).status;
const { negativo, ...otras4 } = v;
chk('NRM-18', 'CA-1 · validaciones de la norma propia: evacuación menor que el límite, fuente de más de 120 caracteres, falta de umbral de cambio y gas desconocido se rechazan (4xx)', Object.values(otras4).every((s) => s >= 400 && s < 500), JSON.stringify(otras4));
chk('NRM-18b', 'CA-1 · DEFECTO: un límite superior negativo (-1 ppm) debe rechazarse con 4xx y no guardarse', negativo >= 400 && negativo < 500, `PUT con limiteSuperior -1 → ${negativo}; guardado: ${(await umbrales(C.admin)).find((u) => u.gas === 'H2S').limiteSuperior}`);
await http(C.admin, 'PUT', AD + '/umbrales/H2S', { limiteSuperior: 3, evacuacion: 6, stel: 6, twa: 3, umbralCambio: 1, fuenteNorma: 'Norma interna del cliente QA v1 §4' });

// ───── Evaluación de las lecturas con la norma de cada espacio ─────
const base = 4.0; const datos = rango(480, 960, 5).map((m) => [m, m >= 600 && m <= 625 ? 12 : m >= 720 && m <= 740 ? 20 : base]);
for (const [ses, tag] of [[N.admin, 'N'], [C.admin, 'C'], [S0.admin, 'S']]) await subir(ses, AD + '/importar', `QA_HU03_${tag}_eval.csv`, csvGas('H2S (ppm)', '19/11/2026', datos), { detectores: eleg('QA-HU03-EV-' + tag) });
const serie = async (ses, tag) => (await http(ses, 'GET', `${AD}/serie?equipo=QA-HU03-EV-${tag}&gas=H2S`)).datos;
const sN = await serie(N.admin, 'N'), sC = await serie(C.admin, 'C'), sS = await serie(S0.admin, 'S');
const fuera = (s) => (s.horas ?? []).filter((h) => h.maximo > (s.umbral?.limiteSuperior ?? Infinity)).length;
const maxStel = (s) => s.exposicion?.stel?.maximo ?? s.exposicion?.stelMaximo ?? s.exposicion?.stel ?? null;
writeFileSync(S + 'evaluacion_por_espacio.json', JSON.stringify({ N: { umbral: sN.umbral, fuera: fuera(sN), expo: sN.exposicion }, C: { umbral: sC.umbral, fuera: fuera(sC), expo: sC.exposicion }, S: { umbral: sS.umbral, fuera: fuera(sS) } }, null, 1));
chk('NRM-19', 'CA-1/CA-3 · los mismos datos se evalúan con la norma de cada espacio: con SSOst0026 (10/15) solo las 2 horas de los picos salen fuera de límite; con la norma propia (3/6) las 8 horas (línea base 4 ppm); sin norma ninguna', fuera(sN) === 2 && fuera(sC) >= 8 && fuera(sS) === 0, `fuera de límite: SSOst0026 ${fuera(sN)}, norma propia ${fuera(sC)}, sin norma ${fuera(sS)}`);
chk('NRM-20', 'CA-1 · la serie informa el umbral que usó (límite, evacuación, STEL, TWA y fuente) de la norma del espacio: SSOst0026 → 10/15/15/10; propia → 3/6/6/3; sin norma → null', sN.umbral?.limiteSuperior === 10 && sN.umbral?.evacuacion === 15 && sC.umbral?.limiteSuperior === 3 && sC.umbral?.evacuacion === 6 && sS.umbral?.limiteSuperior == null, JSON.stringify({ N: [sN.umbral?.limiteSuperior, sN.umbral?.evacuacion, sN.umbral?.stel, sN.umbral?.twa], C: [sC.umbral?.limiteSuperior, sC.umbral?.evacuacion, sC.umbral?.stel, sC.umbral?.twa], S: [sS.umbral?.limiteSuperior] }));
const alN = await http(N.admin, 'GET', `${AD}/alarmas?equipo=QA-HU03-EV-N&gas=H2S&desde=2026-11-19T08:00&hasta=2026-11-19T16:00`);
const alC = await http(C.admin, 'GET', `${AD}/alarmas?equipo=QA-HU03-EV-C&gas=H2S&desde=2026-11-19T08:00&hasta=2026-11-19T16:00`);
const alS = await http(S0.admin, 'GET', `${AD}/alarmas?equipo=QA-HU03-EV-S&gas=H2S&desde=2026-11-19T08:00&hasta=2026-11-19T16:00`);
const nAl = (r) => (r.datos?.episodios ?? r.datos?.alarmas ?? r.datos?.bloques ?? (Array.isArray(r.datos) ? r.datos : [])).length;
writeFileSync(S + 'alarmas_por_espacio.json', JSON.stringify({ N: alN.datos, C: alC.datos, S: alS.datos }, null, 1).slice(0, 6000));
chk('NRM-21', 'CA-1 · las alarmas siguen la norma del espacio: con 10/15 hay episodios solo en los picos, con 3/6 toda la jornada está en alarma y sin norma no hay ninguna', alN.status === 200 && nAl(alS) === 0 && nAl(alN) >= 1 && nAl(alC) >= 1, `episodios: SSOst0026 ${nAl(alN)}, propia ${nAl(alC)}, sin norma ${nAl(alS)} (estado ${alN.status}/${alC.status}/${alS.status})`);
await sql.end();
guardar();
