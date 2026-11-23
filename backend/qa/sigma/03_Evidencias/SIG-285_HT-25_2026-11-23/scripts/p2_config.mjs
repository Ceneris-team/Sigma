// CA-2 y CA-3: configuración desde el panel (backoffice), reglas, persistencia y cambio de flags sin desplegar.
import { execSync } from 'node:child_process';
import { statSync, readdirSync } from 'node:fs';
import { login, http, bd, registrador, espera, CLAVE } from './lib.mjs';
const { chk, guardar } = registrador('p2_config');
const sql = bd();
const o = await login('owner@sigma.pe');
const aA = await login('admin.qaht25@qa-ht25.example.com'), sA = await login('sup.qaht25@qa-ht25.example.com'), aB = await login('admin.qaht25b@qa-ht25.example.com');
const M = '/configuracion-espacio/QAHT25/modulos';
const activos = async (cod = 'QAHT25') => (await sql`SELECT array_agg(pm.modulo_clave ORDER BY pm.modulo_clave) a FROM programa_modulos pm JOIN programas p ON p.id=pm.programa_id WHERE p.codigo=${cod} AND pm.activo`)[0].a ?? [];
const pid = () => { try { return execSync("netstat -ano | grep ':3001 .*LISTENING' | awk '{print $5}' | sort -u | head -1", { shell: 'bash', encoding: 'utf8' }).trim(); } catch { return ''; } };
const dist = () => { const f = 'C:/Proyectos/Sigma/backend/dist/src/main.js'; return statSync(f).mtimeMs; };
await http(o, 'PUT', M, { activos: ['inicio', 'personal', 'subproyectos'] });

// ───── Quién puede configurar ─────
const base = ['inicio', 'personal', 'subproyectos', 'equipos'];
const r1 = await http(aA, 'PUT', M, { activos: base });
const r2 = await http(sA, 'PUT', M, { activos: ['inicio'] });
const r3 = await http(aB, 'PUT', M, { activos: ['inicio'] });
const r4 = await http(null, 'PUT', M, { activos: ['inicio'] });
const r5 = await http(sA, 'PATCH', M + '/equipos', { activo: false });
chk('CFG-01', 'solo el owner y el administrador del propio espacio configuran los módulos: el administrador (QAHT25) 200; supervisor 403; administrador de otro espacio 403; sin sesión 401 (PUT y PATCH)', r1.status === 200 && r2.status === 403 && r3.status === 403 && r4.status === 401 && r5.status === 403, [r1.status, r2.status, r3.status, r4.status, r5.status].join(','));
chk('CFG-02', 'lo que se configuró queda guardado en la base (programa_modulos): inicio, personal, subproyectos y equipos encendidos', JSON.stringify(await activos()) === JSON.stringify([...base].sort()), JSON.stringify(await activos()));
// ───── Validaciones ─────
const v = {};
v.desconocido = (await http(o, 'PUT', M, { activos: ['inicio', 'no_existe'] })).status;
v.duplicado = (await http(o, 'PUT', M, { activos: ['inicio', 'inicio'] })).status;
v.noArreglo = (await http(o, 'PUT', M, { activos: 'inicio' })).status;
v.sinCampo = (await http(o, 'PUT', M, {})).status;
v.patchTexto = (await http(o, 'PATCH', M + '/equipos', { activo: 'si' })).status;
v.patchDesconocido = (await http(o, 'PATCH', M + '/no_existe', { activo: true })).status;
v.espacio404 = (await http(o, 'PUT', '/configuracion-espacio/NOEXISTE/modulos', { activos: ['inicio'] })).status;
v.core = (await http(o, 'PATCH', M + '/inicio', { activo: false })).status;
chk('CFG-03', 'datos inválidos: módulo inexistente 422, claves repetidas 400, no es lista 400, sin campo 400, valor que no es booleano 400, módulo desconocido en PATCH 4xx, espacio inexistente 404, apagar el módulo base 422', v.desconocido === 422 && v.duplicado === 400 && v.noArreglo === 400 && v.sinCampo === 400 && v.patchTexto === 400 && [404, 422].includes(v.patchDesconocido) && v.espacio404 === 404 && v.core === 422, JSON.stringify(v));
chk('CFG-04', 'las peticiones inválidas no cambian nada (los módulos siguen igual)', JSON.stringify(await activos()) === JSON.stringify([...base].sort()), JSON.stringify(await activos()));
// dependencias
const d1 = await http(o, 'PATCH', M + '/cronograma', { activo: true });
chk('CFG-05', 'encender un módulo sin sus dependencias se rechaza con 422 y dice cuáles faltan (cronograma necesita personal y subproyectos; aquí ya están → 200)', d1.status === 200, d1.status + ' ' + JSON.stringify(d1.datos).slice(0, 80));
const d2 = await http(o, 'PATCH', M + '/personal', { activo: false });
chk('CFG-06', 'apagar un módulo del que otro depende se rechaza (422 con «bloqueos»: personal lo necesita cronograma) y no cambia nada', d2.status === 422 && JSON.stringify(d2.datos?.bloqueos).includes('cronograma') && (await activos()).includes('personal'), d2.status + ' ' + JSON.stringify(d2.datos?.bloqueos));
await http(o, 'PUT', M, { activos: ['inicio', 'personal', 'subproyectos'] });
const d3 = await http(o, 'PATCH', M + '/cronograma', { activo: true });
const d4 = await http(o, 'PATCH', M + '/equipo_trabajo', { activo: true });
chk('CFG-07', 'con las dependencias presentes se enciende (cronograma 200) y la configuración se evalúa por conjunto (equipo_trabajo necesita personal: 200)', d3.status === 200 && d4.status === 200, `${d3.status}/${d4.status}`);
await http(o, 'PUT', M, { activos: ['inicio'] });
const d5 = await http(o, 'PATCH', M + '/cronograma', { activo: true });
chk('CFG-08', 'con todo apagado, encender cronograma sin personal ni subproyectos da 422 con «faltantes»', d5.status === 422 && Object.keys(d5.datos?.faltantes ?? {}).length > 0, d5.status + ' ' + JSON.stringify(d5.datos?.faltantes));
// código sin distinguir mayúsculas
const cm = await http(o, 'PUT', '/configuracion-espacio/qaht25/modulos', { activos: ['inicio', 'personal'] });
chk('CFG-09', 'el código del espacio no distingue mayúsculas (qaht25 funciona igual)', cm.status === 200, cm.status);

// ───── Sin desplegar: el cambio rige en la petición siguiente y no requiere reiniciar ─────
const pid0 = pid(), mt0 = dist();
await http(o, 'PUT', M, { activos: ['inicio'] });
const e = (await import('node:fs')).readFileSync('inventario.json', 'utf8'); const inv = JSON.parse(e);
const ePersonal = inv.find((x) => x.ruta === '/personal' && x.metodo === 'GET');
const get = async (ses = aA) => (await http(ses, 'GET', ePersonal.ruta)).status;
const antes = await get();
const t0 = Date.now(); await http(o, 'PUT', M, { activos: ['inicio', 'personal'] }); const despues = await get(); const t1 = Date.now() - t0;
const t2 = Date.now(); await http(o, 'PUT', M, { activos: ['inicio'] }); const vuelta = await get(); const t3 = Date.now() - t2;
chk('CFG-10', `cambiar un flag por el API rige en la petición siguiente, con la sesión ya abierta y sin reiniciar: Personal apagado → 403; encendido → ${despues}; apagado de nuevo → 403`, antes === 403 && despues !== 403 && vuelta === 403, `${antes} → ${despues} (${t1} ms) → ${vuelta} (${t3} ms)`);
chk('CFG-11', 'mientras tanto el proceso del API es el mismo y el código compilado no cambió (no hubo despliegue ni reinicio)', pid() === pid0 && dist() === mt0 && pid0 !== '', `PID ${pid0} → ${pid()}; main.js sin cambios`);
// persistencia tras reiniciar
await http(o, 'PUT', M, { activos: ['inicio', 'personal', 'subproyectos'] });
const guardado = JSON.stringify(await activos());
// cambio hecho directo en la base (soporte): efecto tras la caché (30 s)
await get(); // la caché de 30 s queda cargada con Personal encendido
await sql`UPDATE programa_modulos SET activo=false WHERE modulo_clave='personal' AND programa_id=(SELECT id FROM programas WHERE codigo='QAHT25')`;
let seg = null; const tIni = Date.now();
for (let i = 0; i < 40; i++) { if ((await get()) === 403) { seg = Math.round((Date.now() - tIni) / 1000); break; } await espera(1000); }
chk('CFG-12', 'OBSERVADO: un cambio hecho directamente en la base (sin pasar por el panel) no se nota hasta que vence la caché de 30 s del servidor (aquí: ' + (seg ?? '>40') + ' s); por el panel es inmediato', seg !== null && seg >= 5 && seg <= 32, 'tardó ' + seg + ' s');
await sql`UPDATE programa_modulos SET activo=true WHERE modulo_clave='personal' AND programa_id=(SELECT id FROM programas WHERE codigo='QAHT25')`;
// ───── Roles y módulos (qué ve cada rol) ─────
await http(o, 'PUT', M, { activos: ['inicio', 'personal', 'subproyectos'] });
const rm = await http(o, 'GET', '/configuracion-espacio/QAHT25/roles-modulos');
const nav0 = await http(sA, 'GET', '/configuracion-espacio/QAHT25/navegacion');
const hide = await http(o, 'PUT', '/configuracion-espacio/QAHT25/roles-modulos', { asignaciones: [{ rol: 'supervisor', modulo: 'personal', visible: false }] });
const rSup = await http(sA, 'GET', ePersonal.ruta);
const rAdm = await http(aA, 'GET', ePersonal.ruta);
const nav1 = await http(sA, 'GET', '/configuracion-espacio/QAHT25/navegacion');
chk('CFG-13', 'ocultar un módulo a un rol (supervisor) lo saca de su menú y su endpoint le responde 403 «módulo no permitido», mientras el administrador sigue entrando', hide.status < 300 && rSup.status === 403 && !!rSup.datos?.moduloNoPermitido && rAdm.status === 200 && !(nav1.datos?.modulos ?? []).some((m) => m.clave === 'personal') && (nav0.datos?.modulos ?? []).some((m) => m.clave === 'personal'), `supervisor ${rSup.status}, administrador ${rAdm.status}, menú del supervisor antes/después: ${(nav0.datos?.modulos ?? []).map((m) => m.clave)} / ${(nav1.datos?.modulos ?? []).map((m) => m.clave)}`);
await http(o, 'PUT', '/configuracion-espacio/QAHT25/roles-modulos', { asignaciones: [{ rol: 'supervisor', modulo: 'personal', visible: true }] });
const rSup2 = await http(sA, 'GET', ePersonal.ruta);
chk('CFG-14', 'al volver a mostrarlo el supervisor recupera el acceso al instante', rSup2.status === 200, rSup2.status);
// ───── Auditoría de los cambios ─────
const [{ n: aud }] = await sql`SELECT count(*)::int n FROM auditoria_acciones WHERE tabla_afectada IN ('programa_modulos','programas') AND created_at > now() - interval '30 minutes'`;
chk('CFG-15', 'OBSERVADO: los cambios de módulos no dejan registro en la auditoría (0 registros de programa_modulos tras decenas de cambios)', aud === 0, `registros de auditoría: ${aud}`);
// ───── Plan ─────
const [org] = await sql`SELECT id, plan FROM organizaciones WHERE id=(SELECT id FROM programas WHERE codigo='QAHT25')`;
await sql`UPDATE organizaciones SET plan='profesional' WHERE id=${org.id}`;
const antesM = JSON.stringify(await activos());
const rPlan = await get();
await sql`UPDATE organizaciones SET plan=${org.plan} WHERE id=${org.id}`;
chk('CFG-16', 'OBSERVADO: el plan de la organización no interviene en los módulos (cambiar el plan no enciende ni apaga nada); los flags son solo por espacio', rPlan === 200 && antesM === JSON.stringify(await activos()), `plan ${org.plan} → profesional: GET /personal sigue ${rPlan}`);
// ───── Espacios nuevos y demos nacen con la configuración de su preset / plantilla ─────
const sm = await activos('SM'), cv = await activos('CV');
const crear = async (cod, preset) => { await http(o, 'POST', '/programas', { nombre: 'QA ' + cod, codigo: cod, presetFicha: preset }); return activos(cod); };
const nSm = await crear('QAHT25SM', 'sm'), nCv = await crear('QAHT25CV', 'cv');
chk('CFG-17', 'un espacio nuevo nace con los módulos de su preset: con «sm» igual que San Martín y con «cv» igual que Cerro Verde (dos clientes, el mismo código)', JSON.stringify(nSm) === JSON.stringify(sm) && JSON.stringify(nCv) === JSON.stringify(cv) && JSON.stringify(sm) !== JSON.stringify(cv), `SM: ${sm.length} módulos; CV: ${cv.length} módulos; nuevo-sm: ${nSm.length}; nuevo-cv: ${nCv.length}`);
await sql.end();
guardar();
