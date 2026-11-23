import { login, http, bd, registrador } from './lib.mjs';
const { chk, guardar } = registrador('p3_precio');
const sql = bd();
const o = await login('owner@sigma.pe');
const ses = (cod, rol = 'admin') => login(`${rol}.${cod.toLowerCase()}@qa-hu48.example.com`);
const R = '/configuracion-espacio/complementos/gases/precio-aprobado';
const USO = (c) => `/configuracion-espacio/${c}/complementos/gases/uso`;
const hoy = new Date().toISOString().slice(0, 10);
const ayer = new Date(Date.now() - 86400000).toISOString().slice(0, 10);
const manana = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
const ok = { monto: '120.50', moneda: 'USD', topeDetectores: 10, aprobadoPor: 'QA Gerencia (dato de prueba)', referencia: 'QA-REF-0001 (dato de prueba, no es una aprobación real)', fechaAprobacion: ayer };
const rechazo = async (parche, etiqueta) => { const r = await http(o, 'POST', R, { ...ok, ...parche }); return { etiqueta, status: r.status }; };
await sql.begin(async (tx) => { await tx.unsafe('SET LOCAL session_replication_role = replica'); await tx`DELETE FROM gas_precios_aprobados`; });

const aA = await ses('QAHU48A'), sA = await ses('QAHU48A', 'sup');
const sin = await http(o, 'GET', USO('QAHU48B'));
chk('EV-80', 'sin aprobación registrada el resumen no muestra precio ni marca de tope (precio null, superaTope null)', sin.datos.precio === null && sin.datos.superaTope === null, JSON.stringify({ precio: sin.datos.precio, superaTope: sin.datos.superaTope }));
const p403 = [(await http(aA, 'POST', R, ok)).status, (await http(sA, 'POST', R, ok)).status, (await http(null, 'POST', R, ok)).status];
chk('EV-81', 'solo el owner registra la decisión de precio: administrador 403, supervisor 403, sin sesión 401', p403.join() === '403,403,401', p403.join());
const r1 = await http(o, 'POST', R, ok);
chk('EV-82', 'el owner registra el precio fijo con monto, moneda, tope de detectores, aprobador, referencia y fecha', r1.status === 201 && r1.datos.monto === '120.50' && r1.datos.moneda === 'USD' && r1.datos.topeDetectores === 10 && r1.datos.fechaAprobacion === ayer, r1.status + ' ' + JSON.stringify(r1.datos).slice(0, 220));
const [fila] = await sql`SELECT registrado_por, registrado_en FROM gas_precios_aprobados WHERE id=${r1.datos.id}`;
chk('EV-83', 'queda registrado quién y cuándo lo cargó', !!fila.registrado_por && !!fila.registrado_en, JSON.stringify(fila));
const malos = [];
for (const [p, e] of [[{ monto: '0' }, 'monto 0'], [{ monto: '0.00' }, 'monto 0.00'], [{ monto: '-5' }, 'monto negativo'], [{ monto: '1.234' }, '3 decimales'], [{ monto: '' }, 'monto vacío'], [{ monto: 'abc' }, 'monto texto'], [{ monto: '12345678901' }, '11 enteros'], [{ monto: 120.5 }, 'monto numérico (no texto)'],
  [{ moneda: 'usd' }, 'moneda minúscula'], [{ moneda: 'US' }, 'moneda 2 letras'], [{ moneda: 'USDX' }, 'moneda 4 letras'], [{ moneda: 'ZZZ' }, 'moneda inexistente'],
  [{ topeDetectores: 0 }, 'tope 0'], [{ topeDetectores: -1 }, 'tope negativo'], [{ topeDetectores: 1.5 }, 'tope decimal'], [{ topeDetectores: '5' }, 'tope texto'], [{ topeDetectores: 2147483648 }, 'tope enorme'],
  [{ aprobadoPor: '' }, 'aprobador vacío'], [{ aprobadoPor: '   ' }, 'aprobador en blanco'], [{ aprobadoPor: 'x'.repeat(161) }, 'aprobador 161'],
  [{ referencia: '' }, 'referencia vacía'], [{ referencia: '   ' }, 'referencia en blanco'], [{ referencia: 'x'.repeat(401) }, 'referencia 401'],
  [{ fechaAprobacion: manana }, 'fecha futura'], [{ fechaAprobacion: '2026-02-30' }, 'fecha inexistente'], [{ fechaAprobacion: 'hoy' }, 'fecha texto'], [{ fechaAprobacion: '0000-01-01' }, 'año 0000'], [{ fechaAprobacion: undefined }, 'sin fecha']]) malos.push(await rechazo(p, e));
const fallan = malos.filter((m) => m.status !== 400);
chk('EV-84', 'los datos inválidos se rechazan con 400 (' + malos.length + ' casos: monto, moneda, tope, aprobador, referencia y fecha)', fallan.length === 0, fallan.length ? 'NO rechazados: ' + fallan.map((m) => `${m.etiqueta}:${m.status}`).join(', ') : malos.length + ' casos → 400');
const hoyOk = await http(o, 'POST', R, { ...ok, fechaAprobacion: hoy, monto: '99.99', topeDetectores: 2 });
chk('EV-85', 'la fecha de hoy es válida; monto máximo y límites aceptados (99.99, tope 2)', hoyOk.status === 201, hoyOk.status);
const u = await http(o, 'GET', USO('QAHU48A'));
const [{ n: det }] = await sql`SELECT count(*)::int n FROM gas_detectores WHERE programa_id=(SELECT id FROM programas WHERE codigo='QAHU48A')`;
chk('EV-86', 'el resumen muestra el precio vigente (el de fecha más reciente) y marca si el espacio supera el tope de detectores', u.datos.precio?.monto === '99.99' && u.datos.detectores === det && u.datos.superaTope === (det > 2), `detectores ${u.datos.detectores}; tope ${u.datos.precio?.topeDetectores}; superaTope=${u.datos.superaTope}`);
const viejo = await http(o, 'POST', R, { ...ok, fechaAprobacion: '2026-01-15', monto: '10.00', topeDetectores: 99 });
const u2 = await http(o, 'GET', USO('QAHU48A'));
chk('EV-87', 'registrar una aprobación con fecha anterior no reemplaza a la vigente (se conserva la más reciente)', viejo.status === 201 && u2.datos.precio.monto === '99.99', u2.datos.precio?.monto);
const grande = await http(o, 'POST', R, { ...ok, fechaAprobacion: hoy, monto: '150.00', topeDetectores: 50 });
const u3 = await http(o, 'GET', USO('QAHU48A'));
chk('EV-88', 'con la misma fecha rige la última registrada, y con tope amplio el espacio ya no supera el tope', grande.status === 201 && u3.datos.precio.monto === '150.00' && u3.datos.superaTope === false, `${u3.datos.precio?.monto} superaTope=${u3.datos.superaTope}`);
const uB = await http(o, 'GET', USO('QAHU48B'));
chk('EV-89', 'la decisión de precio es única para todos los espacios (el mismo precio aparece en otro espacio)', uB.datos.precio?.monto === '150.00', uB.datos.precio?.monto);
// tope no se aplica
await http(o, 'POST', R, { ...ok, fechaAprobacion: hoy, monto: '150.00', topeDetectores: 1 });
await http(o, 'POST', '/configuracion-espacio/QAHU48G/complementos/gases/contratar');
const aG = await ses('QAHU48G');
let creados = 0;
for (const s of ['QA-H48-T1', 'QA-H48-T2', 'QA-H48-T3']) { const r = await http(aG, 'POST', '/monitoreo/analisis-datos/detectores', { serie: s, marca: 'Crowcon', modelo: 'Gasman', fechaCalibracion: '2026-10-01', fechaVencimiento: '2027-04-01' }); if (r.status === 201) creados++; }
const uG = await http(o, 'GET', USO('QAHU48G'));
chk('EV-90', 'OBSERVADO: el tope de detectores solo se informa (superaTope); no se impide registrar detectores por encima', creados === 3 && uG.datos.superaTope === true, `creados ${creados}; detectores ${uG.datos.detectores}; tope 1; superaTope=${uG.datos.superaTope}`);
// inmutabilidad y permisos en BD
const intento = async (rol, consulta) => { try { await sql.begin(async (tx) => { await tx.unsafe(`SET LOCAL ROLE ${rol}`); await tx.unsafe(consulta); }); return 'permitido'; } catch (e) { return e.message; } };
const upd = await intento('sigma_plataforma', "UPDATE gas_precios_aprobados SET monto = 1");
const del = await intento('sigma_plataforma', 'DELETE FROM gas_precios_aprobados');
const sel = await intento('sigma_app', 'SELECT * FROM gas_precios_aprobados');
chk('EV-91', 'el registro de precios no se puede editar ni borrar con el rol de plataforma, ni leer con el rol de la aplicación', /permission denied|denegado/i.test(upd) && /permission denied|denegado/i.test(del) && /permission denied|denegado/i.test(sel), `${upd.slice(0, 50)} | ${del.slice(0, 50)} | ${sel.slice(0, 50)}`);
const [{ n: total }] = await sql`SELECT count(*)::int n FROM gas_precios_aprobados`;
chk('EV-92', 'el historial de decisiones se conserva completo (solo se agregan filas)', total === 5 || total >= 5, 'filas: ' + total);
await sql.end();
guardar();
