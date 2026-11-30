// SS-250 · QA de SS-12 (SS HU-02) · permiso campo:gases_configurar y auditoría de umbrales.
// Prueba HTTP real (login → cookie JWT → JwtAuthGuard + PermisosGuard → servicio → PostgreSQL)
// contra un backend de develop levantado en local y una base desechable instalada con la
// cadena oficial (npm run db:migrate + db:seed:roles).
//
// Uso:  BACKEND=<ruta backend del worktree> API=http://localhost:3912 \
//       DATABASE_URL=postgresql://postgres:postgres@localhost:55444/sigma_ss12_cadena \
//       node qa-ss12-api.mjs <carpeta de evidencias>
//
// Solo base local con «ss12» en el nombre. Crea dos organizaciones propias (QA-SS12-A/B) y
// las borra al final; comprueba que no quedó nada.
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';

const BACKEND = process.env.BACKEND;
const API = process.env.API ?? 'http://localhost:3912';
const URL_DB = process.env.DATABASE_URL ?? '';
const EV = process.argv[2] ?? './ev-ss12';
if (!BACKEND) throw new Error('Falta BACKEND (ruta del backend del worktree de develop).');
const u = new URL(URL_DB);
if (!['localhost', '127.0.0.1'].includes(u.hostname) || !/ss12/.test(u.pathname))
  throw new Error('Solo se ejecuta contra una base local desechable con «ss12» en el nombre.');
const req = createRequire(join(BACKEND, 'package.json'));
const postgres = req('postgres');
const bcrypt = req('bcrypt');
mkdirSync(EV, { recursive: true });

const sql = postgres(URL_DB, { max: 2, onnotice: () => {} });
const sufijo = randomUUID().slice(0, 6);
const CLAVE = 'QaSs12!' + randomUUID().slice(0, 8);
const resultados = [];
const log = [];
const anota = (l) => { log.push(l); console.log(l); };

function registra(cp, que, esperado, observado, ok, extra = {}) {
  resultados.push({ cp, que, esperado, observado, resultado: ok ? 'Aprobado' : 'Fallido', ...extra });
  anota(`${ok ? 'PASA ' : 'FALLA'} ${cp} · ${que} · esperado: ${esperado} · observado: ${observado}`);
}

// ── Preparación ──────────────────────────────────────────────────────────────
const org = {};
const usuarios = {};
async function preparar() {
  const roles = Object.fromEntries(
    (await sql`SELECT nombre, id FROM roles`).map((r) => [r.nombre, r.id]),
  );
  for (const letra of ['A', 'B']) {
    const id = randomUUID();
    const codigo = `QA-SS12-${letra}-${sufijo}`.toUpperCase();
    await sql`INSERT INTO organizaciones(id, nombre) VALUES (${id}, ${'QA SS12 ' + letra})`;
    await sql`INSERT INTO programas(id, tenant_id, nombre, codigo, es_demo, activo)
              VALUES (${id}, ${id}, ${'QA SS12 ' + letra}, ${codigo}, true, true)`;
    await sql`INSERT INTO programa_modulos(programa_id, modulo_clave, activo)
              VALUES (${id}, 'analisis_datos', true)
              ON CONFLICT (programa_id, modulo_clave) DO UPDATE SET activo = true`;
    await sql`INSERT INTO programa_rol_modulos(programa_id, rol_id, modulo_clave, visible)
              SELECT ${id}, r.id, 'analisis_datos', true FROM roles r
              ON CONFLICT (programa_id, rol_id, modulo_clave) DO NOTHING`;
    org[letra] = { id, codigo };
  }
  const hash = await bcrypt.hash(CLAVE, 10);
  // lector = gabinete: puede abrir el módulo (campo:fichas_revisar) pero no tiene gases_configurar.
  const def = [
    ['admin', 'administrador', 'A'],
    ['lider', 'lider_proyecto', 'A'],
    ['lector', 'gabinete', 'A'],
    ['personalizado', 'gabinete', 'A'], // rol de tenant propio: fichas_revisar + gases_configurar
    ['legado', 'gabinete', 'A'],        // rol de tenant propio: fichas_revisar + umbrales_editar
    ['revocado', 'gabinete', 'A'],      // rol propio con gases_configurar que se le quita con sesión abierta
    ['adminB', 'administrador', 'B'],
  ];
  for (const [clave, rol, letra] of def) {
    const email = `qa-ss12-${clave}-${sufijo}@sigma.test`.toLowerCase();
    const [fila] = await sql`INSERT INTO usuarios (rol_id, nombres, apellidos, email, password_hash, programa_id)
      VALUES (${roles[rol]}, ${'QA ' + clave}, 'SS12', ${email}, ${hash}, ${org[letra].id}) RETURNING id`;
    usuarios[clave] = { id: fila.id, email, rol, org: letra };
  }
  const propio = async (clave, nombre, permisos) => {
    const [rt] = await sql`INSERT INTO roles_tenant (tenant_id, rol_base_id, nombre, etiqueta, permisos, es_base, activo)
      VALUES (${org.A.id}, ${roles.gabinete}, ${nombre}, ${nombre}, ${permisos}, false, true) RETURNING id`;
    await sql`INSERT INTO roles_tenant_asignaciones (tenant_id, programa_id, usuario_id, rol_tenant_id)
      VALUES (${org.A.id}, ${org.A.id}, ${usuarios[clave].id}, ${rt.id})`;
    usuarios[clave].rolTenantId = rt.id;
  };
  await propio('personalizado', `qa_ss12_config_${sufijo}`, ['campo:fichas_revisar', 'campo:gases_configurar']);
  await propio('legado', `qa_ss12_legado_${sufijo}`, ['campo:fichas_revisar', 'campo:umbrales_editar']);
  await propio('revocado', `qa_ss12_revoca_${sufijo}`, ['campo:fichas_revisar', 'campo:gases_configurar']);
}

// ── HTTP ─────────────────────────────────────────────────────────────────────
const sesiones = {};
async function login(clave) {
  const r = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: usuarios[clave].email, password: CLAVE }),
  });
  const cookies = (r.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).join('; ');
  if (r.status !== 200) throw new Error(`login ${clave}: ${r.status} ${await r.text()}`);
  sesiones[clave] = cookies;
}
async function http(clave, metodo, ruta, cuerpo, letra) {
  const prog = org[letra ?? usuarios[clave]?.org ?? 'A'];
  const headers = { 'x-programa': prog.codigo };
  if (clave) headers.cookie = sesiones[clave];
  let body;
  if (cuerpo instanceof FormData) body = cuerpo;
  else if (cuerpo !== undefined) { headers['content-type'] = 'application/json'; body = JSON.stringify(cuerpo); }
  const r = await fetch(`${API}/monitoreo/analisis-datos${ruta}`, { method: metodo, headers, body });
  const texto = await r.text();
  let json; try { json = JSON.parse(texto); } catch { json = texto; }
  return { status: r.status, json };
}

// ── Utilidades de base ───────────────────────────────────────────────────────
const UMBRAL_BASE = { unidad: 'ppm', limiteInferior: null, limiteSuperior: 0.5, evacuacion: null,
  holgura: null, stel: null, twa: 0.5, umbralCambio: 0 };
const umbralDe = async (letra, gas = 'SO2') =>
  (await sql`SELECT twa::float8 AS twa, limite_superior::float8 AS sup FROM gas_umbrales
             WHERE programa_id = ${org[letra].id} AND gas = ${gas}`)[0] ?? null;
const auditoria = async (letra) =>
  sql`SELECT a.usuario_id, a.created_at, a.datos_antes, a.datos_despues, a.ip_origen
      FROM auditoria_acciones a JOIN gas_umbrales g ON g.id = a.registro_id
      WHERE a.accion = 'gas_umbral.actualizar' AND g.programa_id = ${org[letra].id}
      ORDER BY a.created_at`;
const justHora = async (letra) =>
  sql`SELECT equipo, gas, hora, texto, creado_por FROM gas_justificaciones WHERE programa_id = ${org[letra].id} ORDER BY hora`;
const justAlarma = async (letra) =>
  sql`SELECT equipo, gas, nivel, sentido, inicio, texto, creado_por FROM gas_alarma_justificaciones WHERE programa_id = ${org[letra].id}`;
const foto = async (letra) => JSON.stringify({
  u: await umbralDe(letra), a: (await auditoria(letra)).length, h: await justHora(letra), al: await justAlarma(letra),
});
const espera = (ms) => new Promise((r) => setTimeout(r, ms));

const EQUIPO = 'CW-QA-SS12';
const HORA = '2026-10-28T06:00';
async function importar(clave) {
  // 20 lecturas de SO2; 06:05 a 06:09 en 2.5 ppm sobre un límite superior de 0.5 → una alarma alta.
  const csv = 'Time,SO2 (ppm)\r\n' + Array.from({ length: 20 }, (_, i) =>
    `28/10/2026 06:${String(i).padStart(2, '0')}:00,${i >= 5 && i < 10 ? 2.5 : 0.2}`).join('\r\n') + '\r\n';
  const fd = new FormData();
  fd.append('archivo', new Blob([csv], { type: 'text/csv' }), 'qa-ss12.csv');
  fd.append('detectores', JSON.stringify([{ clave: 'archivo:0', numeroSerie: EQUIPO, registrar: true }]));
  fd.append('confirmarCadencia', 'true');
  return http(clave, 'POST', '/importar', fd);
}

// ── Casos ────────────────────────────────────────────────────────────────────
async function main() {
  const inicio = new Date();
  anota(`# SS-12 (SS HU-02) · API real · ${API} · base ${u.pathname.slice(1)} · ${inicio.toISOString()}`);
  await preparar();
  anota(`Organizaciones: A=${org.A.codigo} B=${org.B.codigo}. Espera de 61 s: ProgramaContextoService cachea los programas 60 s.`);
  await espera(61_000);
  for (const k of Object.keys(usuarios)) await login(k);

  // CP-294 · catálogo RBAC
  const cat = await sql`SELECT p.modulo||':'||p.accion AS permiso, p.descripcion,
      coalesce(array_agg(r.nombre ORDER BY r.nombre) FILTER (WHERE r.nombre IS NOT NULL), '{}') AS roles
    FROM permisos p LEFT JOIN roles_permisos rp ON rp.permiso_id = p.id LEFT JOIN roles r ON r.id = rp.rol_id
    WHERE p.modulo = 'campo' AND p.accion IN ('gases_configurar', 'umbrales_editar') GROUP BY 1, 2 ORDER BY 1`;
  writeFileSync(join(EV, 'EV-CP-294-306_catalogo_rbac.json'), JSON.stringify(cat, null, 2));
  const gc = cat.filter((c) => c.permiso === 'campo:gases_configurar');
  registra('CP-294', 'campo:gases_configurar existe una vez, para administrador y líder; gabinete no lo tiene',
    '1 fila · [administrador, lider_proyecto]', `${gc.length} fila · [${gc[0]?.roles}]`,
    gc.length === 1 && gc[0].roles.join() === 'administrador,lider_proyecto');

  // Datos base: umbral SO2 e importación con una alarma, como administrador.
  let r = await http('admin', 'PUT', '/umbrales/SO2', UMBRAL_BASE);
  anota(`Preparación · admin PUT /umbrales/SO2 → ${r.status}`);
  r = await importar('admin');
  anota(`Preparación · admin POST /importar → ${r.status} ${JSON.stringify(r.json).slice(0, 160)}`);
  r = await http('admin', 'GET', `/alarmas?equipo=${EQUIPO}&desde=2026-10-28T00:00:00&hasta=2026-10-29T00:00:00`);
  const alarmas = (Array.isArray(r.json) ? r.json : r.json?.alarmas ?? r.json?.tramos ?? []);
  writeFileSync(join(EV, 'preparacion_alarmas.json'), JSON.stringify(r.json, null, 2));
  const a0 = alarmas.find((x) => x.gas === 'SO2') ?? alarmas[0];
  if (!a0) throw new Error('No se generó la alarma de preparación: ' + JSON.stringify(r.json).slice(0, 400));
  const ALARMA = { equipo: EQUIPO, gas: 'SO2', nivel: a0.nivel, sentido: a0.sentido, inicio: String(a0.inicio).slice(0, 19) };
  anota(`Preparación · alarma ${JSON.stringify(ALARMA)}`);
  await http('admin', 'PUT', '/justificaciones', { equipo: EQUIPO, gas: 'SO2', hora: HORA, texto: 'Texto inicial admin' });
  await http('admin', 'PUT', '/alarmas/justificaciones', { ...ALARMA, texto: 'Alarma inicial admin' });

  // CP-296 / 297 / 298 · sin permiso → 403 y nada cambia
  let antes = await foto('A');
  const intentos = [
    ['CP-296', 'umbral', 'PUT', '/umbrales/SO2', { ...UMBRAL_BASE, twa: 0.1 }],
    ['CP-297', 'justificación horaria (editar)', 'PUT', '/justificaciones', { equipo: EQUIPO, gas: 'SO2', hora: HORA, texto: 'lector' }],
    ['CP-297', 'justificación horaria (borrar)', 'PUT', '/justificaciones', { equipo: EQUIPO, gas: 'SO2', hora: HORA, texto: '' }],
    ['CP-298', 'justificación de alarma (editar)', 'PUT', '/alarmas/justificaciones', { ...ALARMA, texto: 'lector' }],
    ['CP-298', 'justificación de alarma (borrar)', 'PUT', '/alarmas/justificaciones', { ...ALARMA, texto: '' }],
  ];
  const tabla403 = [];
  for (const quien of ['lector', null]) {
    for (const [cp, que, m, ruta, cuerpo] of intentos) {
      const x = await http(quien, m, ruta, cuerpo, 'A');
      tabla403.push({ cp, usuario: quien ?? 'sin sesión', que, status: x.status, mensaje: x.json?.message });
    }
  }
  let despues = await foto('A');
  writeFileSync(join(EV, 'EV-CP-296-298_sin_permiso.json'), JSON.stringify({ intentos: tabla403, sinCambios: antes === despues }, null, 2));
  for (const cp of ['CP-296', 'CP-297', 'CP-298']) {
    const filas = tabla403.filter((t) => t.cp === cp);
    const lector = filas.filter((t) => t.usuario === 'lector');
    const anon = filas.filter((t) => t.usuario === 'sin sesión');
    registra(cp, `sin permiso: ${[...new Set(lector.map((t) => t.que))].join(' y ')}`,
      'lector 403 · sin sesión 401 · datos y auditoría sin cambios',
      `lector ${lector.map((t) => t.status)} · sin sesión ${anon.map((t) => t.status)} · sin cambios=${antes === despues}`,
      lector.every((t) => t.status === 403) && anon.every((t) => t.status === 401) && antes === despues);
  }

  // CP-299 · con permiso (admin, líder, rol propio con gases_configurar)
  const ok = [];
  let twa = 0.6;
  for (const quien of ['admin', 'lider', 'personalizado']) {
    twa = Math.round((twa + 0.1) * 10) / 10;
    const a = await http(quien, 'PUT', '/umbrales/SO2', { ...UMBRAL_BASE, twa });
    const b = await http(quien, 'PUT', '/justificaciones', { equipo: EQUIPO, gas: 'SO2', hora: HORA, texto: `Hora por ${quien}` });
    const c = await http(quien, 'PUT', '/alarmas/justificaciones', { ...ALARMA, texto: `Alarma por ${quien}` });
    const u0 = await umbralDe('A');
    const h0 = (await justHora('A'))[0];
    const al0 = (await justAlarma('A'))[0];
    ok.push({ quien, umbral: a.status, hora: b.status, alarma: c.status, twaGuardado: u0?.twa, textoHora: h0?.texto,
      textoAlarma: al0?.texto, creadoPorEsElUsuario: h0?.creado_por === usuarios[quien].id && al0?.creado_por === usuarios[quien].id });
  }
  writeFileSync(join(EV, 'EV-CP-299_con_permiso.json'), JSON.stringify(ok, null, 2));
  registra('CP-299', 'con permiso (administrador, líder y rol propio solo con gases_configurar) edita los tres',
    '200 en umbral, hora y alarma; valor y autor guardados',
    ok.map((o) => `${o.quien} ${o.umbral}/${o.hora}/${o.alarma}`).join(' · '),
    ok.every((o) => [o.umbral, o.hora, o.alarma].every((s) => s === 200 || s === 201) && o.creadoPorEsElUsuario));

  // CP-306 · permiso heredado umbrales_editar: existe, se asigna, pero no habilita nada
  antes = await foto('A');
  const leg = await http('legado', 'PUT', '/umbrales/SO2', { ...UMBRAL_BASE, twa: 0.2 });
  despues = await foto('A');
  const ue = cat.find((c) => c.permiso === 'campo:umbrales_editar');
  writeFileSync(join(EV, 'EV-CP-306_umbrales_editar.json'), JSON.stringify({ catalogo: cat, legadoPutUmbral: leg }, null, 2));
  registra('CP-306', 'no queda en el RBAC un permiso equivalente sin efecto',
    'solo campo:gases_configurar para configurar gases',
    `campo:umbrales_editar existe («${ue?.descripcion}») asignado a [${ue?.roles}]; quien solo lo tiene recibe ${leg.status}`,
    !ue, { defecto: 'DEF-36' });

  // CP-300 · revocar con la sesión abierta
  const rev = [];
  let x = await http('revocado', 'PUT', '/umbrales/SO2', { ...UMBRAL_BASE, twa: 1.5 });
  rev.push({ paso: 'rol propio con permiso', status: x.status });
  await sql`UPDATE roles_tenant SET permisos = ARRAY['campo:fichas_revisar'], version = version + 1, actualizado_en = now()
            WHERE id = ${usuarios.revocado.rolTenantId}`;
  x = await http('revocado', 'PUT', '/umbrales/SO2', { ...UMBRAL_BASE, twa: 1.6 });
  rev.push({ paso: 'misma cookie tras quitar el permiso del rol propio', status: x.status });
  // Rol base sin personalizar (lee roles_permisos en cada petición): se quita a lider_proyecto y se restaura.
  const [pid] = await sql`SELECT id FROM permisos WHERE modulo='campo' AND accion='gases_configurar'`;
  const [rid] = await sql`SELECT id FROM roles WHERE nombre='lider_proyecto'`;
  await sql`DELETE FROM roles_permisos WHERE rol_id=${rid.id} AND permiso_id=${pid.id}`;
  x = await http('lider', 'PUT', '/umbrales/SO2', { ...UMBRAL_BASE, twa: 1.7 });
  rev.push({ paso: 'líder, misma cookie tras quitar el permiso al rol base', status: x.status });
  await sql`INSERT INTO roles_permisos (rol_id, permiso_id) VALUES (${rid.id}, ${pid.id}) ON CONFLICT DO NOTHING`;
  x = await http('lider', 'PUT', '/umbrales/SO2', { ...UMBRAL_BASE, twa: 0.9 });
  rev.push({ paso: 'líder tras restaurar el permiso', status: x.status });
  writeFileSync(join(EV, 'EV-CP-300_revocacion.json'), JSON.stringify(rev, null, 2));
  registra('CP-300', 'quitar el permiso surte efecto sin cerrar la sesión',
    '200 → 403 (rol propio) · 403 → 200 (rol base)', rev.map((p) => p.status).join(' → '),
    rev[0].status === 200 && rev[1].status === 403 && rev[2].status === 403 && rev[3].status === 200);

  // CP-301 · aislamiento: el admin de B no toca A aunque mande X-Programa de A
  antes = await foto('A');
  const iso = [];
  for (const [que, m, ruta, cuerpo] of [
    ['umbral', 'PUT', '/umbrales/SO2', { ...UMBRAL_BASE, twa: 9.9 }],
    ['hora', 'PUT', '/justificaciones', { equipo: EQUIPO, gas: 'SO2', hora: HORA, texto: 'intruso B' }],
    ['alarma', 'PUT', '/alarmas/justificaciones', { ...ALARMA, texto: 'intruso B' }],
  ]) {
    const y = await http('adminB', m, ruta, cuerpo, 'A');
    iso.push({ que, status: y.status, mensaje: y.json?.message });
  }
  despues = await foto('A');
  const bU = await umbralDe('B');
  writeFileSync(join(EV, 'EV-CP-301_aislamiento.json'), JSON.stringify({ intentos: iso, aSinCambios: antes === despues, umbralEnB: bU }, null, 2));
  registra('CP-301', 'el administrador de B no modifica umbrales ni justificaciones de A',
    'A sin cambios (lo que escriba queda en B o se rechaza)',
    `${iso.map((i) => `${i.que} ${i.status}`).join(' · ')} · A sin cambios=${antes === despues}`, antes === despues);

  // CP-303 · auditoría con usuario y fecha
  const aud = await auditoria('A');
  const hist = await http('admin', 'GET', '/umbrales/SO2/historial');
  const histCfg = await http('admin', 'GET', '/configuracion/historial');
  const ahora = new Date();
  const autores = { [usuarios.admin.id]: 'admin', [usuarios.lider.id]: 'lider', [usuarios.personalizado.id]: 'personalizado', [usuarios.revocado.id]: 'revocado' };
  const audTabla = aud.map((e) => ({ usuario: autores[e.usuario_id] ?? e.usuario_id, fecha: e.created_at,
    twaAntes: e.datos_antes?.twa ?? null, twaDespues: e.datos_despues?.twa ?? null, ip: e.ip_origen }));
  writeFileSync(join(EV, 'EV-CP-303_auditoria.json'), JSON.stringify({ auditoria: audTabla, historialGas: hist, historialConfiguracion: histCfg }, null, 2));
  const fechasOk = aud.every((e) => new Date(e.created_at) >= new Date(inicio.getTime() - 5000) && new Date(e.created_at) <= ahora);
  const histItems = Array.isArray(hist.json) ? hist.json : hist.json?.cambios ?? [];
  const histOk = histItems.length === aud.length && histItems.every((h) => h.usuarioId && h.usuario && h.fecha);
  registra('CP-303', 'cada cambio de umbral queda en auditoría con usuario y fecha; el historial los devuelve',
    `${aud.length} eventos con usuario y fecha del servidor; historial con usuarioId, usuario y fecha`,
    `${aud.length} eventos [${audTabla.map((t) => `${t.usuario} ${t.twaAntes}→${t.twaDespues}`).join(', ')}] · fechas en la ventana=${fechasOk} · historial ${hist.status} con ${histItems.length} (completos=${histOk})`,
    aud.length > 0 && aud.every((e) => e.usuario_id) && fechasOk && histOk);

  // CP-304 · sin cambios no audita; si falla la auditoría, se revierte
  const n0 = (await auditoria('A')).length;
  const actual = await umbralDe('A');
  const igual = await http('admin', 'PUT', '/umbrales/SO2', { ...UMBRAL_BASE, twa: actual.twa });
  const n1 = (await auditoria('A')).length;
  await sql.unsafe(`CREATE OR REPLACE FUNCTION qa_ss12_falla() RETURNS trigger LANGUAGE plpgsql AS $$
    BEGIN IF NEW.accion = 'gas_umbral.actualizar' THEN RAISE EXCEPTION 'QA SS-12: auditoría caída a propósito'; END IF; RETURN NEW; END $$`);
  await sql.unsafe('CREATE TRIGGER qa_ss12_falla BEFORE INSERT ON auditoria_acciones FOR EACH ROW EXECUTE FUNCTION qa_ss12_falla()');
  let caida;
  try { caida = await http('admin', 'PUT', '/umbrales/SO2', { ...UMBRAL_BASE, twa: 4.4 }); }
  finally {
    await sql.unsafe('DROP TRIGGER IF EXISTS qa_ss12_falla ON auditoria_acciones');
    await sql.unsafe('DROP FUNCTION IF EXISTS qa_ss12_falla()');
  }
  const trasCaida = await umbralDe('A');
  const n2 = (await auditoria('A')).length;
  writeFileSync(join(EV, 'EV-CP-304_sin_cambio_y_rollback.json'), JSON.stringify({
    sinCambio: { status: igual.status, eventosAntes: n0, eventosDespues: n1 },
    auditoriaCaida: { status: caida.status, twaAntes: actual.twa, twaDespues: trasCaida.twa, eventos: n2 } }, null, 2));
  registra('CP-304', 'guardar sin cambios no audita; si la auditoría falla, el umbral no cambia',
    `sin cambio: ${n0}→${n0} · caída: 5xx y twa ${actual.twa}`,
    `sin cambio: ${igual.status} ${n0}→${n1} · caída: ${caida.status} y twa ${trasCaida.twa}`,
    n1 === n0 && caida.status >= 500 && trasCaida.twa === actual.twa && n2 === n1);

  // CP-305 · no se puede falsificar autor ni fecha
  const falsos = [];
  const eventosAntes = (await auditoria('A')).length;
  const fotoAntes = await foto('A');
  for (const [que, ruta, cuerpo] of [
    ['umbral + usuarioId/fecha', '/umbrales/SO2', { ...UMBRAL_BASE, twa: 0.8, usuarioId: usuarios.lider.id, fecha: '2000-01-01T00:00:00Z' }],
    ['hora + creadoPor', '/justificaciones', { equipo: EQUIPO, gas: 'SO2', hora: HORA, texto: 'x', creadoPor: usuarios.lider.id }],
    ['alarma + creadoPor', '/alarmas/justificaciones', { ...ALARMA, texto: 'x', creadoPor: usuarios.lider.id }],
  ]) {
    const y = await http('admin', 'PUT', ruta, cuerpo);
    falsos.push({ que, status: y.status, mensaje: y.json?.message });
  }
  const eventosDespues = (await auditoria('A')).length;
  const sinCambios305 = fotoAntes === (await foto('A'));
  writeFileSync(join(EV, 'EV-CP-305_falsificar_autor.json'), JSON.stringify({ intentos: falsos, eventosAntes, eventosDespues, sinCambios: sinCambios305 }, null, 2));
  registra('CP-305', 'el cuerpo no puede fijar el autor ni la fecha',
    '400 (campos no permitidos); ningún evento ni dato nuevo',
    `${falsos.map((f) => `${f.que} ${f.status}`).join(' · ')} · eventos ${eventosAntes}→${eventosDespues} · sin cambios=${sinCambios305}`,
    falsos.every((f) => f.status === 400) && eventosAntes === eventosDespues && sinCambios305);

  // Lecturas para observaciones (no son CA)
  const audJust = await sql`SELECT accion, count(*)::int AS n FROM auditoria_acciones WHERE accion ILIKE '%justific%' GROUP BY 1`;
  const histLector = await http('lector', 'GET', '/umbrales/SO2/historial');
  const obs = { auditoriaJustificaciones: audJust, historialVistoPorLector: { status: histLector.status,
    muestra: (Array.isArray(histLector.json) ? histLector.json : []).slice(0, 1) } };
  writeFileSync(join(EV, 'EV-OBS_lecturas.json'), JSON.stringify(obs, null, 2));
  anota(`Lectura · eventos de auditoría de justificaciones: ${JSON.stringify(audJust)}`);
  anota(`Lectura · lector GET /umbrales/SO2/historial → ${histLector.status}`);

  writeFileSync(join(EV, 'resultados.json'), JSON.stringify(resultados, null, 2));
  writeFileSync(join(EV, 'ejecucion.log'), log.join('\n') + '\n');
}

try {
  await main();
} finally {
  // La base es desechable (contenedor qa-ss12-pg); se elimina entera al terminar la ronda.
  await sql.end();
}
const fallidos = resultados.filter((r) => r.resultado !== 'Aprobado').length;
console.log(`\n${resultados.length - fallidos} aprobados · ${fallidos} fallidos`);
