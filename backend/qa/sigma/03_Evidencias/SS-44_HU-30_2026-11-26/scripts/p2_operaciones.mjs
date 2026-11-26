import { login, http, bd, registrador, CLAVE, espera } from './lib.mjs';
const { chk, guardar } = registrador('p2_operaciones');
const sql = bd();
const o = await login('owner@sigma.pe');
const ses = (cod, n = 'admin') => login(`${n}.${cod.toLowerCase()}@qa-hu46.example.com`);
const id = async (c) => (await sql`SELECT id FROM programas WHERE codigo=${c}`)[0].id;
const aud = async (c) => (await http(o, 'GET', `/organizaciones/${await id(c)}/auditoria`)).datos;
const P = async (c) => `/organizaciones/${await id(c)}`;
const nAud = async (c) => (await sql`SELECT count(*)::int n FROM auditoria_acciones WHERE tabla_afectada='organizaciones' AND registro_id=${await id(c)}`)[0].n;
// estado limpio
await sql`UPDATE organizaciones SET suspendida_en=NULL, motivo_suspension=NULL, suspendida_por=NULL, plan='estandar' WHERE id IN (SELECT id FROM programas WHERE codigo LIKE 'QAHU46%')`;
const ownerId = (await sql`SELECT id FROM usuarios WHERE email='owner@sigma.pe'`)[0].id;

// ═════════ Cambiar plan ═════════
const aA = await ses('QAHU46A'), sA = await ses('QAHU46A', 'sup');
const rutaA = await P('QAHU46A');
const permisos = [(await http(aA, 'PATCH', rutaA + '/plan', { plan: 'basico', motivo: 'QA intento admin' })).status, (await http(sA, 'POST', rutaA + '/suspender', { motivo: 'QA intento sup' })).status, (await http(null, 'POST', rutaA + '/reactivar', { motivo: 'QA sin sesión' })).status, (await http(aA, 'GET', rutaA + '/auditoria')).status];
chk('EV-30', 'las operaciones son solo del owner: administrador 403, supervisor 403, sin sesión 401 (y no dejan rastro)', permisos.join() === '403,403,401,403' && (await sql`SELECT plan, suspendida_en FROM organizaciones WHERE id=${await id('QAHU46A')}`)[0].plan === 'estandar', permisos.join());
const n0 = await nAud('QAHU46A');
const pl = await http(o, 'PATCH', rutaA + '/plan', { plan: 'basico', motivo: 'QA: cambio de plan de prueba' });
chk('EV-31', 'el owner cambia el plan y la respuesta devuelve el estado nuevo', pl.status === 200 && pl.datos.plan === 'basico' && pl.datos.estado === 'activo' && pl.datos.suspension === null, pl.status + ' ' + JSON.stringify(pl.datos));
const lista = (await http(o, 'GET', '/organizaciones?q=QAHU46A')).datos.items[0];
chk('EV-32', 'el listado refleja el plan nuevo y su cupo (basico → 3 usuarios)', lista.plan === 'basico' && lista.uso.cupoUsuarios === 3, JSON.stringify({ plan: lista.plan, cupo: lista.uso.cupoUsuarios }));
const h = await aud('QAHU46A');
const e = h[0];
chk('EV-33', 'el cambio queda auditado: acción, plan antes y después, motivo, quién (nombre y correo), IP y fecha', h.length === n0 + 1 && e.accion === 'organizacion.cambiar_plan' && e.antes?.plan === 'estandar' && e.despues?.plan === 'basico' && e.despues?.motivo === 'QA: cambio de plan de prueba' && e.usuario?.id === ownerId && /owner@sigma.pe/.test(e.usuario.email) && !!e.ip && Math.abs(Date.now() - new Date(e.fecha)) < 60000, JSON.stringify({ accion: e.accion, antes: e.antes, despues: e.despues, usuario: e.usuario?.email, ip: e.ip }));
const rep = await http(o, 'PATCH', rutaA + '/plan', { plan: 'basico', motivo: 'QA mismo plan' });
const inex = await http(o, 'PATCH', rutaA + '/plan', { plan: 'platino', motivo: 'QA plan inexistente' });
chk('EV-34', 'mismo plan 409 y plan que no existe 422 (con la lista de planes disponibles)', rep.status === 409 && inex.status === 422 && /basico, estandar, profesional/.test(JSON.stringify(inex.datos)), `${rep.status} / ${inex.status} ${JSON.stringify(inex.datos?.message).slice(0, 100)}`);
const vals = [];
for (const [b, et] of [[{ plan: 'profesional' }, 'sin motivo'], [{ plan: 'profesional', motivo: '' }, 'motivo vacío'], [{ plan: 'profesional', motivo: 'abcd' }, 'motivo de 4'], [{ plan: 'profesional', motivo: '     ' }, 'motivo en blanco'], [{ plan: 'profesional', motivo: 'x'.repeat(501) }, 'motivo de 501'], [{ plan: 'profesional', motivo: 12345 }, 'motivo numérico'], [{ motivo: 'QA sin plan' }, 'sin plan'], [{ plan: '', motivo: 'QA plan vacío' }, 'plan vacío'], [{ plan: 'p'.repeat(41), motivo: 'QA plan largo' }, 'plan de 41']]) vals.push({ et, s: (await http(o, 'PATCH', rutaA + '/plan', b)).status });
const malos = vals.filter((v) => v.s !== 400);
chk('EV-35', 'datos inválidos del cambio de plan se rechazan con 400 (' + vals.length + ' casos: motivo ausente, vacío, corto, largo, en blanco, no texto; plan ausente, vacío, largo)', malos.length === 0, malos.length ? 'NO 400: ' + malos.map((v) => v.et + ':' + v.s).join(', ') : vals.length + ' casos → 400');
const okLimite = await http(o, 'PATCH', rutaA + '/plan', { plan: '  profesional  ', motivo: 'x'.repeat(500) });
chk('EV-36', 'el motivo de 500 caracteres y el plan con espacios alrededor se aceptan (se recortan)', okLimite.status === 200 && okLimite.datos.plan === 'profesional', okLimite.status + ' ' + okLimite.datos?.plan);
const n404 = (await http(o, 'PATCH', '/organizaciones/00000000-0000-4000-8000-000000000000/plan', { plan: 'basico', motivo: 'QA inexistente' })).status;
const n400 = (await http(o, 'PATCH', '/organizaciones/no-es-uuid/plan', { plan: 'basico', motivo: 'QA id inválido' })).status;
chk('EV-37', 'organización inexistente 404 e identificador que no es UUID 400', n404 === 404 && n400 === 400, `${n404} / ${n400}`);
chk('EV-38', 'las operaciones rechazadas (409, 422, 400) no dejan registro de auditoría ni cambian el plan', (await nAud('QAHU46A')) === n0 + 2 && (await sql`SELECT plan FROM organizaciones WHERE id=${await id('QAHU46A')}`)[0].plan === 'profesional', `auditoría ${n0} → ${await nAud('QAHU46A')} (2 cambios válidos)`);
let inm1 = '', inm2 = '';
try { await sql`UPDATE auditoria_acciones SET accion='x' WHERE registro_id=${await id('QAHU46A')}`; } catch (x) { inm1 = x.message; }
try { await sql`DELETE FROM auditoria_acciones WHERE registro_id=${await id('QAHU46A')}`; } catch (x) { inm2 = x.message; }
chk('EV-39', 'la auditoría es inmutable en la base (UPDATE y DELETE rechazados incluso como superusuario)', /inmutable/.test(inm1) && /inmutable/.test(inm2), inm1.slice(0, 80));
// cupo (el correo no está configurado en local: el envío da 503 después de pasar el cupo)
await sql`SELECT 1`;
const [ya] = await sql`SELECT id FROM usuarios WHERE email='cupo3.qahu46a@qa-hu46.example.com'`;
if (!ya) await http(o, 'POST', '/usuarios', { nombres: 'QA cupo', apellidos: 'Tres', email: 'cupo3.qahu46a@qa-hu46.example.com', contrasena: CLAVE, rol: 'supervisor', programa: 'QAHU46A' }, { 'x-programa': 'QAHU46A' });
const [{ n: cuentasA }] = await sql`SELECT count(*)::int n FROM usuarios WHERE programa_id=${await id('QAHU46A')} AND activo AND email LIKE '%qa-hu46%'`;
await http(o, 'PATCH', rutaA + '/plan', { plan: 'basico', motivo: 'QA: probar cupo' });
const invB = await http(aA, 'POST', '/usuarios/invitaciones', { email: 'invitado1.qahu46a@qa-hu46.example.com', rol: 'supervisor' });
await http(o, 'PATCH', rutaA + '/plan', { plan: 'profesional', motivo: 'QA: subir cupo' });
const invP = await http(aA, 'POST', '/usuarios/invitaciones', { email: 'invitado2.qahu46a@qa-hu46.example.com', rol: 'supervisor' });
chk('EV-40', 'el cupo del plan rige en las invitaciones: con basico (cupo 3) y 3 usuarios se rechaza (409 «límite de usuarios»); al subir a profesional el cupo ya no bloquea (el envío de correo da 503 en local)', cuentasA >= 3 && invB.status === 409 && /límite de usuarios/.test(JSON.stringify(invB.datos)) && invP.status !== 409, `usuarios ${cuentasA}; basico → ${invB.status}; profesional → ${invP.status} (${JSON.stringify(invP.datos?.message).slice(0, 60)})`);
await sql`DELETE FROM invitaciones_organizacion WHERE email LIKE '%.qahu46a@qa-hu46.example.com'`.catch(() => {});

// ═════════ Suspender / reactivar ═════════
const rutaB = await P('QAHU46B');
const nB0 = await nAud('QAHU46B');
const aB = await ses('QAHU46B'), sB = await ses('QAHU46B', 'sup');
const refrescoB = aB.cookies.split('; ').find((c) => c.startsWith('sigma_refresh='));
const antesB = await http(aB, 'GET', '/configuracion-espacio/QAHU46B');
chk('EV-41', 'antes de suspender el administrador de B opera con normalidad (sesión abierta)', antesB.status === 200, antesB.status);
const s1 = await http(o, 'POST', rutaB + '/suspender', {});
const s2 = await http(o, 'POST', rutaB + '/suspender', { motivo: 'abcd' });
chk('EV-42', 'suspender exige motivo (sin motivo o menor de 5 caracteres → 400)', s1.status === 400 && s2.status === 400, `${s1.status} / ${s2.status}`);
const su = await http(o, 'POST', rutaB + '/suspender', { motivo: 'QA: impago de la factura de noviembre' });
chk('EV-43', 'el owner suspende con motivo: estado «suspendido» y se guarda desde cuándo y por qué', su.status === 200 && su.datos.estado === 'suspendido' && su.datos.suspension?.motivo === 'QA: impago de la factura de noviembre' && !!su.datos.suspension?.desde, su.status + ' ' + JSON.stringify(su.datos.suspension));
const fila = (await sql`SELECT estado, suspendida_en, motivo_suspension, suspendida_por FROM organizaciones WHERE id=${await id('QAHU46B')}`)[0];
chk('EV-44', 'en la base la suspensión usa columnas propias (estado sigue «activo»), con motivo y quién la hizo', fila.estado === 'activo' && !!fila.suspendida_en && fila.suspendida_por === ownerId, JSON.stringify({ estado: fila.estado, por: fila.suspendida_por === ownerId }));
const cortada = await http(aB, 'GET', '/configuracion-espacio/QAHU46B');
const cortadaMe = await http(aB, 'GET', '/auth/me');
chk('EV-45', 'la sesión ya abierta del administrador se corta en la siguiente petición (401 con «está suspendida»)', cortada.status === 401 && cortadaMe.status === 401 && /suspendida/.test(JSON.stringify(cortada.datos)), `${cortada.status}/${cortadaMe.status} ${JSON.stringify(cortada.datos).slice(0, 140)}`);
const loginS = await login('admin.qahu46b@qa-hu46.example.com');
const loginSup = await login('sup.qahu46b@qa-hu46.example.com');
const loginMal = await login('admin.qahu46b@qa-hu46.example.com', 'clave-incorrecta-123');
chk('EV-46', 'con la organización suspendida nadie de ella inicia sesión (403 con motivo claro); con contraseña errónea sigue siendo 401 sin revelar la suspensión', loginS.status === 403 && loginSup.status === 403 && loginMal.status === 401 && /suspendida/.test(JSON.stringify(loginS.body)) && !/suspendida/.test(JSON.stringify(loginMal.body)), `${loginS.status}/${loginSup.status}/${loginMal.status} ${JSON.stringify(loginS.body).slice(0, 110)}`);
const rf = await fetch('http://localhost:3016/auth/refresh', { method: 'POST', headers: { cookie: refrescoB } });
chk('EV-47', 'el refresh no reemite sesión a una organización suspendida', rf.status >= 400, rf.status);
const aOtra = await http(aA, 'GET', '/configuracion-espacio/QAHU46A');
const oOk = await http(o, 'GET', '/configuracion-espacio/QAHU46B');
chk('EV-48', 'las demás organizaciones no se ven afectadas y el owner sigue entrando a la suspendida', aOtra.status === 200 && oOk.status === 200, `A:${aOtra.status} owner→B:${oOk.status}`);
const lst = (await http(o, 'GET', '/organizaciones?estado=suspendido')).datos;
chk('EV-49', 'el listado muestra la organización como «suspendido» con su motivo', lst.items.some((i) => i.codigo === 'QAHU46B' && i.suspension?.motivo.includes('impago')), lst.items.map((i) => i.codigo).join());
const dup = await http(o, 'POST', rutaB + '/suspender', { motivo: 'QA suspender dos veces' });
chk('EV-50', 'suspender una organización ya suspendida responde 409', dup.status === 409, dup.status);
// edición del espacio mientras está suspendida (el trigger de 0117 copia el estado)
const ed = await http(o, 'PATCH', '/configuracion-espacio/QAHU46B', { estado: 'completado' });
const ed2 = await http(o, 'PATCH', '/configuracion-espacio/QAHU46B', { estado: 'activo' });
const sigue = (await sql`SELECT suspendida_en FROM organizaciones WHERE id=${await id('QAHU46B')}`)[0].suspendida_en;
chk('EV-51', 'editar el estado del espacio mientras está suspendida no pierde la suspensión', ed.status < 300 && ed2.status < 300 && !!sigue, `PATCH ${ed.status}/${ed2.status}; suspendida: ${!!sigue}`);
const re0 = await http(o, 'POST', rutaB + '/reactivar', {});
const re = await http(o, 'POST', rutaB + '/reactivar', { motivo: 'QA: pago regularizado' });
chk('EV-52', 'reactivar exige motivo (400) y devuelve a «activo» sin restos de la suspensión', re0.status === 400 && re.status === 200 && re.datos.estado === 'activo' && re.datos.suspension === null, `${re0.status} / ${re.status} ${re.datos.estado}`);
const f2 = (await sql`SELECT suspendida_en, motivo_suspension, suspendida_por FROM organizaciones WHERE id=${await id('QAHU46B')}`)[0];
chk('EV-53', 'al reactivar la base queda limpia (sin fecha, motivo ni autor de suspensión)', !f2.suspendida_en && !f2.motivo_suspension && !f2.suspendida_por, JSON.stringify(f2));
const loginR = await login('admin.qahu46b@qa-hu46.example.com');
const aB2 = loginR;
const opR = await http(aB2, 'GET', '/configuracion-espacio/QAHU46B');
chk('EV-54', 'reactivada, los usuarios vuelven a iniciar sesión y operar', loginR.status === 200 && opR.status === 200, `${loginR.status}/${opR.status}`);
const rea2 = await http(o, 'POST', rutaB + '/reactivar', { motivo: 'QA reactivar sin suspensión' });
chk('EV-55', 'reactivar una organización que no está suspendida responde 409', rea2.status === 409, rea2.status);
const hB = await aud('QAHU46B');
const acc = hB.map((x) => x.accion);
const rA = hB.find((x) => x.accion === 'organizacion.reactivar');
const sAu = hB.find((x) => x.accion === 'organizacion.suspender');
chk('EV-56', 'el historial registra la suspensión y la reactivación con motivo, autor, IP y fecha, del más reciente al más antiguo', acc.slice(0, 2).join() === 'organizacion.reactivar,organizacion.suspender' && sAu.despues?.motivo.includes('impago') && rA.despues?.motivo === 'QA: pago regularizado' && rA.antes?.motivoSuspension?.includes('impago') && /^\d{4}-\d{2}-\d{2}T/.test(rA.antes?.suspendidaEn) && [sAu, rA].every((x) => x.usuario?.id === ownerId && x.ip) && new Date(hB[0].fecha) >= new Date(hB[1].fecha), acc.join());
const [ip] = [sAu.ip];
const [{ n: rastros }] = await sql`SELECT count(*)::int n FROM auditoria_acciones WHERE tabla_afectada='organizaciones' AND registro_id=${await id('QAHU46B')} AND accion LIKE 'organizacion.%'`;
chk('EV-57', 'cada operación deja exactamente un registro de auditoría (2 operaciones válidas en B → 2 registros)', rastros - nB0 === 2, `registros nuevos=${rastros - nB0}; IP=${ip}`);
// concurrencia
const rutaC = await P('QAHU46C');
const nC0 = (await aud('QAHU46C')).filter((x) => x.accion === 'organizacion.suspender').length;
const par = await Promise.all([http(o, 'POST', rutaC + '/suspender', { motivo: 'QA concurrencia uno' }), http(o, 'POST', rutaC + '/suspender', { motivo: 'QA concurrencia dos' })]);
const sts = par.map((r) => r.status).sort();
const nSus = (await aud('QAHU46C')).filter((x) => x.accion === 'organizacion.suspender').length;
chk('EV-58', 'dos suspensiones simultáneas: una responde 200 y la otra 409, y queda un solo registro de auditoría', sts.join() === '200,409' && nSus - nC0 === 1, `${sts.join()} · registros nuevos ${nSus - nC0}`);
const par2 = await Promise.all([http(o, 'POST', rutaC + '/reactivar', { motivo: 'QA reactivar uno' }), http(o, 'POST', rutaC + '/reactivar', { motivo: 'QA reactivar dos' })]);
chk('EV-59', 'dos reactivaciones simultáneas: una 200 y la otra 409', par2.map((r) => r.status).sort().join() === '200,409', par2.map((r) => r.status).join());
// usuario con membresía en dos organizaciones
const idA = await id('QAHU46A'), idD = await id('QAHU46D');
const rolSup = (await sql`SELECT id FROM roles WHERE nombre='supervisor'`)[0].id;
const mu = await http(o, 'POST', '/usuarios', { nombres: 'QA multi', apellidos: 'Membresia', email: 'multi.qahu46@qa-hu46.example.com', contrasena: CLAVE, rol: 'supervisor', programa: 'QAHU46A' }, { 'x-programa': 'QAHU46A' });
const [multi] = await sql`SELECT id FROM usuarios WHERE email='multi.qahu46@qa-hu46.example.com'`;
await sql`INSERT INTO usuario_programa_rol(usuario_id, programa_id, rol_id, activo, tenant_id) VALUES (${multi.id}, ${idD}, ${rolSup}, true, ${idD}) ON CONFLICT DO NOTHING`;
const mS = await login('multi.qahu46@qa-hu46.example.com');
const rutaD = await P('QAHU46D');
await http(o, 'POST', rutaD + '/suspender', { motivo: 'QA: membresía en organización suspendida' });
const cam = await http(mS, 'POST', '/auth/cambiar-programa', { codigo: 'QAHU46D' });
const mA = await http(mS, 'GET', '/auth/me');
chk('EV-60', 'un usuario con membresía en una organización suspendida sigue operando en la suya, pero no puede cambiarse a la suspendida (403)', mS.status === 200 && mA.status === 200 && cam.status === 403 && /suspendida/.test(JSON.stringify(cam.datos)), `login ${mS.status}; me ${mA.status}; cambiar ${cam.status}`);
await http(o, 'POST', rutaD + '/reactivar', { motivo: 'QA: reactivar membresía' });
const cam2 = await http(mS, 'POST', '/auth/cambiar-programa', { codigo: 'QAHU46D' });
chk('EV-61', 'reactivada la organización, el usuario puede cambiarse a ella', cam2.status < 300, cam2.status);
// restricción de base
let chkErr = '';
try { await sql`UPDATE organizaciones SET suspendida_en=now() WHERE id=${await id('QAHU46C')}`; } catch (x) { chkErr = x.message; }
chk('EV-62', 'la base impide una suspensión sin motivo (restricción organizaciones_suspension_check)', /suspension_check/.test(chkErr), chkErr.slice(0, 90));
await sql.end();
guardar();
