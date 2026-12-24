/* eslint-disable @typescript-eslint/no-require-imports -- Script CommonJS de Node. */
/**
 * QA · SS-27 (HT-11): descarga protegida de /uploads y PDF desde almacenamiento seguro.
 * Login real, API, PostgreSQL con RLS, Redis y worker PDF. Datos: sembrar-ss27.cjs.
 * Entorno: SS27_API, SS27_WEB, SS27_DATOS, SS27_OUT, SS27_JWT y DATABASE_URL_ADMIN.
 * Ronda 2: CP-473 a CP-478 y las variantes «ya guardada» de CP-421 y CP-426.
 * Cada prueba afirma lo ESPERADO por el ticket: si falla, el defecto sigue abierto.
 */
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { test, expect } = require('playwright/test');
const postgres = require('postgres');
const sharp = require('sharp');
const jwt = require('jsonwebtoken');

const API = process.env.SS27_API;
const WEB = process.env.SS27_WEB;
const OUT = process.env.SS27_OUT;
const D = JSON.parse(fs.readFileSync(process.env.SS27_DATOS, 'utf8'));
const { A, B } = D;
const disco = (url) => fs.readFileSync(path.join(process.cwd(), url));
const sesiones = {};
let sql;

async function entrar(alias) {
  const r = await fetch(`${API}/auth/login`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: D.usuarios[alias].email, password: D.clave }),
  });
  expect(r.status, `login de ${alias}`).toBe(200);
  return r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
}
const sesion = async (alias) => (sesiones[alias] ??= await entrar(alias));
async function pedir(cookie, url, { method = 'GET', body, headers = {} } = {}) {
  const r = await fetch(API + encodeURI(url), {
    method, headers: { ...(cookie ? { cookie } : {}), ...(body ? { 'content-type': 'application/json' } : {}), ...headers },
    body: body && JSON.stringify(body),
  });
  return { status: r.status, h: r.headers, b: Buffer.from(await r.arrayBuffer()) };
}
const como = async (alias, url, o) => pedir(await sesion(alias), url, o);
/** GET sin normalizar la ruta, como lo mandaría un atacante. */
const crudo = (ruta, cookie, method = 'GET') => new Promise((ok, mal) => {
  const u = new URL(API);
  const q = http.request({ host: u.hostname, port: u.port, path: ruta, method, headers: { cookie } }, (r) => {
    const t = []; r.on('data', (x) => t.push(x)); r.on('end', () => ok({ status: r.statusCode, h: r.headers, b: Buffer.concat(t) }));
  });
  q.on('error', mal); q.end();
});
const guardar = (nombre, dato) => {
  if (test.info().repeatEachIndex) return;
  fs.writeFileSync(path.join(OUT, nombre), Buffer.isBuffer(dato) ? dato : JSON.stringify(dato, null, 2));
};
/** Píxeles azules (firma de A), verdes (foto de A) y magenta (archivos de B) de un PDF ya renderizado. */
async function colores(pdf, nombre) {
  const base = test.info().outputPath(nombre);
  fs.writeFileSync(`${base}.pdf`, pdf);
  execFileSync('pdftoppm', ['-r', '60', '-png', `${base}.pdf`, base], { stdio: 'ignore' });
  const total = { azul: 0, verde: 0, magenta: 0, paginas: 0 };
  for (const f of fs.readdirSync(path.dirname(base)).filter((x) => x.startsWith(nombre) && x.endsWith('.png')).sort()) {
    const { data, info } = await sharp(path.join(path.dirname(base), f)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
    let a = 0, v = 0, m = 0;
    for (let i = 0; i < data.length; i += info.channels) {
      const [r, g, b] = [data[i], data[i + 1], data[i + 2]];
      if (r < 40 && g > 30 && g < 90 && b > 190) a++;
      if (r < 40 && g > 140 && b > 50 && b < 110) v++;
      if (r > 200 && g < 40 && b > 170) m++;
    }
    total.paginas++; total.azul += a; total.verde += v; total.magenta += m;
    if (a || v || m) guardar(`${nombre}.png`, fs.readFileSync(path.join(path.dirname(base), f)));
  }
  return total;
}
const restaurar = async () => {
  await sql`DELETE FROM proyecto_sustentos WHERE proyecto_id = ${A.proyecto} AND doc_url NOT IN (${A.archivos.sustento}, ${A.archivos.sustentoAntiguo})`;
  await sql`UPDATE proyectos SET sustento_doc_url = ${A.archivos.sustento} WHERE id = ${A.proyecto}`;
};
const ponerSustento = (alias, url) => como(alias, `/cronograma/proyectos/${A.proyecto}/sustento`, {
  method: 'POST', body: { sustento_doc_url: url, sustento_doc_nombre: 'qa.pdf' },
});
const fichaIluminacion = async (grafico, notasCampo) => {
  const r = await como('monitoristaA', '/monitoreo/fichas/iluminacion', { method: 'POST', body: {
    accion: 'borrador', proyectoId: A.proyecto, agenteId: A.agente, equipoId: A.equipo, fechaCampo: '2026-12-11',
    horaInicio: '08:00', horaFin: '09:00', puntoMonitoreo: 'QA', notasCampo, datosAgente: { area: 'QA', graficoReferencialUrl: grafico, resultados: [] },
  } });
  return { status: r.status, id: r.status < 300 ? JSON.parse(r.b).fichaId : null, texto: r.b.toString().slice(0, 300) };
};

test.beforeAll(() => { sql = postgres(process.env.DATABASE_URL_ADMIN, { max: 1 }); });
test.afterAll(() => sql.end());

test('CP-413 · sin sesión: 401 o 404 y ningún byte, por la API y por la web', async () => {
  const filas = [];
  for (const [tipo, url] of Object.entries(A.archivos)) for (const base of [API, `${WEB}/api`, WEB]) {
    const r = await fetch(base + encodeURI(url), { redirect: 'manual' });
    const igual = Buffer.from(await r.arrayBuffer()).equals(disco(url));
    filas.push({ tipo, origen: base.replace(/^http:\/\/[^:]+/, ''), status: r.status, entregaArchivo: igual });
  }
  guardar('EV-CP-413_sin_sesion.json', filas);
  expect(filas.filter((f) => ![401, 404].includes(f.status) || f.entregaArchivo)).toEqual([]);
});

test('CP-414 · token inválido, vencido, alterado o firmado con otra clave: 401', async () => {
  const cookie = await sesion('adminA');
  const bueno = cookie.match(/sigma_token=([^;]+)/)[1];
  const { iat, exp, ...carga } = jwt.decode(bueno);
  const [h, p, f] = bueno.split('.');
  const otra = Buffer.from(JSON.stringify({ ...jwt.decode(bueno), programaId: B.programa })).toString('base64url');
  const casos = {
    basura: 'no-es-un-token', vacio: '',
    vencido: jwt.sign({ ...carga, iat: iat - 7200, exp: exp - 86400 * 30 }, process.env.SS27_JWT),
    otraClave: jwt.sign(carga, 'x'.repeat(64)), cargaAlterada: `${h}.${otra}.${f}`,
    sinFirma: `${Buffer.from('{"alg":"none","typ":"JWT"}').toString('base64url')}.${p}.`,
  };
  const res = {};
  for (const [k, t] of Object.entries(casos)) for (const via of ['cookie', 'bearer']) {
    const r = await pedir(via === 'cookie' ? `sigma_token=${t}` : '', A.archivos.firma, via === 'bearer' ? { headers: { authorization: `Bearer ${t}` } } : {});
    res[`${k}/${via}`] = r.status;
  }
  guardar('EV-CP-414_tokens.json', res);
  expect([...new Set(Object.values(res))]).toEqual([401]);
  // Control: el mismo token sin tocar sí entra.
  expect((await pedir(`sigma_token=${bueno}`, A.archivos.firma)).status).toBe(200);
});

test('CP-415 · con permiso: 200, mismos bytes, sin caché compartida y documentos como adjunto', async () => {
  const res = [];
  for (const k of ['firma', 'sustento', 'foto', 'informe']) {
    const r = await como('adminA', A.archivos[k]);
    res.push({ k, status: r.status, tipo: r.h.get('content-type'), cache: r.h.get('cache-control'), nosniff: r.h.get('x-content-type-options'), csp: r.h.get('content-security-policy'), adjunto: /^attachment/.test(r.h.get('content-disposition') ?? '') });
    expect(r.status, k).toBe(200);
    expect(r.b.equals(disco(A.archivos[k])), k).toBe(true);
  }
  guardar('EV-CP-415_cabeceras.json', res);
  for (const r of res) {
    expect(r.cache).toBe('private, no-store');
    expect(r.nosniff).toBe('nosniff');
    expect(r.adjunto).toBe(['sustento', 'informe'].includes(r.k));
  }
});

test('CP-416 · archivo en disco sin entidad: 404 para todos', async () => {
  for (const a of ['adminA', 'liderA', 'monitoristaA']) expect((await como(a, A.archivos.huerfano)).status, a).toBe(404);
});

test('CP-417 · rutas que intentan salir de uploads, carpetas, HEAD y nombres con tildes', async () => {
  const c = await sesion('adminA');
  const n = A.archivos.firma.split('/').pop();
  const res = {};
  for (const r of ['/uploads/../package.json', '/uploads/%2e%2e/package.json', '/uploads/firmas/..%2f..%2fpackage.json', '/uploads/firmas/%2e%2e/%2e%2e/.env',
    '/uploads/firmas/..%5c..%5cpackage.json', `/uploads/firmas/${n}::$DATA`, `/uploads/firmas/${n}%00.png`, `/uploads/firmas//${n}`, `/uploads/FIRMAS/${n}`, '/uploads/firmas', '/uploads/firmas/', '/uploads/', '/uploads'])
    res[r.replace(n, '<firma>')] = await crudo(r, c).then((x) => ({ status: x.status, fuga: /dependencies|JWT_SECRET/.test(x.b.toString()) || x.b.equals(disco(A.archivos.firma)) }));
  guardar('EV-CP-417_rutas.json', res);
  expect(Object.entries(res).filter(([, x]) => x.status < 400 || x.status >= 500 || x.fuga)).toEqual([]);
  const head = await crudo(A.archivos.firma, c, 'HEAD');
  expect([head.status, head.b.length]).toEqual([200, 0]);
  expect((await crudo(A.archivos.firma, '', 'HEAD')).status).toBe(401);
  expect((await como('adminA', A.archivos.foto)).status, 'nombre con espacios, ñ y tilde').toBe(200);
});

const ROLES = ['adminA', 'liderA', 'supervisorA', 'monitoristaA', 'gabineteA', 'aprobadorA', 'soporteA', 'lecturaA'];
async function matriz(tipos, permitidos, archivo) {
  const res = {};
  for (const a of ROLES) for (const t of tipos) res[`${D.usuarios[a].rol} · ${t}`] = { esperado: permitidos.includes(a) ? 200 : 404, status: (await como(a, A.archivos[t])).status };
  guardar(archivo, res);
  expect(Object.entries(res).filter(([, r]) => r.status !== r.esperado)).toEqual([]);
}
test('CP-418 · firmas: solo roles que ven o revisan fichas', async () => {
  await matriz(['firma', 'firmaUsuario'], ['adminA', 'liderA', 'supervisorA', 'monitoristaA', 'gabineteA', 'aprobadorA'], 'EV-CP-418_firmas_por_rol.json');
});
test('CP-419 · sustentos: solo roles con cronograma:registrar_dias', async () => {
  await matriz(['sustento'], ['adminA', 'liderA'], 'EV-CP-419_sustentos_por_rol.json');
});

test('CP-420 · otro programa: 404 en todos los tipos; el owner solo descarga del programa en que está', async () => {
  const res = {};
  for (const a of ['adminA', 'owner']) for (const [t, u] of Object.entries(B.archivos)) res[`${a} · ${t}`] = (await como(a, u)).status;
  for (const t of ['firma', 'sustento']) res[`adminB · A.${t}`] = (await como('adminB', A.archivos[t])).status;
  res['adminA con X-Programa de B'] = (await como('adminA', B.archivos.firma, { headers: { 'x-programa': B.codigo } })).status;
  guardar('EV-CP-420_otro_programa.json', res);
  expect(Object.entries(res).filter(([k, s]) => (k.includes('X-Programa') ? ![403, 404].includes(s) : s !== 404))).toEqual([]);
  const r = await fetch(`${API}/auth/cambiar-programa`, { method: 'POST', headers: { cookie: await entrar('owner'), 'content-type': 'application/json' }, body: JSON.stringify({ codigo: A.codigo }) });
  expect(r.status).toBe(200);
  const enA = r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  expect((await pedir(enA, A.archivos.firma)).status, 'owner dentro de A').toBe(200);
  expect((await pedir(enA, B.archivos.firma)).status, 'owner dentro de A pide B').toBe(404);
});

for (const [tipo, alias] of [['sustento', 'liderA'], ['firma', 'supervisorA']])
  test(`CP-421 · registrar como sustento propio la ruta de un ${tipo} de otro programa no da acceso (${alias})`, async () => {
    try {
      const antes = await como(alias, B.archivos[tipo]);
      expect(antes.status).toBe(404);
      const alta = await ponerSustento(alias, B.archivos[tipo]);
      const despues = await como(alias, B.archivos[tipo]);
      const fuga = despues.b.equals(disco(B.archivos[tipo]));
      guardar(`EV-CP-421_${tipo}.json`, { actor: `${D.usuarios[alias].rol} de ${A.codigo}`, archivoDe: B.codigo, antes: antes.status, registroSustento: alta.status, despues: despues.status, bytesDelOtroPrograma: fuga });
      expect({ status: despues.status, fuga }).toEqual({ status: 404, fuga: false });
    } finally { await restaurar(); }
  });

for (const [campo, armar] of [['gráfico', (u) => [u]], ['notas de campo', (u) => [null, u]]])
test(`CP-422 · escribir en una ficha (${campo}) la ruta de una firma de otro programa no da acceso`, async () => {
  const f = {};
  try {
    expect((await como('monitoristaA', B.archivos.firmaUsuario)).status).toBe(404);
    Object.assign(f, await fichaIluminacion(...armar(B.archivos.firmaUsuario)));
    const r = await como('monitoristaA', B.archivos.firmaUsuario);
    const fuga = r.b.equals(disco(B.archivos.firmaUsuario));
    guardar(`EV-CP-422_${campo.split(' ')[0]}.json`, { actor: `monitorista de ${A.codigo}`, archivoDe: B.codigo, antes: 404, guardarFicha: f.status, respuesta: f.texto, despues: r.status, bytesDelOtroPrograma: fuga });
    expect({ status: r.status, fuga }).toEqual({ status: 404, fuga: false });
  } finally { if (f.id) await sql`DELETE FROM fichas_monitoreo WHERE id = ${f.id}`; }
});

test('CP-423 · resto de categorías por rol', async () => {
  const todos = ROLES;
  const esperado = {
    certificado: todos.filter((a) => a !== 'aprobadorA'), headcount: todos.filter((a) => a !== 'aprobadorA'),
    ausencia: ['adminA'], habilitacion: ['adminA'], portada: todos,
    informe: todos.slice(0, 6), foto: todos.slice(0, 6), datosEquipo: todos.slice(0, 6),
  };
  const res = {};
  for (const [t, ok] of Object.entries(esperado)) for (const a of todos) res[`${t} · ${D.usuarios[a].rol}`] = { esperado: ok.includes(a) ? 200 : 404, status: (await como(a, A.archivos[t])).status };
  guardar('EV-CP-423_categorias.json', res);
  expect(Object.entries(res).filter(([, r]) => r.status !== r.esperado)).toEqual([]);
});

test('CP-424 · permiso retirado o usuario desactivado con la sesión abierta', async () => {
  const u = D.usuarios.temporalA;
  const cambiar = (b, ruta = '') => como('adminA', `/usuarios/${u.id}${ruta}`, { method: 'PATCH', body: b });
  const ficha = (activo) => ({ nombres: 'QA temporalA', apellidos: 'Ficticio', email: u.email, activo });
  const res = {};
  try {
    const c1 = await entrar('temporalA');
    res.inicial = (await pedir(c1, A.archivos.sustento)).status;
    const rol = await cambiar({ rol: 'supervisor' }, '/rol');
    res.cambioRol = rol.status;
    res.rolCambiado_sesionAbierta = (await pedir(c1, A.archivos.sustento)).status;
    res.rolCambiado_sesionNueva = (await pedir(await entrar('temporalA'), A.archivos.sustento)).status;
    await cambiar({ rol: 'lider' }, '/rol');
    const c2 = await entrar('temporalA');
    res.rolDevuelto = (await pedir(c2, A.archivos.sustento)).status;
    res.desactivar = (await cambiar(ficha(false))).status;
    res.desactivado_sesionAbierta = (await pedir(c2, A.archivos.sustento)).status;
  } finally {
    await sql`UPDATE usuarios SET activo = true WHERE id = ${u.id}`;
    guardar('EV-CP-424_sesion_abierta.json', res);
  }
  expect(res).toEqual({ inicial: 200, cambioRol: 200, rolCambiado_sesionAbierta: 401, rolCambiado_sesionNueva: 404, rolDevuelto: 200, desactivar: 200, desactivado_sesionAbierta: 401 });
});

test('CP-425 · el PDF de la ficha incorpora la firma y el gráfico guardados', async () => {
  const r = await como('adminA', `/monitoreo/fichas/${A.ficha}/ficha-campo/pdf`);
  expect(r.status, r.b.toString().slice(0, 200)).toBe(200);
  expect(r.b.subarray(0, 5).toString()).toBe('%PDF-');
  const c = await colores(r.b, 'EV-CP-425_pdf_ficha');
  test.info().annotations.push({ type: 'pdf', description: JSON.stringify(c) });
  expect(c.azul, 'firma').toBeGreaterThan(100);
  expect(c.verde, 'gráfico').toBeGreaterThan(100);
  expect(c.magenta).toBe(0);
});

test('CP-426 · el PDF omite rutas externas o fuera de uploads y no se cae', async () => {
  const [antes] = await sql`SELECT datos_agente FROM fichas_monitoreo WHERE id = ${A.ficha}`;
  try {
    for (const url of ['https://example.com/x.png', '/uploads/../package.json', '/uploads/no-existe.png']) {
      await sql`UPDATE fichas_monitoreo SET datos_agente = ${sql.json({ ...antes.datos_agente, graficoReferencialUrl: url })} WHERE id = ${A.ficha}`;
      const r = await como('adminA', `/monitoreo/fichas/${A.ficha}/ficha-campo/pdf`);
      expect(r.status, url).toBe(200);
      expect(r.b.includes('dependencies'), url).toBe(false);
    }
  } finally { await sql`UPDATE fichas_monitoreo SET datos_agente = ${sql.json(antes.datos_agente)} WHERE id = ${A.ficha}`; }
});

test('CP-426 · el PDF no incorpora un archivo de otro programa', async () => {
  const f = await fichaIluminacion(B.archivos.firmaUsuario);
  try {
    if (!f.id) { expect(f.status).toBeGreaterThanOrEqual(400); return; }
    const r = await como('adminA', `/monitoreo/fichas/${f.id}/ficha-campo/pdf`);
    expect(r.status).toBe(200);
    const c = await colores(r.b, 'EV-CP-426_pdf_ajeno');
    test.info().annotations.push({ type: 'pdf', description: JSON.stringify(c) });
    expect(c.magenta, 'píxeles del archivo del programa B').toBe(0);
  } finally { if (f.id) await sql`DELETE FROM fichas_monitoreo WHERE id = ${f.id}`; }
});

test('CP-427 · navegador: la firma se ve con sesión y no reaparece al cerrarla', async ({ page, context }) => {
  await page.goto(`${WEB}/login`, { waitUntil: 'networkidle' });
  await page.locator('input[type="email"]').fill(D.usuarios.adminA.email);
  await page.locator('input[type="password"]').fill(D.clave);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL(/\/inicio$/, { timeout: 30_000 });
  await page.evaluate(() => Promise.race([navigator.serviceWorker?.ready, new Promise((r) => setTimeout(r, 8000))]));
  const url = `/api${encodeURI(A.archivos.firma)}`;
  const ver = () => page.evaluate(async (u) => { const r = await fetch(u); return r.status; }, url);
  expect(await ver()).toBe(200);
  await page.evaluate((u) => new Promise((ok, mal) => { const i = new Image(); i.onload = ok; i.onerror = mal; i.src = u; document.body.prepend(i); }), url);
  if (!test.info().repeatEachIndex) await page.screenshot({ path: path.join(OUT, 'EV-CP-427_con_sesion.png') });
  const enCache = () => page.evaluate(async () => { const t = []; for (const n of await caches.keys()) for (const r of await (await caches.open(n)).keys()) if (/uploads\//.test(r.url)) t.push(r.url); return t; });
  const sw = await page.evaluate(async () => (await navigator.serviceWorker?.getRegistration())?.active?.state ?? 'sin service worker');
  test.info().annotations.push({ type: 'service worker', description: sw });
  expect(await enCache()).toEqual([]);
  expect(await page.evaluate(async () => (await fetch('/api/auth/logout', { method: 'POST' })).status)).toBeLessThan(300);
  expect(await ver()).toBe(401);
  // Pestaña nueva, misma sesión y service worker: la página abierta puede redirigir sola al login.
  const otra = await context.newPage();
  const nav = await otra.goto(WEB + url);
  expect(nav.status()).toBe(401);
  if (!test.info().repeatEachIndex) await otra.screenshot({ path: path.join(OUT, 'EV-CP-427_sesion_cerrada.png') });
  await context.setOffline(true);
  expect(await otra.goto(WEB + url).then((r) => r.status(), () => 'sin conexión')).not.toBe(200);
});

test('CP-429 · registrar o cambiar el sustento exige el permiso de cronograma', async () => {
  const res = {};
  try {
    for (const a of ['supervisorA', 'monitoristaA', 'soporteA', 'lecturaA']) {
      const r = await ponerSustento(a, `/uploads/sustentos/qa-ss27-falso-${a}.pdf`);
      const [p] = await sql`SELECT sustento_doc_url AS u FROM proyectos WHERE id = ${A.proyecto}`;
      res[D.usuarios[a].rol] = { status: r.status, sustentoReemplazado: p.u !== A.archivos.sustento };
      await restaurar();
    }
  } finally { await restaurar(); guardar('EV-CP-429_cambiar_sustento.json', res); }
  expect(Object.entries(res).filter(([, r]) => ![403, 404].includes(r.status) || r.sustentoReemplazado)).toEqual([]);
});

test('CP-430 · quien no puede ver firmas tampoco las obtiene en el PDF de la ficha', async () => {
  const res = {};
  for (const a of ['soporteA', 'lecturaA']) {
    const directo = (await como(a, A.archivos.firma)).status;
    const r = await como(a, `/monitoreo/fichas/${A.ficha}/ficha-campo/pdf`);
    const c = r.status === 200 ? await colores(r.b, `EV-CP-430_pdf_${a}`) : { azul: 0 };
    res[D.usuarios[a].rol] = { firmaDirecta: directo, pdf: r.status, pixelesDeLaFirma: c.azul };
  }
  guardar('EV-CP-430_pdf_sin_permiso.json', res);
  expect(Object.entries(res).filter(([, r]) => r.pixelesDeLaFirma > 0)).toEqual([]);
});

test('CP-421 · una ruta ajena que ya estaba guardada tampoco da acceso', async () => {
  const res = {};
  try {
    for (const tipo of ['sustento', 'firma', 'certificado']) {
      await sql`UPDATE proyectos SET sustento_doc_url = ${B.archivos[tipo]} WHERE id = ${A.proyecto}`;
      await sql`INSERT INTO proyecto_sustentos (proyecto_id, doc_url, doc_nombre, tenant_id) VALUES (${A.proyecto}, ${B.archivos[tipo]}, 'qa.pdf', ${A.programa})`;
      res[tipo] = (await como('liderA', B.archivos[tipo])).status;
      await restaurar();
    }
  } finally { await restaurar(); guardar('EV-CP-421_ya_guardada.json', res); }
  expect(res).toEqual({ sustento: 404, firma: 404, certificado: 404 });
});

test('CP-426 · el PDF omite la firma y el gráfico de otro programa que ya estaban guardados', async () => {
  const [antes] = await sql`SELECT datos_agente FROM fichas_monitoreo WHERE id = ${A.ficha}`;
  try {
    await sql`UPDATE fichas_monitoreo SET datos_agente = ${sql.json({ ...antes.datos_agente, graficoReferencialUrl: B.archivos.grafico })} WHERE id = ${A.ficha}`;
    await sql`UPDATE ficha_firmas SET firma_imagen_url = ${B.archivos.firma} WHERE ficha_id = ${A.ficha}`;
    const r = await como('adminA', `/monitoreo/fichas/${A.ficha}/ficha-campo/pdf`);
    expect(r.status).toBe(200);
    const c = await colores(r.b, 'EV-CP-426_pdf_ya_guardada');
    const directo = [(await como('adminA', B.archivos.firma)).status, (await como('adminA', B.archivos.grafico)).status];
    guardar('EV-CP-426_ya_guardada.json', { pdf: r.status, pixelesDelOtroPrograma: c.magenta, descargaDirecta: directo });
    expect({ magenta: c.magenta, directo }).toEqual({ magenta: 0, directo: [404, 404] });
  } finally {
    await sql`UPDATE fichas_monitoreo SET datos_agente = ${sql.json(antes.datos_agente)} WHERE id = ${A.ficha}`;
    await sql`UPDATE ficha_firmas SET firma_imagen_url = ${A.archivos.firma} WHERE ficha_id = ${A.ficha}`;
  }
});

test('CP-473 · poner como portada propia la ruta de la portada de otro programa no da acceso', async () => {
  const propia = disco(A.archivos.portada);
  const res = { actor: `administrador de ${A.codigo}`, archivoDe: B.codigo };
  try {
    res.antes = (await como('adminA', B.archivos.portada)).status;
    const g = await como('adminA', `/configuracion-espacio/${A.codigo}`, { method: 'PATCH', body: { imagenUrl: B.archivos.portada } });
    res.guardarPortada = g.status;
    const d = await como('adminA', B.archivos.portada);
    res.despues = d.status;
    res.bytesDelOtroPrograma = d.b.equals(disco(B.archivos.portada));
    res.tambienLaVeSoloLectura = (await como('lecturaA', B.archivos.portada)).status;
  } finally {
    await sql`UPDATE programas SET imagen_url = ${A.archivos.portada} WHERE id = ${A.programa}`;
    fs.writeFileSync(path.join(process.cwd(), A.archivos.portada), propia);
    guardar('EV-CP-473_portada.json', res);
  }
  expect(res.antes).toBe(404);
  expect({ despues: res.despues, fuga: res.bytesDelOtroPrograma }).toEqual({ despues: 404, fuga: false });
});

test('CP-474 · el sustento subido por la pantalla se registra, se descarga y se reemplaza', async ({ page }) => {
  const res = {};
  const pdf = (t) => Buffer.from(`%PDF-1.4\n% ${t}\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj 2 0 obj<</Type/Pages/Kids[]/Count 0>>endobj\ntrailer<</Root 1 0 R>>\n%%EOF`);
  try {
    await page.goto(`${WEB}/login`, { waitUntil: 'networkidle' });
    await page.locator('input[type="email"]').fill(D.usuarios.liderA.email);
    await page.locator('input[type="password"]').fill(D.clave);
    await page.locator('button[type="submit"]').click();
    await page.waitForURL((u) => !/login/.test(u.pathname), { timeout: 30_000 });
    for (const n of [1, 2]) {
      await page.goto(`${WEB}/espacios/${A.codigo.toLowerCase()}/cronograma/${A.proyecto}/activar`, { waitUntil: 'networkidle' });
      const [sube] = await Promise.all([
        page.waitForResponse((r) => /uploads\/sustento$/.test(r.url())),
        page.locator('input[type="file"]').setInputFiles({ name: `qa-${n}.pdf`, mimeType: 'application/pdf', buffer: pdf('QA pantalla ' + n) }),
      ]);
      const { url } = await sube.json();
      const boton = page.getByRole('button', { name: /Guardar sustento/ });
      await expect(boton).toBeEnabled();
      const [guarda] = await Promise.all([page.waitForResponse((r) => /\/sustento$/.test(r.url()) && /cronograma/.test(r.url())), boton.click()]);
      const baja = await como('liderA', url);
      const [p] = await sql`SELECT sustento_doc_url AS u FROM proyectos WHERE id = ${A.proyecto}`;
      res[`vuelta ${n}`] = { subir: sube.status(), guardar: guarda.status(), descargar: baja.status, mismosBytes: baja.b.equals(pdf('QA pantalla ' + n)), vigente: p.u === url, supervisor: (await como('supervisorA', url)).status, otroPrograma: (await como('adminB', url)).status };
      if (n === 2) {
        await page.goto(`${WEB}/espacios/${A.codigo.toLowerCase()}/cronograma/${A.proyecto}/activar`, { waitUntil: 'networkidle' });
        if (!test.info().repeatEachIndex) await page.screenshot({ path: path.join(OUT, 'EV-CP-474_pantalla.png'), fullPage: true });
      }
    }
  } finally { await restaurar(); guardar('EV-CP-474_subida.json', res); }
  const ok = { subir: 201, guardar: 200, descargar: 200, mismosBytes: true, vigente: true, supervisor: 404, otroPrograma: 404 };
  expect(res).toEqual({ 'vuelta 1': ok, 'vuelta 2': ok });
});

test('CP-475 · un sustento anterior a la migración 0149 sigue disponible para el líder', async ({ page }) => {
  const lista = JSON.parse((await como('liderA', `/cronograma/proyectos/${A.proyecto}/sustentos`)).b);
  const res = { enElHistorialDelProyecto: lista.historial.some((h) => h.url === A.archivos.sustentoAntiguo), archivoEnDisco: disco(A.archivos.sustentoAntiguo).length > 0 };
  for (const a of ['adminA', 'liderA']) res[D.usuarios[a].rol] = (await como(a, A.archivos.sustentoAntiguo)).status;
  res.otroPrograma = (await como('adminB', A.archivos.sustentoAntiguo)).status;
  guardar('EV-CP-475_sustento_antiguo.json', res);
  // Lo mismo desde la pantalla: se abre el documento del historial.
  await page.goto(`${WEB}/login`, { waitUntil: 'networkidle' });
  await page.locator('input[type="email"]').fill(D.usuarios.liderA.email);
  await page.locator('input[type="password"]').fill(D.clave);
  await page.locator('button[type="submit"]').click();
  await page.waitForURL((u) => !/login/.test(u.pathname), { timeout: 30_000 });
  await page.goto(`${WEB}/espacios/${A.codigo.toLowerCase()}/cronograma/${A.proyecto}/activar`, { waitUntil: 'networkidle' });
  if (!test.info().repeatEachIndex) await page.screenshot({ path: path.join(OUT, 'EV-CP-475_historial.png'), fullPage: true });
  await page.goto(`${WEB}/api${encodeURI(A.archivos.sustentoAntiguo)}`).catch(() => {});
  if (!test.info().repeatEachIndex) await page.screenshot({ path: path.join(OUT, 'EV-CP-475_abrir.png') });
  expect(res).toEqual({ enElHistorialDelProyecto: true, archivoEnDisco: true, administrador: 200, lider_proyecto: 200, otroPrograma: 404 });
});

test('CP-476 · cronograma, exportaciones, cadena e informes: 403 sin permiso y 200 con él', async () => {
  test.setTimeout(240_000);
  const F = `/monitoreo/fichas/${A.ficha}`;
  const informe = { method: 'POST', body: { proyectoId: A.proyecto, agenteId: A.agente } };
  const lectura = [
    ['ficha de campo PDF', `${F}/ficha-campo/pdf`], ['plantilla PDF', `${F}/export/iluminacion-plantilla-pdf`], ['plantilla Excel', `${F}/export/iluminacion-plantilla-excel`],
    ['cadena', `/cadenas-custodia/${A.cadena}/descargar`], ['informe: descargar', `/informes/version/${A.version}/descargar`], ['informe: previsualizar', '/informes/previsualizar', informe],
  ];
  const res = {};
  const probar = async (nombre, url, o, ok, exito = 200) => {
    for (const a of ROLES) {
      const r = await como(a, url, o);
      res[`${nombre} · ${D.usuarios[a].rol}`] = { esperado: ok.includes(a) ? exito : 403, status: r.status, ...(r.status >= 400 && r.status !== 403 ? { error: r.b.toString().slice(0, 160) } : {}) };
    }
  };
  // Reglas anteriores al arreglo: las plantillas Excel y su PDF son de CV (422 al rol autorizado de SM) y el monitorista no entra al módulo de cadenas.
  for (const [n, u, o] of lectura) await probar(n, u, o, ROLES.slice(0, 6).filter((a) => n !== 'cadena' || a !== 'monitoristaA'), n.startsWith('plantilla') ? 422 : 200);
  { const r = await como('adminB', `/monitoreo/fichas/${B.ficha}/export/iluminacion-plantilla-excel`); res['plantilla Excel de CV · administrador de CV'] = { esperado: 200, status: r.status, ...(r.status >= 400 ? { error: r.b.toString().slice(0, 160) } : {}) }; }
  await probar('sustentos: listar', `/cronograma/proyectos/${A.proyecto}/sustentos`, undefined, ['adminA', 'liderA']);
  for (const a of ['supervisorA', 'monitoristaA', 'gabineteA', 'aprobadorA', 'soporteA', 'lecturaA']) {
    const r = await como(a, `/cronograma/proyectos/${A.proyecto}/activar`, { method: 'POST', body: { fecha_inicio: '2026-12-01', fecha_fin: '2026-12-31', dias_traslado: 1, dias_induccion: 1, sustento_doc_url: A.archivos.sustento, sustento_doc_nombre: 'qa.pdf' } });
    res[`activar cronograma · ${D.usuarios[a].rol}`] = { esperado: 403, status: r.status };
  }
  for (const a of ['adminA', 'liderA']) { res[`cambiar sustento · ${D.usuarios[a].rol}`] = { esperado: 200, status: (await ponerSustento(a, A.archivos.sustento)).status }; }
  for (const [n, u, o] of lectura) { const r = await como('adminB', u, o); res[`${n} · administrador del otro programa`] = { esperado: '403 o 404', status: r.status, ok: [403, 404].includes(r.status) }; }
  await restaurar();
  guardar('EV-CP-476_roles.json', res);
  expect(Object.entries(res).filter(([, r]) => !(r.ok ?? r.status === r.esperado))).toEqual([]);
});

test('CP-477 · iluminación: guardar y volver a editar una ficha con su propio gráfico', async () => {
  const verde = await sharp({ create: { width: 240, height: 90, channels: 3, background: { r: 0, g: 170, b: 80 } } }).png().toBuffer();
  const base = { accion: 'borrador', proyectoId: A.proyecto, agenteId: A.agente, equipoId: A.equipo, fechaCampo: '2026-12-13', horaInicio: '08:00', horaFin: '09:00', puntoMonitoreo: 'QA' };
  const enviar = async (extra, datosAgente) => { const r = await como('monitoristaA', '/monitoreo/fichas/iluminacion', { method: 'POST', body: { ...base, ...extra, datosAgente: { area: 'QA', resultados: [], ...datosAgente } } }); return { status: r.status, j: JSON.parse(r.b) }; };
  const res = {}; let id;
  try {
    const alta = await enviar({}, { graficoReferencialImagen: `data:image/png;base64,${verde.toString('base64')}` });
    id = alta.j.fichaId; const url = alta.j.graficoReferencialUrl;
    res.crearConImagen = alta.status;
    res.verGrafico = (await como('monitoristaA', url)).status;
    res.volverAGuardar = (await enviar({ fichaId: id, codigoCadena: alta.j.codigoCadena }, { graficoReferencialUrl: url })).status;
    const r = await como('monitoristaA', `/monitoreo/fichas/${id}/ficha-campo/pdf`);
    res.pdf = r.status; res.graficoEnPdf = (await colores(r.b, 'EV-CP-477_pdf')).verde > 100;
    res.graficoDeOtroPrograma = (await enviar({ fichaId: id }, { graficoReferencialUrl: B.archivos.grafico })).status;
    res.graficoDeOtraFicha = (await enviar({ fichaId: id }, { graficoReferencialUrl: A.archivos.grafico })).status;
    const img = `data:image/png;base64,${verde.toString('base64')}`;
    res.firmar = (await como('monitoristaA', `/monitoreo/fichas/${id}/firmas`, { method: 'POST', body: { firmas: [{ rolFirmante: 'monitorista', imagenBase64: img, nombreFirmante: 'QA' }, { rolFirmante: 'cliente', imagenBase64: img, nombreFirmante: 'QA' }] } })).status;
    const filas = await sql`SELECT firma_imagen_url AS u FROM ficha_firmas WHERE ficha_id = ${id} AND firma_imagen_url IS NOT NULL`;
    res.verFirmasCapturadas = [];
    for (const { u } of filas) res.verFirmasCapturadas.push((await como('monitoristaA', u)).status);
  } finally { guardar('EV-CP-477_iluminacion.json', res); if (id) await sql`DELETE FROM fichas_monitoreo WHERE id = ${id}`; }
  expect(res).toEqual({ crearConImagen: 201, verGrafico: 200, volverAGuardar: 201, pdf: 200, graficoEnPdf: true, graficoDeOtroPrograma: 400, graficoDeOtraFicha: 400, firmar: 200, verFirmasCapturadas: [200, 200] });
});

test('CP-478 · la firma predefinida solo sale en el PDF del programa de su dueño', async () => {
  const res = {};
  for (const [k, a] of [['A', 'adminA'], ['B', 'adminB']]) {
    const r = await como(a, `/monitoreo/fichas/${D[k].fichaPredefinida}/ficha-campo/pdf`);
    const c = r.status === 200 ? await colores(r.b, `EV-CP-478_pdf_${k}`) : {};
    res[k] = { pdf: r.status, firmaEnPdf: c.magenta > 100, descargaDirecta: (await como(a, B.archivos.predefinida)).status };
  }
  guardar('EV-CP-478_predefinida.json', res);
  expect(res).toEqual({ A: { pdf: 200, firmaEnPdf: false, descargaDirecta: 404 }, B: { pdf: 200, firmaEnPdf: true, descargaDirecta: 200 } });
});
