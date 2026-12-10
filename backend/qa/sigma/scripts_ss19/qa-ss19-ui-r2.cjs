/* eslint-disable @typescript-eslint/no-require-imports -- Script CommonJS de Node. */
/**
 * QA · SS-254 · SS-19 (SS HU-15) · Ronda 2 (retest, develop 18af9dfe) · CP-360 a CP-369 por HTTP real y en pantalla (Edge).
 * Igual que la ronda 1 (mismos datos E1–E4) más E5: 8 h con un corte de 3 h (DEF-45), veredicto de la jornada y O₂.
 *
 *   QA_NODE_MODULES=<backend> node qa-ss19-ui.cjs <url-front> <url-api> <DATABASE_URL_ADMIN> <carpeta-evidencias>
 *
 * Crea dos organizaciones desechables QA-SS19-A/B-*, con el módulo analisis_datos activo.
 *   A · cuatro detectores (PID y O2, una lectura por minuto salvo E4):
 *       E1 25/11 06:00–14:00 completo + 26/11 06:00–06:40 (incompleto)
 *       E2 25/11 06:00–08:00 (registro corto de 2 h)
 *       E3 25/11 06:00–07:00 y 13:00–14:00 (corte de 6 h)
 *       E4 25/11 06:00–14:00 cada 10 min (cadencia lenta, pide confirmación)
 *       usuarios: administrador, supervisor, monitorista y solo_lectura.
 *   B · E1 completo; administrador. Sirve para el aislamiento.
 * Al final borra todo y comprueba que no quede nada.
 */
const path = require('node:path');
const fs = require('node:fs');
const { randomUUID } = require('node:crypto');
const req = (m) => require(require.resolve(m, { paths: [process.env.QA_NODE_MODULES ?? process.cwd()] }));
const { chromium } = req('playwright');
const postgres = req('postgres');
const bcrypt = req('bcrypt');

const [FRONT, API, DB, OUT] = process.argv.slice(2);
if (!/@(localhost|127\.0\.0\.1)[:/]/.test(DB)) throw new Error('Solo base local.');
const CLAVE = 'QaSs19!' + randomUUID().slice(0, 8);
const SUF = randomUUID().slice(0, 6).toUpperCase();
const G = '/monitoreo/analisis-datos';

const hhmm = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
/** Filas «dd/mm/aaaa hh:mm:00,O2,PID» en los tramos [desde, hasta] (minutos desde 00:00), cada `paso` min. */
const filas = (dia, tramos, paso = 1) => {
  const out = [];
  for (const [a, b] of tramos) for (let m = a; m <= b; m += paso) out.push(`${dia} ${hhmm(m)}:00,20.9,${(0.4 + (m % 3) * 0.2).toFixed(1)}`);
  return out;
};
const csv = (...bloques) => ['Time,O2 (%vol),PID (ppm)', ...bloques.flat()].join('\r\n');
const DATOS = {
  E1: csv(filas('25/11/2026', [[360, 840]]), filas('26/11/2026', [[360, 400]])),
  E2: csv(filas('25/11/2026', [[360, 480]])),
  E3: csv(filas('25/11/2026', [[360, 420], [780, 840]])),
  E4: csv(filas('25/11/2026', [[360, 840]], 10)),
  E5: csv(filas('25/11/2026', [[360, 540], [720, 840]])),
};

const resultados = [];
const textos = {};
const api = {};
function anotar(cp, que, esperado, obtenido, ok, extra) {
  resultados.push({ cp, que, esperado, obtenido, resultado: ok ? 'Aprobado' : 'Fallido', ...(extra ? { extra } : {}) });
  console.log(`${ok ? '✓' : '✕'} ${cp} · ${que} → ${obtenido}`);
}
const cob = (m) => (m ?? []).filter((x) => /cobertura|medid|interrup|corte/i.test(x));

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const sql = postgres(DB, { max: 2, onnotice: () => {} });
  const orgs = {};
  const emails = [];
  try {
    const roles = Object.fromEntries((await sql`SELECT id, nombre FROM roles WHERE nombre IN ('administrador','supervisor','monitorista','solo_lectura')`).map((r) => [r.nombre, r.id]));
    const h = await bcrypt.hash(CLAVE, 10);
    for (const k of ['A', 'B']) {
      const id = randomUUID();
      const codigo = `QA-SS19-${k}-${SUF}`;
      await sql`INSERT INTO organizaciones(id, nombre) VALUES (${id}, ${'QA SS19 ' + k})`;
      await sql`INSERT INTO programas(id, tenant_id, nombre, codigo, es_demo, activo) VALUES (${id}, ${id}, ${'QA SS19 ' + k}, ${codigo}, true, true)`;
      await sql`INSERT INTO programa_modulos(programa_id, modulo_clave, activo) VALUES (${id}, 'analisis_datos', true) ON CONFLICT DO NOTHING`;
      await sql`INSERT INTO programa_rol_modulos(programa_id, rol_id, modulo_clave, visible) SELECT ${id}, r.id, 'analisis_datos', true FROM roles r ON CONFLICT DO NOTHING`;
      orgs[k] = { id, codigo };
    }
    const nuevo = async (quien, rol, k) => {
      const email = `qa-ss19-${quien}-${SUF}@sigma.test`.toLowerCase();
      const [u] = await sql`INSERT INTO usuarios (rol_id, nombres, apellidos, email, password_hash, activo, programa_id)
        VALUES (${roles[rol]}, ${'QA ' + quien}, 'SS19', ${email}, ${h}, true, ${orgs[k].id}) RETURNING id`;
      await sql`INSERT INTO usuario_programa_rol (usuario_id, programa_id, rol_id, activo) VALUES (${u.id}, ${orgs[k].id}, ${roles[rol]}, true) ON CONFLICT DO NOTHING`;
      emails.push(email);
      return email;
    };
    const cuentas = {
      adminA: await nuevo('admin-a', 'administrador', 'A'),
      supA: await nuevo('sup-a', 'supervisor', 'A'),
      monA: await nuevo('mon-a', 'monitorista', 'A'),
      lecA: await nuevo('lec-a', 'solo_lectura', 'A'),
      adminB: await nuevo('admin-b', 'administrador', 'B'),
    };
    console.log(`Organizaciones ${orgs.A.codigo} y ${orgs.B.codigo}. Espera de 61 s por la caché de programas.`);
    await new Promise((r) => setTimeout(r, 61_000));

    const sesion = async (email) => {
      const r = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email, password: CLAVE }) });
      if (r.status >= 300) throw new Error(`login ${email}: ${r.status}`);
      return r.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
    };
    const llamar = async (cookie, metodo, ruta, data) => {
      const esForm = data instanceof FormData;
      const r = await fetch(`${API}${ruta}`, { method: metodo, headers: { ...(cookie ? { cookie } : {}), ...(esForm || data === undefined ? {} : { 'content-type': 'application/json' }) },
        body: data === undefined ? undefined : esForm ? data : JSON.stringify(data) });
      const t = await r.text();
      let j; try { j = JSON.parse(t); } catch { j = t; }
      return { status: r.status, body: j };
    };
    const A = await sesion(cuentas.adminA);
    const B = await sesion(cuentas.adminB);
    const S = await sesion(cuentas.supA);
    const M = await sesion(cuentas.monA);
    const L = await sesion(cuentas.lecA);
    const serieDe = (k) => `SS19-${SUF}-${k}`;
    const importar = (cookie, k, confirmar) => {
      const f = new FormData();
      f.append('archivo', new Blob([DATOS[k]], { type: 'text/csv' }), `QA-SS19-${k}.csv`);
      f.append('detectores', JSON.stringify([{ clave: 'archivo:0', numeroSerie: serieDe(k), registrar: true }]));
      if (confirmar) f.append('confirmarCadencia', 'true');
      return llamar(cookie, 'POST', `${G}/importar`, f);
    };
    const qs = (o) => new URLSearchParams(Object.entries(o).filter(([, v]) => v !== undefined)).toString();
    const DIA = (d) => ({ desde: `2026-11-${d}T00:00:00`, hasta: `2026-11-${d}T23:59:59` });

    // ── Datos ──
    const imp = {};
    for (const k of ['E1', 'E2', 'E3', 'E5']) imp[k] = await importar(A, k);
    const e4sin = await importar(A, 'E4');
    const e4con = await importar(A, 'E4', true);
    const b1 = await importar(B, 'E1');
    console.log('Importaciones:', Object.fromEntries(Object.entries(imp).map(([k, v]) => [k, v.status])), 'E4 sin/con', e4sin.status, e4con.status, 'B', b1.status);
    const det = (await llamar(A, 'GET', `${G}/detectores`)).body;
    const equipoDe = {};
    for (const k of ['E1', 'E2', 'E3', 'E4', 'E5']) {
      const d = (Array.isArray(det) ? det : det?.detectores ?? []).find((x) => x.numeroSerie === serieDe(k));
      equipoDe[k] = d?.equipo ?? d?.codigo ?? serieDe(k);
    }
    // El equipo de la serie es el que trae `resumen`.
    const resumen = (await llamar(A, 'GET', `${G}/resumen`)).body;
    api.resumen_equipos = (resumen?.equipos ?? []).map((e) => e.equipo ?? e);
    for (const k of Object.keys(equipoDe)) {
      const eq = api.resumen_equipos.find((e) => String(e).includes(serieDe(k)));
      if (eq) equipoDe[k] = eq;
    }
    api.equipos = equipoDe;
    const serie = (cookie, k, gas, rango = {}) => llamar(cookie, 'GET', `${G}/serie?${qs({ equipo: equipoDe[k], gas, ...rango })}`);
    const seguridad = (cookie, k, rango = {}) => llamar(cookie, 'GET', `${G}/seguridad?${qs({ equipo: equipoDe[k], ...rango })}`);
    const veredicto = async (cookie, k, fecha) => { const r = await llamar(cookie, 'GET', `${G}/jornadas?${qs({ equipo: equipoDe[k], desde: '2026-11-01', hasta: '2026-11-30' })}`); return (Array.isArray(r.body) ? r.body : r.body?.jornadas ?? []).find((j) => j.fecha === fecha) ?? { status: r.status }; };
    const calidadDia = (seg, fecha, gas) => (Array.isArray(seg.body) ? seg.body : []).find((j) => j.fecha === fecha)?.calidadPorGas?.find((c) => c.gas === gas)?.calidad;

    // CP-360 · completo
    {
      const s = await serie(A, 'E1', 'PID', DIA('25'));
      const g = calidadDia(await seguridad(A, 'E1'), '2026-11-25', 'PID');
      api.cp360 = { serie: s.body?.calidad, jornadas: g, status: s.status };
      anotar('CP-360', 'E1 25/11 completo (8 h, 1/min) · Panel y Jornadas', 'sin motivos en los dos', `Panel ${s.status} motivos=${JSON.stringify(s.body?.calidad?.motivos)} · Jornadas motivos=${JSON.stringify(g?.motivos)}`,
        s.status === 200 && s.body?.calidad?.motivos?.length === 0 && g?.motivos?.length === 0);
    }
    // CP-361 · incompleto
    {
      const seg = await seguridad(A, 'E1');
      const g = calidadDia(seg, '2026-11-26', 'PID');
      anotar('CP-361', 'E1 26/11 de 40 min · Jornadas', 'motivo «Indicadores no disponibles: hay 40 min medidos… 60 min»', JSON.stringify(g?.motivos),
        (g?.motivos ?? []).some((m) => /hay 40 min medidos.*al menos 60 min medidos/.test(m)));
      const s2 = await serie(A, 'E2', 'PID');
      const g2 = calidadDia(await seguridad(A, 'E2'), '2026-11-25', 'PID');
      api.cp361_e2 = { serie: s2.body?.calidad, jornadas: g2, twa: s2.body?.exposicion?.twa ?? null, jornadas_serie: s2.body?.jornadas };
      anotar('CP-361', 'E2 registro de 2 h (DEF-45) · Panel y Jornadas', 'un motivo de cobertura: 120 min no alcanzan para el TWA (360 min)',
        `Panel motivos=${JSON.stringify(s2.body?.calidad?.motivos)} · Jornadas motivos=${JSON.stringify(g2?.motivos)} · jornada.motivo=«${s2.body?.jornadas?.[0]?.motivo}»`,
        cob(s2.body?.calidad?.motivos).length > 0 && cob(g2?.motivos).length > 0);
      const TWA120 = /se midieron 120 min; se requieren al menos 360 min medidos/;
      anotar('CP-361', 'E2 · el motivo dice los minutos medidos (120) y los requeridos (360) · Panel y Jornadas', '«Cobertura insuficiente para el TWA: se midieron 120 min; se requieren al menos 360 min medidos.» en los dos, una vez',
        `Panel=${JSON.stringify(s2.body?.calidad?.motivos)} · Jornadas=${JSON.stringify(g2?.motivos)}`,
        (s2.body?.calidad?.motivos ?? []).filter((m) => TWA120.test(m)).length === 1 && (g2?.motivos ?? []).filter((m) => TWA120.test(m)).length === 1);
      const v2 = await veredicto(A, 'E2', '2026-11-25');
      api.cp361_e2_veredicto = v2;
      anotar('CP-361', 'E2 · veredicto de la jornada (DEF-45: antes «Conforme»)', 'incompleta, con PID en gasesIncompletos', `estado=${v2.estado} · gasesIncompletos=${JSON.stringify(v2.gasesIncompletos)}`,
        v2.estado === 'incompleta' && (v2.gasesIncompletos ?? []).includes('PID'));
      const o2 = await serie(A, 'E2', 'O2');
      const go2 = calidadDia(await seguridad(A, 'E2'), '2026-11-25', 'O2');
      api.cp361_e2_o2 = { serie: o2.body?.calidad?.motivos, jornadas: go2?.motivos };
      anotar('CP-361', 'E2 · O₂ (valor instantáneo, sin TWA) no recibe el aviso TWA', 'sin motivos en Panel y Jornadas', `Panel=${JSON.stringify(o2.body?.calidad?.motivos)} · Jornadas=${JSON.stringify(go2?.motivos)}`,
        (o2.body?.calidad?.motivos ?? []).length === 0 && (go2?.motivos ?? []).length === 0);
      const v1 = await veredicto(A, 'E1', '2026-11-25');
      anotar('CP-360', 'E1 25/11 completo · veredicto de la jornada (regresión del arreglo)', 'conforme', `estado=${v1.estado} · gasesIncompletos=${JSON.stringify(v1.gasesIncompletos)}`, v1.estado === 'conforme');
    }
    // CP-362 · corte
    {
      const s = await serie(A, 'E3', 'PID');
      const g = calidadDia(await seguridad(A, 'E3'), '2026-11-25', 'PID');
      api.cp362 = { serie: s.body?.calidad, jornadas: g };
      anotar('CP-362', 'E3 corte de 6 h en 8 h · Panel y Jornadas', '«se midieron 125 de 480 min… menos del 50 %» en los dos',
        `Panel=${JSON.stringify(cob(s.body?.calidad?.motivos))} · Jornadas=${JSON.stringify(cob(g?.motivos))}`,
        (s.body?.calidad?.motivos ?? []).some((m) => /125 de 480 min/.test(m)) && (g?.motivos ?? []).some((m) => /125 de 480 min/.test(m)));
      anotar('CP-362', 'E3 · un solo motivo de cobertura que explica también el TWA (DEF-40)', '1 motivo de cobertura con «Para confiar en el TWA se requieren al menos 360 min»',
        `Panel=${cob(s.body?.calidad?.motivos).length} · Jornadas=${cob(g?.motivos).length}`,
        cob(s.body?.calidad?.motivos).length === 1 && cob(g?.motivos).length === 1 && /Para confiar en el TWA se requieren al menos 360 min/.test(cob(s.body?.calidad?.motivos)[0] ?? ''));
      const s5 = await serie(A, 'E5', 'PID');
      const g5 = calidadDia(await seguridad(A, 'E5'), '2026-11-25', 'PID');
      const v5 = await veredicto(A, 'E5', '2026-11-25');
      api.cp362_e5 = { serie: s5.body?.calidad, jornadas: g5, veredicto: v5 };
      anotar('CP-362', 'E5 8 h con un corte de 3 h (DEF-45) · Panel y Jornadas', '«se midieron 305 min; se requieren al menos 360 min medidos» en los dos',
        `Panel=${JSON.stringify(s5.body?.calidad?.motivos)} · Jornadas=${JSON.stringify(g5?.motivos)}`,
        [s5.body?.calidad?.motivos, g5?.motivos].every((m) => (m ?? []).some((x) => /se midieron 305 min; se requieren al menos 360 min medidos/.test(x))));
      anotar('CP-362', 'E5 · veredicto de la jornada', 'incompleta', `estado=${v5.estado} · gasesIncompletos=${JSON.stringify(v5.gasesIncompletos)}`, v5.estado === 'incompleta');
    }
    // CP-363 / CP-368 (API) · cadencia lenta
    {
      api.cp368 = { sin: { status: e4sin.status, code: e4sin.body?.code, advertencias: e4sin.body?.revision?.advertencias }, con: e4con.status };
      anotar('CP-368', 'E4 cada 10 min · importar sin confirmar y confirmando', '409 CADENCIA_REQUIERE_CONFIRMACION y luego 2xx',
        `sin=${e4sin.status} ${e4sin.body?.code} (${(e4sin.body?.revision?.advertencias ?? []).map((a) => `${a.gas} ${a.cadenciaMin}/${a.cadenciaMaxMin}`).join(', ')}) · con=${e4con.status}`,
        e4sin.status === 409 && e4sin.body?.code === 'CADENCIA_REQUIERE_CONFIRMACION' && e4con.status < 300);
      const s = await serie(A, 'E4', 'PID');
      const g = calidadDia(await seguridad(A, 'E4'), '2026-11-25', 'PID');
      anotar('CP-363', 'E4 cada 10 min · Panel y Jornadas', '«una lectura cada 10 min; el máximo… 5 min» en los dos',
        `Panel=${JSON.stringify(s.body?.calidad?.motivos)} · Jornadas=${JSON.stringify(g?.motivos)}`,
        [s.body?.calidad?.motivos, g?.motivos].every((m) => (m ?? []).some((x) => /una lectura cada 10 min; el máximo aceptable configurado es 5 min/.test(x))));
    }
    // CP-364 · rango de 2 días en el Panel
    {
      const s = await serie(A, 'E1', 'PID');
      api.cp364 = { calidad: s.body?.calidad, jornadas: (s.body?.jornadas ?? []).map((j) => ({ fecha: j.fecha, motivos: j.calidad?.motivos })) };
      anotar('CP-364', 'E1 rango completo (25/11 completo + 26/11 de 40 min) · Panel (DEF-46)', 'el aviso del Panel incluye el día de 40 min',
        `serie.calidad.motivos=${JSON.stringify(s.body?.calidad?.motivos)} · jornadas=${JSON.stringify(api.cp364.jornadas)}`,
        (s.body?.calidad?.motivos ?? []).some((m) => /40 min medidos/.test(m)));
      anotar('CP-364', 'E1 rango completo · el motivo identifica el día', '«2026-11-26: Indicadores no disponibles: hay 40 min medidos…» y nada del 25/11',
        JSON.stringify(s.body?.calidad?.motivos),
        (s.body?.calidad?.motivos ?? []).length === 1 && /^2026-11-26: Indicadores no disponibles: hay 40 min medidos/.test(s.body?.calidad?.motivos?.[0] ?? ''));
      api.cp364_cobertura = { exposicion: { periodoMin: s.body?.exposicion?.periodoMin, coberturaMin: s.body?.exposicion?.coberturaMin }, jornadas: (s.body?.jornadas ?? []).map((j) => ({ fecha: j.fecha, jornadaMin: j.jornadaMin, coberturaMin: j.coberturaMin })) };
    }
    // CP-365 · mismas cifras Panel (TS) vs Jornadas (SQL)
    {
      const filasCmp = [];
      for (const [k, d] of [['E1', '25'], ['E1', '26'], ['E2', '25'], ['E3', '25'], ['E4', '25']])
        for (const gas of ['PID', 'O2']) {
          const s = (await serie(A, k, gas, DIA(d))).body?.calidad;
          const g = calidadDia(await seguridad(A, k), `2026-11-${d}`, gas);
          const r = (x) => (x === null || x === undefined ? null : Math.round(x * 100) / 100);
          const a = [r(s?.periodoMin), r(s?.coberturaMedidaMin), r(s?.cadenciaMin)];
          const b = [r(g?.periodoMin), r(g?.coberturaMedidaMin), r(g?.cadenciaMin)];
          filasCmp.push({ equipo: k, dia: d, gas, panel: a, jornadas: b, igual: JSON.stringify(a) === JSON.stringify(b) && JSON.stringify(s?.motivos) === JSON.stringify(g?.motivos) });
        }
      api.cp365 = filasCmp;
      const dif = filasCmp.filter((f) => !f.igual);
      anotar('CP-365', 'periodo, cobertura, cadencia y motivos: Panel vs Jornadas (5 días × 2 gases)', '10 de 10 iguales',
        `${filasCmp.length - dif.length} de ${filasCmp.length} iguales${dif.length ? ' · distintos: ' + dif.map((f) => `${f.equipo} ${f.dia} ${f.gas} ${JSON.stringify(f.panel)}≠${JSON.stringify(f.jornadas)}`).join('; ') : ''}`,
        dif.length === 0);
    }
    // CP-369 · aislamiento y roles
    {
      const sB = await serie(B, 'E3', 'PID');
      const gB = await seguridad(B, 'E3');
      const fuga = (sB.body?.puntos?.length ?? 0) > 0 || /125 de 480/.test(JSON.stringify(sB.body)) || /125 de 480/.test(JSON.stringify(gB.body));
      api.cp369_b = { serie: { status: sB.status, puntos: sB.body?.puntos?.length ?? null, motivos: sB.body?.calidad?.motivos }, jornadas: { status: gB.status, n: Array.isArray(gB.body) ? gB.body.length : null } };
      anotar('CP-369', 'B pide la serie y las jornadas del equipo E3 de A', 'sin datos de A (404/400 o vacío)',
        `serie ${sB.status} lecturas=${sB.body?.puntos?.length ?? sB.body?.lecturas ?? '—'} · jornadas ${gB.status} n=${Array.isArray(gB.body) ? gB.body.length : '—'}`,
        !fuga && (!Array.isArray(gB.body) || gB.body.length === 0) && !(sB.status === 200 && (sB.body?.puntos?.length ?? 0) > 0));
      const porRol = {};
      for (const [rol, c] of [['supervisor', S], ['monitorista', M], ['solo_lectura', L]]) {
        const s = await serie(c, 'E3', 'PID');
        const g = calidadDia(await seguridad(c, 'E3'), '2026-11-25', 'PID');
        const put = await llamar(c, 'PUT', `${G}/umbrales/PID`, { unidad: 'ppm', limiteSuperior: 50, umbralCambio: 0.5 });
        porRol[rol] = { serie: s.status, motivoPanel: (s.body?.calidad?.motivos ?? []).some((m) => /125 de 480/.test(m)), motivoJornadas: (g?.motivos ?? []).some((m) => /125 de 480/.test(m)), putUmbral: put.status };
      }
      api.cp369_roles = porRol;
      anotar('CP-369', 'supervisor de A · ve el motivo y no configura', 'motivo en Panel y Jornadas; PUT umbrales 403',
        JSON.stringify(porRol), porRol.supervisor.serie === 200 && porRol.supervisor.motivoPanel && porRol.supervisor.motivoJornadas && porRol.supervisor.putUmbral === 403);
      anotar('OBS-208', 'monitorista y solo_lectura abren el módulo (actor de la HU y «usuarios de consulta» del doc del dev)', 'ven el motivo (doc del dev)', JSON.stringify({ monitorista: porRol.monitorista, solo_lectura: porRol.solo_lectura }), porRol.monitorista.serie === 200 && porRol.solo_lectura.serie === 200);
    }

    // ── Pantalla ──
    const browser = await chromium.launch({ channel: 'msedge' });
    const entrar = async (email, viewport = { width: 1440, height: 1000 }) => {
      const ctx = await browser.newContext({ viewport });
      const page = await ctx.newPage();
      for (let intento = 1; ; intento++) {
        await page.goto(`${FRONT}/login`, { waitUntil: 'networkidle', timeout: 120_000 });
        await page.waitForTimeout(2500);
        await page.locator('input[type="email"]').fill(email);
        await page.locator('input[type="password"]').fill(CLAVE);
        await page.locator('button[type="submit"]').click();
        try { await page.waitForURL((u) => !u.pathname.startsWith('/login'), { timeout: 30_000 }); break; } catch (e) { if (intento >= 3) throw e; }
      }
      return { ctx, page, foto: (n) => page.screenshot({ path: path.join(OUT, n), fullPage: true }) };
    };
    const ir = async (page, codigo, sufijo, params) => {
      await page.goto(`${FRONT}/espacios/${codigo}/analisis-datos${sufijo}?${qs(params)}`, { waitUntil: 'networkidle', timeout: 120_000 });
      await page.waitForTimeout(3000);
    };
    const avisos = async (page) => {
      const sec = page.getByTestId('avisos-calidad');
      if (!(await sec.count())) return { titulo: null, texto: '' };
      const pleg = sec.locator('button[aria-expanded="false"]');
      if (await pleg.count()) { await pleg.first().click(); await page.waitForTimeout(500); }
      return { titulo: (await sec.locator('h3').first().textContent())?.trim(), texto: (await sec.innerText()).replace(/\n+/g, ' / ') };
    };
    const principal = async (page) => (await page.locator('main').innerText().catch(() => page.locator('body').innerText())).replace(/\n+/g, ' / ');

    try {
      // CP-366 · Panel
      for (const [vista, vp] of [['1440', { width: 1440, height: 1000 }], ['375', { width: 375, height: 812 }]]) {
        const { ctx, page, foto } = await entrar(cuentas.supA, vp);
        await ir(page, orgs.A.codigo, '', { equipo: equipoDe.E3, gas: 'PID' });
        const av = await avisos(page);
        textos[`panelE3_${vista}`] = av;
        await foto(`EV-CP-366_panel_E3_corte_${vista}_r2.png`);
        const nCob = (av.texto.match(/Cobertura insuficiente|Faltan lecturas en parte del periodo/g) ?? []).length;
        anotar('CP-366', `Panel E3 (corte) · supervisor · ${vista} px`, 'aviso «Cobertura insuficiente: se midieron 125 de 480 min…»',
          `«${av.titulo}»: ${av.texto.slice(0, 420)}`, /se midieron 125 de 480 min/.test(av.texto), { avisosDeCobertura: nCob });
        if (vista === '1440') {
          anotar('DEF-40', 'Panel E3 · ¿un solo aviso de falta de lecturas? (reprueba de HU-12)', '1 aviso', `${nCob} avisos de falta de lecturas`, nCob === 1);
          await ir(page, orgs.A.codigo, '', { equipo: equipoDe.E2, gas: 'PID' });
          const av2 = await avisos(page);
          const kpi = await principal(page);
          textos.panelE2 = { avisos: av2, kpi: kpi.slice(0, 3000) };
          await foto('EV-DEF-45_panel_E2_registro_corto_r2.png');
          anotar('CP-366', 'Panel E2 (registro de 2 h, DEF-45) · supervisor', 'un aviso explica que la cobertura no alcanza para el TWA',
            `avisos «${av2.titulo}»: ${av2.texto.slice(0, 300) || '(sin bloque de avisos)'} · «No confiable» en pantalla=${/No confiable/.test(kpi)}`,
            /se midieron 120 min; se requieren al menos 360 min medidos/.test(av2.texto) && (av2.texto.match(/Cobertura insuficiente|Faltan lecturas en parte del periodo/g) ?? []).length === 1);
          await ir(page, orgs.A.codigo, '', { equipo: equipoDe.E5, gas: 'PID' });
          const av5 = await avisos(page);
          textos.panelE5 = av5;
          await foto('EV-DEF-45_panel_E5_corte_3h_r2.png');
          anotar('CP-362', 'Panel E5 (corte de 3 h, DEF-45) · supervisor', 'un aviso con 305 min y 360 requeridos',
            `avisos «${av5.titulo}»: ${av5.texto.slice(0, 300) || '(sin bloque de avisos)'}`,
            /se midieron 305 min; se requieren al menos 360 min medidos/.test(av5.texto) && (av5.texto.match(/Cobertura insuficiente|Faltan lecturas en parte del periodo/g) ?? []).length === 1);
          await ir(page, orgs.A.codigo, '', { equipo: equipoDe.E1, gas: 'PID' });
          const av1 = await avisos(page);
          textos.panelE1 = av1;
          await foto('EV-DEF-46_panel_E1_dos_dias_r2.png');
          anotar('CP-364', 'Panel E1 con el rango por defecto (25/11 + 26/11) · supervisor (DEF-46)', 'aviso del 26/11: 40 min medidos',
            `avisos «${av1.titulo}»: ${av1.texto.slice(0, 300) || '(sin bloque de avisos)'}`, /2026-11-26: Indicadores no disponibles: hay 40 min medidos/.test(av1.texto));
          textos.panelE1_kpi = (await principal(page)).slice(0, 3000);
        }
        await ctx.close();
      }
      // CP-367 · Jornadas
      {
        const { ctx, page, foto } = await entrar(cuentas.supA);
        await ir(page, orgs.A.codigo, '/jornadas', { equipo: equipoDe.E1, gas: 'PID' });
        const t1 = await principal(page);
        await foto('EV-CP-367_jornadas_E1_PID_r2.png');
        await ir(page, orgs.A.codigo, '/jornadas', { equipo: equipoDe.E4, gas: 'PID' });
        const t4 = await principal(page);
        await foto('EV-CP-367_jornadas_E4_cadencia_r2.png');
        await ir(page, orgs.A.codigo, '/jornadas', { equipo: equipoDe.E1, gas: 'O2' });
        const tO2 = await principal(page);
        await foto('EV-CP-367_jornadas_E1_O2_r2.png');
        // El veredicto de cada jornada se lista en el Panel (ListaJornadas), no en /jornadas.
        await ir(page, orgs.A.codigo, '', { equipo: equipoDe.E2, gas: 'PID' });
        const filaDe = async (k) => {
          const f = page.locator(`tr:has-text("${equipoDe[k]}"), li:has-text("${equipoDe[k]}")`).filter({ hasText: /25 nov/i });
          return (await f.count()) ? (await f.first().innerText()).replace(/\s+/g, ' ') : '(sin fila)';
        };
        const filas = { E1: await filaDe('E1'), E2: await filaDe('E2'), E5: await filaDe('E5') };
        const t2 = JSON.stringify(filas);
        await foto('EV-CP-367_panel_lista_jornadas_E2_r2.png');
        anotar('CP-367', 'Lista de jornadas del Panel · E2 (2 h) y E5 (corte 3 h) · supervisor (DEF-45)', 'E2 y E5 «Incompleta»; E1 25/11 «Conforme»',
          t2, /Incompleta/.test(filas.E2) && !/Conforme/.test(filas.E2) && /Incompleta/.test(filas.E5) && /Conforme/.test(filas.E1) && !/No conforme/.test(filas.E1));
        textos.jornadas = { E1_PID: t1.slice(0, 4000), E4_PID: t4.slice(0, 4000), E1_O2: tO2.slice(0, 4000), E2_PID: t2.slice(0, 4000) };
        const ok26 = /hay 40 min medidos en un periodo de 40 min; se requieren al menos 60 min medidos/.test(t1);
        const ok4 = /una lectura cada 10 min/.test(t4);
        const okO2 = /hay 40 min medidos/.test(tO2);
        anotar('CP-367', 'Jornadas · supervisor · E1 PID (26/11), E4 PID (cadencia) y E1 O2', 'motivo del día y del gas elegidos, con sus cifras',
          `E1 PID 26/11=${ok26} · E4 cadencia=${ok4} · E1 O2=${okO2}`, ok26 && ok4 && okO2);
        await ctx.close();
      }
      // CP-368 · Importar con cadencia lenta en pantalla
      {
        const { ctx, page, foto } = await entrar(cuentas.adminA);
        await page.goto(`${FRONT}/espacios/${orgs.A.codigo}/analisis-datos/importar`, { waitUntil: 'networkidle', timeout: 120_000 });
        await page.waitForTimeout(3000);
        let obtenido = '';
        let ok = false;
        try {
          const tmp = path.join(OUT, '_tmp_QA-SS19-E4b.csv');
          fs.writeFileSync(tmp, DATOS.E4.replace(/,20\.9,/g, ',20.8,'));
          await page.getByRole('radio', { name: /Crowcon/ }).first().click();
          await page.waitForTimeout(1500);
          await page.locator('input[type="file"]').first().setInputFiles(tmp);
          await page.waitForTimeout(4000);
          const pasos = [];
          for (let i = 0; i < 6; i++) {
            if (await page.getByRole('heading', { name: 'Revisa la cadencia antes de importar' }).count()) break;
            const serieIn = page.getByRole('textbox', { name: /serie/i }).first();
            if (await serieIn.isVisible().catch(() => false) && !(await serieIn.inputValue())) await serieIn.fill(`SS19-${SUF}-E4B`);
            const cat = page.locator('select').filter({ has: page.locator('option', { hasText: 'Selecciona un detector' }) }).first();
            if (await cat.isVisible().catch(() => false) && !(await cat.inputValue())) {
              const v = await cat.locator('option').evaluateAll((os, s) => os.find((o) => o.textContent.includes(s))?.value, serieDe('E4'));
              if (v) await cat.selectOption(v);
              await page.waitForTimeout(1000);
            }
            let clic = null;
            for (const nombre of [/^Importar/, /Revisar/, /Continuar/, /Siguiente/, /Registrar/]) {
              const b = page.getByRole('button', { name: nombre }).first();
              if (await b.isVisible().catch(() => false) && await b.isEnabled().catch(() => false)) { clic = await b.textContent(); await b.click(); break; }
            }
            pasos.push(`${(await page.locator('#subir-archivos-titulo').textContent().catch(() => '?'))?.trim()} → ${clic?.trim() ?? 'sin botón'}`);
            await page.waitForTimeout(4000);
            if (!clic) break;
          }
          textos.importarPasos = pasos;
          const vis = page.getByRole('heading', { name: 'Revisa la cadencia antes de importar' }).first();
          ok = await vis.isVisible().catch(() => false);
          const bloque = ok ? await vis.locator('xpath=ancestor::*[self::section or self::div or self::form][1]').innerText() : (await principal(page)).slice(0, 600);
          obtenido = bloque.replace(/\n+/g, ' / ').slice(0, 500);
          ok = ok && /una lectura cada 10 min/.test(obtenido) && /máximo aceptable configurado es 5 min/.test(obtenido);
          fs.rmSync(tmp, { force: true });
        } catch (e) { obtenido = `automatización: ${e.message.split('\n')[0]}`; }
        await foto('EV-CP-368_importar_cadencia_lenta_r2.png');
        textos.importar = obtenido;
        anotar('CP-368', 'Importar en pantalla un archivo cada 10 min · administrador', '«Revisa la cadencia antes de importar» con 10 min y el máximo de 5 min', obtenido, ok);
        // CP-369 · A en el espacio de B
        const r = await page.goto(`${FRONT}/espacios/${orgs.B.codigo}/analisis-datos?${qs({ equipo: equipoDe.E1, gas: 'PID' })}`, { waitUntil: 'networkidle', timeout: 120_000 });
        await page.waitForTimeout(2500);
        const tB = await principal(page);
        await foto('EV-CP-369_admin_a_en_espacio_b_r2.png');
        anotar('CP-369', 'administrador de A abre el Panel del espacio de B', 'no ve datos ni avisos de B (sin acceso)',
          `HTTP ${r?.status()} · «${tB.slice(0, 160)}»`, !/Cobertura insuficiente|min medidos|· \d+ lecturas|Avisos sobre los datos/.test(tB));
        await ctx.close();
      }
    } finally {
      await browser.close();
    }
    fs.writeFileSync(path.join(OUT, 'EV-CP-360-369_textos_pantalla_r2.json'), JSON.stringify(textos, null, 2));
  } finally {
    const ids = Object.values(orgs).map((o) => o.id);
    try {
      await sql.begin(async (tx) => {
        await tx.unsafe('SET LOCAL session_replication_role = replica');
        const us = (await tx`SELECT id FROM usuarios WHERE email IN ${tx(emails.length ? emails : ['-'])}`).map((u) => u.id);
        if (us.length) {
          for (const { t, c } of await tx`
            SELECT tc.table_name t, kcu.column_name c FROM information_schema.table_constraints tc
            JOIN information_schema.key_column_usage kcu USING (constraint_name, table_schema)
            JOIN information_schema.constraint_column_usage ccu USING (constraint_name, table_schema)
            WHERE tc.constraint_type = 'FOREIGN KEY' AND ccu.table_name = 'usuarios' AND tc.table_schema = 'public' AND tc.table_name <> 'usuarios'`) {
            await tx.unsafe(`DELETE FROM "${t}" WHERE "${c}" = ANY($1::uuid[])`, [us]);
          }
          await tx`DELETE FROM usuarios WHERE id IN ${tx(us)}`;
        }
        if (ids.length) {
          for (const { t } of await tx`
            SELECT c.table_name t FROM information_schema.columns c JOIN information_schema.tables tb USING (table_name, table_schema)
            WHERE c.column_name IN ('programa_id') AND c.table_schema = 'public' AND tb.table_type = 'BASE TABLE'`) {
            await tx.unsafe(`DELETE FROM "${t}" WHERE programa_id = ANY($1::uuid[])`, [ids]);
          }
          await tx`DELETE FROM programas WHERE id IN ${tx(ids)}`;
          await tx`DELETE FROM organizaciones WHERE id IN ${tx(ids)}`;
        }
      });
      const [q] = await sql`SELECT
        (SELECT count(*)::int FROM programas WHERE codigo LIKE ${'QA-SS19-%-' + SUF}) programas,
        (SELECT count(*)::int FROM usuarios WHERE email LIKE ${'qa-ss19-%-' + SUF.toLowerCase() + '@sigma.test'}) usuarios,
        (SELECT count(*)::int FROM gas_lecturas WHERE programa_id IN ${sql(ids.length ? ids : [randomUUID()])}) lecturas`;
      console.log('Limpieza:', q);
      resultados.push({ cp: 'limpieza', que: 'no quedan datos de la corrida', esperado: '0/0/0', obtenido: JSON.stringify(q), resultado: q.programas + q.usuarios + q.lecturas === 0 ? 'Aprobado' : 'Fallido' });
    } catch (e) {
      console.error('Limpieza falló:', e.message);
      resultados.push({ cp: 'limpieza', que: 'no quedan datos de la corrida', obtenido: e.message, resultado: 'Fallido' });
    }
    await sql.end();
    const n = process.env.QA_CORRIDA ?? '1';
    fs.writeFileSync(path.join(OUT, `EV-CP-360-369_api_ui_r2_corrida${n}.json`), JSON.stringify({ sufijo: SUF, fecha: new Date().toISOString(), api: API, front: FRONT, resultados, datosApi: api }, null, 2));
  }
}
main().catch((e) => { console.error(e); process.exitCode = 1; });
