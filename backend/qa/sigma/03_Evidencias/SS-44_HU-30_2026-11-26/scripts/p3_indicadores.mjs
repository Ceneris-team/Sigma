import { login, http, bd, registrador } from './lib.mjs';
const modo = process.argv[2] ?? 'normal';
const { chk, guardar } = registrador('p3_indicadores_' + modo);
const sql = bd();
const o = await login('owner@sigma.pe');
const ses = (cod, n = 'admin') => login(`${n}.${cod.toLowerCase()}@qa-hu46.example.com`);
const I = (qs = '') => http(o, 'GET', '/organizaciones/indicadores' + qs);
const id = async (c) => (await sql`SELECT id FROM programas WHERE codigo=${c}`)[0].id;
const mes = (d, m) => d.serie.find((x) => x.mes === m);

if (modo === 'normal') {
  // estado limpio y escenario controlado de historia (4 orgs QA + MINSUR + SM, reales)
  await sql`UPDATE organizaciones SET suspendida_en=NULL, motivo_suspension=NULL, suspendida_por=NULL, plan='estandar' WHERE id IN (SELECT id FROM programas WHERE codigo LIKE 'QAHU46%')`;
  const orgs = { MINSUR: await id('MINSUR'), SM: await id('SM'), A: await id('QAHU46A'), B: await id('QAHU46B'), C: await id('QAHU46C'), D: await id('QAHU46D') };
  const hist = [
    ['MINSUR', '2026-01-10T15:00:00Z', true, 'estandar'], ['SM', '2026-01-15T15:00:00Z', true, 'estandar'],
    ['A', '2026-07-05T17:00:00Z', true, 'basico'], ['A', '2026-09-12T17:00:00Z', true, 'profesional'],
    ['B', '2026-06-03T17:00:00Z', true, 'estandar'], ['B', '2026-11-01T04:59:59Z', false, 'estandar'],
    ['C', '2026-08-10T17:00:00Z', true, 'profesional'], ['C', '2026-10-05T17:00:00Z', false, 'profesional'], ['C', '2026-10-20T17:00:00Z', true, 'profesional'],
    ['D', '2026-07-01T17:00:00Z', false, 'estandar'], ['D', '2026-11-01T05:00:01Z', true, 'estandar'],
  ];
  await sql`UPDATE organizaciones SET plan='profesional' WHERE id IN (SELECT id FROM programas WHERE codigo IN ('QAHU46A','QAHU46C'))`;
  await sql`DELETE FROM organizaciones_actividad WHERE organizacion_id IN ${sql(Object.values(orgs))}`;
  for (const [k, desde, activa, plan] of hist) await sql`INSERT INTO organizaciones_actividad(organizacion_id, activa, plan, desde) VALUES (${orgs[k]}, ${activa}, ${plan}, ${desde})`;
  const rol = [(await http(await ses('QAHU46A'), 'GET', '/organizaciones/indicadores')).status, (await http(await ses('QAHU46A', 'sup'), 'GET', '/organizaciones/indicadores')).status, (await http(null, 'GET', '/organizaciones/indicadores')).status];
  chk('EV-70', 'los indicadores son solo del owner: administrador 403, supervisor 403, sin sesión 401', rol.join() === '403,403,401', rol.join());
  const d = (await I()).datos;
  chk('EV-71', 'por defecto se entregan 6 meses (del más antiguo al actual, mes en curso marcado) y la moneda configurada', d.serie.length === 6 && d.serie.map((x) => x.mes).join() === '2026-06,2026-07,2026-08,2026-09,2026-10,2026-11' && d.serie[5].enCurso && !d.serie[4].enCurso && d.moneda === 'PEN' && d.preciosConfigurados === true, d.serie.map((x) => x.mes).join() + ' ' + d.moneda);
  chk('EV-72', 'tenants activos: 5 hoy (reales; el demo no cuenta)', d.actual.tenantsActivos === 5 && d.serie[5].tenantsActivos === 5, `${d.actual.tenantsActivos}`);
  chk('EV-73', 'MRR de hoy = suma del precio del plan de cada tenant activo (3 × 100 + 2 × 300 = 900 PEN)', d.actual.mrr === 900 && d.serie[5].mrr === 900, d.actual.mrr);
  const esperado = { '2026-06': [3, 300, 1, 0, 2, 0], '2026-07': [4, 350, 1, 0, 3, 0], '2026-08': [5, 650, 1, 0, 4, 0], '2026-09': [5, 900, 0, 0, 5, 0], '2026-10': [4, 800, 0, 1, 5, 0.2], '2026-11': [5, 900, 1, 0, 4, 0] };
  const fallos = [];
  for (const [m, [act, mrr, altas, bajas, base, tasa]] of Object.entries(esperado)) {
    const x = mes(d, m);
    if (x.tenantsActivos !== act || x.mrr !== mrr || x.altas !== altas || x.churn.bajas !== bajas || x.churn.base !== base || Math.abs((x.churn.tasa ?? 0) - tasa) > 1e-9) fallos.push(`${m}: activos ${x.tenantsActivos}/${act}, mrr ${x.mrr}/${mrr}, altas ${x.altas}/${altas}, bajas ${x.churn.bajas}/${bajas}, base ${x.churn.base}/${base}, tasa ${x.churn.tasa}/${tasa}`);
  }
  chk('EV-74', 'la tabla de 6 meses coincide con el escenario calculado a mano (activos, MRR, altas, bajas, base y tasa de churn de cada mes)', fallos.length === 0, fallos.join(' | ') || '6 meses coinciden');
  chk('EV-75', 'churn del mes cerrado (octubre) = 1 de 5 (20 %) y del mes en curso = 0 de 4 (0 %)', d.actual.churnUltimoMesCerrado.bajas === 1 && d.actual.churnUltimoMesCerrado.base === 5 && Math.abs(d.actual.churnUltimoMesCerrado.tasa - 0.2) < 1e-9 && d.actual.churnMesActual.bajas === 0 && d.actual.churnMesActual.base === 4, JSON.stringify({ cerrado: d.actual.churnUltimoMesCerrado, actual: d.actual.churnMesActual }));
  chk('EV-76', 'los meses se cortan en hora de Lima: la baja a las 04:59:59 UTC del 1/11 (23:59:59 del 31/10 en Lima) cuenta en octubre, no en noviembre', mes(d, '2026-10').churn.bajas === 1 && mes(d, '2026-11').churn.bajas === 0, 'octubre ' + mes(d, '2026-10').churn.bajas + ' · noviembre ' + mes(d, '2026-11').churn.bajas);
  chk('EV-77', 'quien se va y vuelve dentro del mismo mes (C, 5 al 20 de octubre) no cuenta como baja', mes(d, '2026-10').churn.bajas === 1, 'bajas de octubre = 1 (solo B)');
  const [{ cuando }] = await sql`SELECT applied_at AS cuando FROM _manual_migrations WHERE filename='0134_organizaciones_actividad.sql'`;
  chk('EV-78', 'se informa desde cuándo hay historia real (fecha de aplicación de 0134)', d.historiaDesde && Math.abs(new Date(d.historiaDesde) - new Date(cuando)) < 1000, d.historiaDesde);
  // meses
  const m1 = (await I('?meses=1')).datos, m24 = (await I('?meses=24')).datos;
  chk('EV-79', 'el parámetro «meses» acepta de 1 a 24 (1 → solo el mes en curso y sin mes cerrado; 24 → 24 meses)', m1.serie.length === 1 && m1.actual.churnUltimoMesCerrado.tasa === null && m24.serie.length === 24 && m24.serie[0].tenantsActivos === 0, `${m1.serie.length} / ${m24.serie.length}`);
  const malos = []; for (const v of ['0', '25', '-1', 'abc', '6.5', '']) malos.push([v, (await I('?meses=' + encodeURIComponent(v))).status]);
  chk('EV-80', 'meses fuera de rango o inválido (0, 25, -1, texto, 6.5) → 400', malos.filter(([v]) => v !== '').every(([, s]) => s === 400), malos.map((m) => m.join('=')).join(' '));
  // en vivo: suspender, cambiar plan, reactivar (el trigger llena la historia)
  const rA = '/organizaciones/' + orgs.A;
  await http(o, 'POST', rA + '/suspender', { motivo: 'QA: indicadores en vivo' });
  const s = (await I()).datos;
  chk('EV-81', 'suspender un tenant lo saca de los activos y del MRR al momento (5→4 activos; 900→600) y cuenta como baja del mes (1 de 4)', s.actual.tenantsActivos === 4 && s.actual.mrr === 600 && s.actual.churnMesActual.bajas === 1 && s.actual.churnMesActual.base === 4 && Math.abs(s.actual.churnMesActual.tasa - 0.25) < 1e-9, JSON.stringify({ act: s.actual.tenantsActivos, mrr: s.actual.mrr, churn: s.actual.churnMesActual }));
  await http(o, 'POST', rA + '/reactivar', { motivo: 'QA: indicadores en vivo' });
  const r = (await I()).datos;
  chk('EV-82', 'al reactivarlo vuelve a los activos y al MRR y deja de contar como baja del mes (se fue y volvió)', r.actual.tenantsActivos === 5 && r.actual.mrr === 900 && r.actual.churnMesActual.bajas === 0, JSON.stringify({ act: r.actual.tenantsActivos, mrr: r.actual.mrr, bajas: r.actual.churnMesActual.bajas }));
  await http(o, 'PATCH', rA + '/plan', { plan: 'basico', motivo: 'QA: indicadores en vivo' });
  const pcm = (await I()).datos;
  chk('EV-83', 'cambiar el plan actualiza el MRR de hoy (profesional 300 → basico 50: 900 → 650) y no altera los activos', pcm.actual.mrr === 650 && pcm.actual.tenantsActivos === 5, `${pcm.actual.mrr} / ${pcm.actual.tenantsActivos}`);
  await http(o, 'PATCH', rA + '/plan', { plan: 'profesional', motivo: 'QA: restaurar plan' });
  const [{ n: ev }] = await sql`SELECT count(*)::int n FROM organizaciones_actividad WHERE organizacion_id=${orgs.A}`;
  chk('EV-84', 'el historial se llena solo con un trigger: suspender, reactivar y 2 cambios de plan añadieron 4 filas; renombrar no añade', ev === 2 + 4 && await (async () => { const a = (await sql`SELECT count(*)::int n FROM organizaciones_actividad WHERE organizacion_id=${orgs.A}`)[0].n; await sql`UPDATE organizaciones SET nombre = nombre WHERE id=${orgs.A}`; return (await sql`SELECT count(*)::int n FROM organizaciones_actividad WHERE organizacion_id=${orgs.A}`)[0].n === a; })(), 'filas ' + ev);
  const dem = (await sql`SELECT count(*)::int n FROM organizaciones_actividad a JOIN programas p ON p.id=a.organizacion_id WHERE p.es_demo`)[0].n;
  chk('EV-85', 'el demo tiene historia propia pero no entra en los indicadores (solo reales)', dem >= 1 && d.actual.tenantsActivos === 5, `filas del demo: ${dem}`);
}
if (modo === 'parcial') {
  const d = (await I()).datos;
  chk('EV-90', 'con un plan sin precio (profesional) el MRR solo suma los planes con precio y se avisa cuáles faltan (planesSinPrecio)', d.preciosConfigurados === true && d.planesSinPrecio.join() === 'profesional' && d.actual.mrr === 300, JSON.stringify({ mrr: d.actual.mrr, sinPrecio: d.planesSinPrecio }));
}
if (modo === 'sin') {
  const d = (await I()).datos;
  chk('EV-91', 'sin precios configurados el MRR es null (no 0) y el panel lo indica (preciosConfigurados falso); los demás indicadores siguen', d.preciosConfigurados === false && d.configuracionInvalida === false && d.actual.mrr === null && d.serie.every((x) => x.mrr === null) && d.actual.tenantsActivos === 5, JSON.stringify({ mrr: d.actual.mrr, conf: d.preciosConfigurados, activos: d.actual.tenantsActivos }));
}
if (modo === 'invalida') {
  const l = await http(o, 'GET', '/organizaciones');
  const d = (await I()).datos;
  chk('EV-92', 'con los precios mal escritos el panel avisa (configuracionInvalida) y el MRR es null, sin error 500; el listado sigue funcionando', d.configuracionInvalida === true && d.actual.mrr === null && l.status === 200, JSON.stringify({ inv: d.configuracionInvalida, mrr: d.actual.mrr, listado: l.status }));
}
await sql.end();
guardar();
