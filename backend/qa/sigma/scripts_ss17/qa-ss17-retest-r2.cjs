/* eslint-disable @typescript-eslint/no-require-imports -- Script CommonJS de Node. */
/**
 * QA · SS-253 · SS-17 (SS HU-12) · Ronda 2 · retest de DEF-40 a DEF-44 (CP-352, CP-356, CP-347, CP-353, CP-354).
 *
 *   QA_NODE_MODULES=<backend> node qa-ss17-retest-r2.cjs <url-front> <url-api> <DATABASE_URL_ADMIN> <carpeta-evidencias> <migracion-0148.sql>
 *
 * Mismos datos que la ronda 1 (dos organizaciones desechables QA-SS17-A/B-*):
 *   A · norma SSOst0026, CSV con huecos (36 % de cobertura) y PID con lecturas negativas; O2 y PID empatan en 91 lecturas.
 *   B · sin norma, CSV completo.
 * Sin rodeos: la selección de gas se prueba tal como la haría una persona, sin fijar el equipo en la URL.
 * Al final borra todo y comprueba que no quede nada.
 */
const path = require('node:path');
const fs = require('node:fs');
const { randomUUID } = require('node:crypto');
const req = (m) => require(require.resolve(m, { paths: [process.env.QA_NODE_MODULES ?? process.cwd()] }));
const { chromium } = req('playwright');
const postgres = req('postgres');
const bcrypt = req('bcrypt');

const [FRONT, API, DB, OUT, MIGRACION] = process.argv.slice(2);
if (!/@(localhost|127\.0\.0\.1)[:/]/.test(DB)) throw new Error('Solo base local.');
const CLAVE = 'QaSs17!' + randomUUID().slice(0, 8);
const SUF = randomUUID().slice(0, 6).toUpperCase();
const NORMA = 'SSOst0026 6.1.5.A';
const LEGADA = 'SSOst0026 §6.1.5.A: mínimo O2; máximo O2 pendiente de fuente validada (OBS-02/CP-018)';
const G = '/monitoreo/analisis-datos';
const C = '/configuracion-espacio';

const hhmm = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
const csvA = () => ['Time,O2 (%vol),PID (ppm)',
  ...[...Array.from({ length: 80 }, (_, i) => 420 + i), ...Array.from({ length: 11 }, (_, i) => 660 + i)]
    .map((m, i) => `24/11/2026 ${hhmm(m)}:00,${(20.8 - (i % 4) * 0.1).toFixed(1)},${i % 5 === 0 ? '-0.3' : ((i % 3) * 0.2).toFixed(1)}`)].join('\r\n');
const csvB = () => ['Time,O2 (%vol),PID (ppm)',
  ...Array.from({ length: 121 }, (_, i) => `24/11/2026 ${hhmm(420 + i)}:00,20.9,${(0.2 + (i % 3) * 0.2).toFixed(1)}`)].join('\r\n');

const resultados = [];
const textos = {};
const diagnostico = [];
function anotar(cp, def, que, esperado, obtenido, ok, extra) {
  resultados.push({ cp, def, que, esperado, obtenido, resultado: ok ? 'Aprobado' : 'Fallido', ...(extra ? { extra } : {}) });
  console.log(`${ok ? '✓' : '✕'} ${cp} (${def}) · ${que} → ${obtenido}`);
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const sql = postgres(DB, { max: 2, onnotice: () => {} });
  const orgs = {};
  const emails = [];
  try {
    const roles = Object.fromEntries((await sql`SELECT id, nombre FROM roles WHERE nombre IN ('administrador','supervisor')`).map((r) => [r.nombre, r.id]));
    const h = await bcrypt.hash(CLAVE, 10);
    for (const k of ['A', 'B']) {
      const id = randomUUID();
      const codigo = `QA-SS17-${k}-${SUF}`;
      await sql`INSERT INTO organizaciones(id, nombre) VALUES (${id}, ${'QA SS17 ' + k})`;
      await sql`INSERT INTO programas(id, tenant_id, nombre, codigo, es_demo, activo) VALUES (${id}, ${id}, ${'QA SS17 ' + k}, ${codigo}, true, true)`;
      await sql`INSERT INTO programa_modulos(programa_id, modulo_clave, activo) VALUES (${id}, 'analisis_datos', true) ON CONFLICT DO NOTHING`;
      await sql`INSERT INTO programa_rol_modulos(programa_id, rol_id, modulo_clave, visible) SELECT ${id}, r.id, 'analisis_datos', true FROM roles r ON CONFLICT DO NOTHING`;
      orgs[k] = { id, codigo };
    }
    const nuevo = async (quien, rol, k) => {
      const email = `qa-ss17-${quien}-${SUF}@sigma.test`.toLowerCase();
      const [u] = await sql`INSERT INTO usuarios (rol_id, nombres, apellidos, email, password_hash, activo, programa_id)
        VALUES (${roles[rol]}, ${'QA ' + quien}, 'SS17', ${email}, ${h}, true, ${orgs[k].id}) RETURNING id`;
      await sql`INSERT INTO usuario_programa_rol (usuario_id, programa_id, rol_id, activo) VALUES (${u.id}, ${orgs[k].id}, ${roles[rol]}, true) ON CONFLICT DO NOTHING`;
      emails.push(email);
      return email;
    };
    const cuentas = { adminA: await nuevo('admin-a', 'administrador', 'A'), adminB: await nuevo('admin-b', 'administrador', 'B') };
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
    const importar = (cookie, csv, serie) => {
      const f = new FormData();
      f.append('archivo', new Blob([csv], { type: 'text/csv' }), `QA-SS17-${serie}.csv`);
      f.append('detectores', JSON.stringify([{ clave: 'archivo:0', numeroSerie: `SS17-${SUF}-${serie}`, registrar: true }]));
      return llamar(cookie, 'POST', `${G}/importar`, f);
    };
    const umbrales = async (cookie) => (await llamar(cookie, 'GET', `${G}/resumen`)).body?.umbrales ?? [];

    // ── Datos ──
    const pN = await llamar(A, 'PATCH', `${C}/${orgs.A.codigo}`, { normaGases: NORMA });
    const iA = await importar(A, csvA(), 'A1');
    await sql`UPDATE gas_umbrales SET limite_superior_equipo = 30, fuente_equipo = 'QA equipo SS17' WHERE programa_id = ${orgs.A.id} AND gas = 'O2'`;
    // Fila «heredada»: guardada antes de la corrección, con el texto viejo y un límite que no debe cambiar.
    await sql`UPDATE gas_umbrales SET fuente_norma = ${LEGADA} WHERE programa_id = ${orgs.A.id} AND gas = 'O2'`;
    const [antesMig] = await sql`SELECT fuente_norma, limite_inferior, limite_superior FROM gas_umbrales WHERE programa_id = ${orgs.A.id} AND gas = 'O2'`;
    console.log(`Norma A ${pN.status}; import A ${iA.status}; O2 heredada: ${antesMig.fuente_norma}`);

    const browser = await chromium.launch({ channel: 'msedge' });
    const entrar = async (email, viewport = { width: 1440, height: 1000 }, extra = {}) => {
      const ctx = await browser.newContext({ viewport, ...extra });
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
    const irModulo = async (page, codigo, sufijo = '') => {
      await page.goto(`${FRONT}/espacios/${codigo}/analisis-datos${sufijo}`, { waitUntil: 'networkidle', timeout: 120_000 });
      await page.waitForTimeout(2500);
    };
    const nodosTexto = (loc) => loc.evaluate((root) => {
      const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      const out = [];
      for (let n = w.nextNode(); n; n = w.nextNode()) {
        const el = n.parentElement;
        if (!el || !n.textContent.trim() || el.closest('script,style') || !el.getClientRects().length) continue;
        out.push(n.textContent.trim());
      }
      return out.join('\n');
    });
    const estadoSelector = async (page) => {
      const gas = page.getByRole('combobox', { name: /^Gas/ });
      const eq = page.getByRole('combobox', { name: /^Equipo/ }).first();
      return {
        gas: await gas.evaluate((s) => s.options[s.selectedIndex].textContent.trim()),
        equipo: (await eq.count()) ? await eq.evaluate((s) => s.options[s.selectedIndex].textContent.trim()) : null,
        url: new URL(page.url()).search,
      };
    };
    const avisos = async (page) => {
      const sec = page.getByTestId('avisos-calidad');
      if (!(await sec.count())) return null;
      const titulo = (await sec.locator('h3').first().textContent())?.trim();
      const plegable = sec.locator('button[aria-expanded]');
      const aLaVista = await sec.evaluate((s) => [...s.children].filter((el) => !['H3', 'P'].includes(el.tagName) && !el.querySelector('button[aria-expanded]')).map((el) => el.textContent.trim()));
      return { sec, titulo, aLaVista, total: Number(titulo?.match(/\((\d+)\)/)?.[1]), plegable: (await plegable.count()) ? plegable.first() : null };
    };
    const abrirAyuda = async (page, tab, teclado = false) => {
      const btn = page.getByRole('button', { name: /Ayuda y glosario/ });
      if (teclado) { await btn.focus(); await page.keyboard.press('Enter'); } else await btn.click();
      const dlg = page.getByRole('dialog');
      await dlg.waitFor({ timeout: 15_000 });
      if (tab) await dlg.getByRole('tab', { name: tab }).click();
      await page.waitForTimeout(500);
      return dlg;
    };
    const textoFuente = (page) => page.getByText(/Norma o fuente aplicada:|Sin fuente registrada|fuente pendiente/).first().textContent().then((t) => t?.trim()).catch(() => null);

    try {
      // ── CP-347 (DEF-42) · glosario sin lecturas (B aún sin importar), abierto con teclado ──
      {
        const { ctx, page, foto } = await entrar(cuentas.adminB);
        await irModulo(page, orgs.B.codigo);
        const dlg = await abrirAyuda(page, 'Glosario', true);
        const sec = dlg.getByRole('region', { name: 'Siglas y unidades' });
        const visible = await sec.isVisible().catch(() => false);
        const dts = visible ? (await sec.locator('dt').allTextContents()).map((t) => t.trim()) : [];
        const dds = visible ? (await sec.locator('dd').allTextContents()).map((t) => t.trim()) : [];
        textos.glosarioSinDatos = await nodosTexto(dlg);
        textos.tabsAyuda = await dlg.getByRole('tab').allTextContents();
        await foto('EV-CP-347_glosario_sin_datos_r2.png');
        const reportadas = ['COV', 'PID', 'IA', 'O₂', 'D.S.', 'ACGIH'];
        const siglas = dts.map((t, i) => ({ sigla: t, definicion: dds[i] }));
        const faltan = reportadas.filter((s) => !dts.some((d) => d.includes(`(${s})`) || d.includes(s)));
        const vacias = dds.filter((d) => d.length < 15).length;
        anotar('CP-347', 'DEF-42', 'Ayuda › Glosario (abierto con teclado, sin lecturas): siglas reportadas con definición',
          'COV, PID, IA, O₂, D.S. y ACGIH con nombre y definición no vacía',
          `${dts.length} siglas; faltan=${faltan.join(',') || 'ninguna'}; definiciones vacías=${vacias}`, visible && faltan.length === 0 && vacias === 0, { siglas });
        // OBS-205: STEL como límite y no como medición
        const stelTexto = textos.glosarioSinDatos.includes('STEL') ? textos.glosarioSinDatos : '';
        for (const t of textos.tabsAyuda) {
          await dlg.getByRole('tab', { name: t }).click();
          await page.waitForTimeout(400);
          for (const b of await dlg.locator('button[aria-expanded="false"]').all()) await b.click().catch(() => {});
          textos[`ayuda_${t}`] = await nodosTexto(dlg);
        }
        // CP-354 (DEF-44) · la FAQ sobre los límites del equipo
        await dlg.getByRole('tab', { name: 'Preguntas frecuentes' }).click();
        await page.waitForTimeout(400);
        const faq = dlg.getByText('¿Por qué no se usan los límites que trae el equipo?');
        let respuesta = '';
        if (await faq.count()) {
          await faq.first().scrollIntoViewIfNeeded();
          const cont = faq.first().locator('xpath=ancestor::*[self::li or self::div][1]');
          if (!/Configuración/.test(await cont.innerText().catch(() => ''))) await faq.first().click().catch(() => {});
          await page.waitForTimeout(400);
          respuesta = await dlg.innerText();
        }
        await page.screenshot({ path: path.join(OUT, 'EV-CP-354_faq_limites_equipo_r2.png') });
        textos.faqLimites = respuesta;
        const ayudaOk = /Configuración/.test(respuesta) && /Límites del equipo/.test(respuesta) && !/alternar/i.test(respuesta) && !/Debajo de los indicadores/.test(respuesta);
        textos.stel = { tieneAclaracion: /se compara con el límite STEL/.test(Object.values(textos).flat().join('\n')) };
        resultados.push({ cp: 'CP-354-ayuda', def: 'DEF-44', que: 'FAQ «límites del equipo»', obtenido: ayudaOk ? 'remite a Configuración › Límites del equipo; sin «alternar»' : respuesta.slice(0, 300), resultado: ayudaOk ? 'Aprobado' : 'Fallido' });
        console.log(`${ayudaOk ? '✓' : '✕'} CP-354 FAQ · ayuda de límites del equipo`);
        await ctx.close();
      }

      // B importa completo y queda sin norma
      await importar(B, csvB(), 'B1');

      // ── Espacio A ──
      {
        const { ctx, page, foto } = await entrar(cuentas.adminA);

        // CP-356 (DEF-41) · URL solo con gas; el equipo por defecto no se fija
        await irModulo(page, orgs.A.codigo);
        const inicial = await estadoSelector(page);
        const valores = await page.getByRole('combobox', { name: /^Gas/ }).locator('option').evaluateAll((os) => os.map((o) => ({ v: o.value, t: o.textContent.trim() })));
        const vPID = valores.find((o) => /PID|COV/.test(o.t))?.v;
        const vO2 = valores.find((o) => /O₂|O2/.test(o.t))?.v;
        diagnostico.push({ paso: 'inicial', ...inicial, opciones: valores });
        await irModulo(page, orgs.A.codigo, `?gas=${encodeURIComponent(vPID)}`);
        const porUrl = await estadoSelector(page);
        const avUrl = await avisos(page);
        const deriva = avUrl ? /negativas/.test(await avUrl.sec.innerText()) : false;
        textos.resultadosA_PID = await nodosTexto(page.locator('main'));
        await foto('EV-DEF-41_gas_por_url_pid_r2.png');
        diagnostico.push({ paso: 'url ?gas=PID', ...porUrl, deriva });
        const urlOk = /PID|COV/.test(porUrl.gas) && porUrl.equipo === inicial.equipo && deriva;

        // Cambio con ratón y con teclado, sin rodeos, y cambio rápido
        const sel = page.getByRole('combobox', { name: /^Gas/ });
        await sel.selectOption(vO2); await page.waitForTimeout(2500);
        const aO2 = await estadoSelector(page);
        const avO2 = await avisos(page);
        const derivaEnO2 = avO2 ? /negativas/.test(await avO2.sec.innerText()) : false;
        textos.previo_migracion_resultadosA_O2 = await nodosTexto(page.locator('main'));
        await foto('EV-DEF-41_cambio_a_o2_mouse_r2.png');
        await sel.selectOption(vPID); await page.waitForTimeout(2500);
        const aPID = await estadoSelector(page);
        await sel.focus(); await page.keyboard.press('ArrowUp'); await page.waitForTimeout(3000);
        const tecl = await estadoSelector(page);
        await sel.selectOption(vPID); await page.waitForTimeout(300);
        await sel.selectOption(vO2); await page.waitForTimeout(300);
        await sel.selectOption(vPID); await page.waitForTimeout(3500);
        const rapido = await estadoSelector(page);
        const avRap = await avisos(page);
        const derivaRap = avRap ? /negativas/.test(await avRap.sec.innerText()) : false;
        await foto('EV-DEF-41_cambio_rapido_pid_r2.png');
        diagnostico.push({ paso: 'a O2 (ratón)', ...aO2, derivaEnO2 }, { paso: 'a PID (ratón)', ...aPID }, { paso: 'ArrowUp', ...tecl }, { paso: 'rápido PID→O2→PID', ...rapido, derivaRap });
        const esO2 = (e) => /O₂|O2/.test(e.gas);
        const esPID = (e) => /PID|COV/.test(e.gas);
        const mismoEquipo = [aO2, aPID, tecl, rapido].every((e) => e.equipo === inicial.equipo);
        anotar('CP-356', 'DEF-41', 'URL con solo ?gas=PID; cambiar de gas con ratón, teclado y cambio rápido, con el equipo por defecto',
          'el selector, la serie y los avisos siguen a COV (PID); el equipo por defecto no cambia',
          `URL ${porUrl.search ?? porUrl.url}→«${porUrl.gas}» (deriva=${deriva}); ratón O₂→«${aO2.gas}» (deriva en O₂=${derivaEnO2}); ratón PID→«${aPID.gas}»; ArrowUp→«${tecl.gas}»; rápido→«${rapido.gas}» (deriva=${derivaRap}); equipo estable=${mismoEquipo}`,
          urlOk && esO2(aO2) && !derivaEnO2 && esPID(aPID) && esO2(tecl) && esPID(rapido) && derivaRap && mismoEquipo, { diagnostico });

        // CP-352 (DEF-40) · un solo aviso de cobertura
        await sel.selectOption(vPID); await page.waitForTimeout(2500);
        const av = await avisos(page);
        let textosAvisos = av ? await av.sec.innerText().then((t) => t.split('\n').filter(Boolean)) : [];
        if (av?.plegable) { await av.plegable.focus(); await page.keyboard.press('Enter'); await page.waitForTimeout(400); textosAvisos = await av.sec.innerText().then((t) => t.split('\n').filter(Boolean)); }
        await foto('EV-DEF-40_avisos_desplegados_r2.png');
        const cob = textosAvisos.filter((t) => /Cobertura insuficiente|Faltan lecturas|medieron|intervalos/i.test(t));
        const duplicado = textosAvisos.some((t) => /Cobertura insuficiente/.test(t)) && textosAvisos.some((t) => /Faltan lecturas en parte del periodo/.test(t));
        const nDistintos = (await av.sec.evaluate((s) => [...s.querySelectorAll('li, [role="alert"], [role="status"]')].length)) || null;
        anotar('CP-352', 'DEF-40', 'PID de A (94/250 min ≈ 36 %): la falta de lecturas se avisa una sola vez y el total cuadra',
          'un solo aviso de cobertura; el contador no incluye un duplicado',
          `título=«${av?.titulo}»; total=${av?.total}; avisos de cobertura=${cob.length}; duplicado=${duplicado}`, !duplicado && cob.length >= 1,
          { avisos: textosAvisos, elementos: nDistintos });

        // CP-353 (DEF-43) · norma de O2: heredada → migrada
        const [ya] = await sql`SELECT fuente_norma FROM gas_umbrales WHERE programa_id = ${orgs.A.id} AND gas = 'O2'`;
        await sql.begin(async (tx) => { await tx.unsafe(fs.readFileSync(MIGRACION, 'utf8')); });
        const [mig1] = await sql`SELECT fuente_norma, limite_inferior, limite_superior FROM gas_umbrales WHERE programa_id = ${orgs.A.id} AND gas = 'O2'`;
        const [{ n: aud1 }] = await sql`SELECT count(*)::int n FROM auditoria_acciones WHERE accion = 'gas_umbral.aclarar_fuente_ss17' AND registro_id IN (SELECT id FROM gas_umbrales WHERE programa_id = ${orgs.A.id})`;
        await sql.begin(async (tx) => { await tx.unsafe(fs.readFileSync(MIGRACION, 'utf8')); });
        const [{ n: aud2 }] = await sql`SELECT count(*)::int n FROM auditoria_acciones WHERE accion = 'gas_umbral.aclarar_fuente_ss17' AND registro_id IN (SELECT id FROM gas_umbrales WHERE programa_id = ${orgs.A.id})`;
        await sel.selectOption(vO2); await page.waitForTimeout(500);
        await irModulo(page, orgs.A.codigo, `?gas=${encodeURIComponent(vO2)}`);
        const fuenteO2 = await textoFuente(page);
        const paginaO2 = await nodosTexto(page.locator('main'));
        textos.resultadosA_O2 = paginaO2;
        await foto('EV-CP-353_o2_norma_aplicada_r2.png');
        const sinCodigos = !/OBS-\d|CP-\d|DEF-\d/.test(`${fuenteO2}\n${paginaO2}`);
        const limitesIguales = Number(mig1.limite_inferior) === Number(antesMig.limite_inferior) && Number(mig1.limite_superior) === Number(antesMig.limite_superior);
        anotar('CP-353', 'DEF-43', 'O2 con norma heredada: migración 0148 (dos veces), texto visible y límites intactos',
          'la norma de O₂ no muestra códigos internos, conserva «pendiente de validación», límites sin cambios y una sola auditoría',
          `antes en BD: «${ya.fuente_norma}»; después: «${mig1.fuente_norma}»; pantalla: «${fuenteO2}»; límites iguales=${limitesIguales}; auditoría tras 1.ª/2.ª ejecución=${aud1}/${aud2}`,
          !/OBS-\d|CP-\d/.test(mig1.fuente_norma) && /pendiente de validación/.test(mig1.fuente_norma) && sinCodigos && /pendiente de validación/.test(fuenteO2 ?? '') && limitesIguales && aud1 === 1 && aud2 === 1);

        // CP-354 (DEF-44) · límites del equipo: en Configuración, no en resultados
        const tabEquipoResultados = await page.getByRole('tab', { name: 'Los que trae el equipo' }).count();
        await irModulo(page, orgs.A.codigo, '/configuracion?seccion=equipo');
        textos.configEquipo = await nodosTexto(page.locator('main'));
        await foto('EV-CP-354_configuracion_limites_equipo_r2.png');
        const enConfig = /QA equipo SS17|\b30\b/.test(textos.configEquipo);
        anotar('CP-354', 'DEF-44', 'ayuda y ubicación real de los límites del equipo',
          'la ayuda dice «Configuración › Límites del equipo»; Configuración los muestra; los resultados no los alternan',
          `FAQ coherente=${resultados.find((r) => r.cp === 'CP-354-ayuda')?.resultado}; Configuración muestra 30/fuente=${enConfig}; pestaña «Los que trae el equipo» en resultados=${tabEquipoResultados}`,
          resultados.find((r) => r.cp === 'CP-354-ayuda')?.resultado === 'Aprobado' && enConfig && tabEquipoResultados === 0);
        await ctx.close();
      }

      // ── Inventario de siglas sobre pantallas (CP-347), con datos de A en PID y O2 ──
      {
        const { ctx, page } = await entrar(cuentas.adminA);
        await irModulo(page, orgs.A.codigo, `?gas=PID`);
        const dlg = await abrirAyuda(page, 'Glosario');
        for (const b of await dlg.locator('button[aria-expanded="false"]').all()) await b.click().catch(() => {});
        textos.glosarioConDatosA = await nodosTexto(dlg);
        await page.getByRole('button', { name: 'Cerrar la ayuda' }).click();
        for (const s of ['norma', 'origenes', 'deriva', 'historial']) {
          await irModulo(page, orgs.A.codigo, `/configuracion?seccion=${s}`);
          textos[`config_${s}`] = await nodosTexto(page.locator('main'));
        }
        await ctx.close();
      }
      // 375 px, toque: la selección sigue funcionando sin rodeo
      {
        const { ctx, page, foto } = await entrar(cuentas.adminA, { width: 375, height: 812 }, { isMobile: true, hasTouch: true });
        await irModulo(page, orgs.A.codigo, `?gas=PID`);
        const e = await estadoSelector(page);
        const av = await avisos(page);
        const desborde = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        await foto('EV-DEF-41_gas_por_url_movil_375_r2.png');
        anotar('CP-356-m', 'DEF-41', 'móvil 375 px: ?gas=PID mantiene PID y los avisos, sin desborde', 'PID seleccionado; avisos de PID; sin desborde horizontal',
          `«${e.gas}»; deriva=${av ? /negativas/.test(await av.sec.innerText()) : false}; desborde=${desborde}px`, /PID|COV/.test(e.gas) && !!av && desborde <= 1);
        await ctx.close();
      }
    } finally {
      await browser.close();
    }

    // CP-347 · inventario de siglas visibles frente a las definidas
    const definidas = new Set((resultados.find((r) => r.cp === 'CP-347')?.extra?.siglas ?? []).flatMap((s) => [...s.sigla.matchAll(/\(([^)]+)\)/g)].map((m) => m[1].toUpperCase().replace(/[₀-₉]/g, (c) => String(c.charCodeAt(0) - 0x2080)))));
    for (const alias of ['O2', 'H2S', 'SO2', 'CO2', 'NO2']) if (textos.glosarioSinDatos?.includes(alias) || textos.glosarioConDatosA?.includes(alias)) definidas.add(alias);
    const sub = (t) => t.replace(/[₀-₉]/g, (c) => String(c.charCodeAt(0) - 0x2080));
    const todo = Object.entries(textos).filter(([k]) => k !== 'stel' && !k.startsWith('previo_')).map(([, v]) => v).flat().filter((v) => typeof v === 'string').join('\n');
    const ignorar = new RegExp(`${SUF}|QA-SS17|SS17`);
    const conteo = {};
    for (const linea of sub(todo).split('\n')) {
      if (ignorar.test(linea) || /\.xlsx|^(DATA|PROMEDIO)/.test(linea)) continue;
      for (const m of linea.matchAll(/(?<![\p{L}\d])(D\.S\.|[A-Z]{2,}[0-9]*|[A-Z][a-z]?[0-9]+)(?![\p{L}\d])/gu)) conteo[m[1]] = (conteo[m[1]] ?? 0) + 1;
    }
    delete conteo.OK; delete conteo.SA; // «OK» es el estado de la jornada; «SA» forma parte de la cita «D.S. 015-2005-SA»
    const sinDefinir = Object.keys(conteo).filter((s) => !definidas.has(s.toUpperCase())).sort();
    const r347 = resultados.find((r) => r.cp === 'CP-347');
    const okInv = sinDefinir.length === 0;
    if (r347) {
      r347.obtenido += `; inventario en pantallas: sin definir=${sinDefinir.map((s) => `${s}×${conteo[s]}`).join(', ') || 'ninguna'}`;
      r347.extra = { ...r347.extra, conteo, sinDefinir };
      if (!okInv) r347.resultado = 'Fallido';
      console.log(`${r347.resultado === 'Aprobado' ? '✓' : '✕'} CP-347 · inventario ${okInv ? 'sin siglas sin definir' : 'sin definir: ' + sinDefinir.join(',')}`);
    }
    fs.writeFileSync(path.join(OUT, 'EV-CP-347_textos_pantalla_r2.json'), JSON.stringify(textos, null, 2));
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
        (SELECT count(*)::int FROM programas WHERE codigo LIKE ${'QA-SS17-%-' + SUF}) programas,
        (SELECT count(*)::int FROM usuarios WHERE email LIKE ${'qa-ss17-%-' + SUF.toLowerCase() + '@sigma.test'}) usuarios,
        (SELECT count(*)::int FROM gas_umbrales WHERE programa_id IN ${sql(ids.length ? ids : [randomUUID()])}) umbrales`;
      console.log('Limpieza:', q);
      resultados.push({ cp: 'limpieza', que: 'no quedan datos de la corrida', esperado: '0/0/0', obtenido: JSON.stringify(q), resultado: q.programas + q.usuarios + q.umbrales === 0 ? 'Aprobado' : 'Fallido' });
    } catch (e) {
      console.error('Limpieza falló:', e.message);
      resultados.push({ cp: 'limpieza', que: 'no quedan datos de la corrida', obtenido: e.message, resultado: 'Fallido' });
    }
    await sql.end();
    fs.writeFileSync(path.join(OUT, 'EV-CP-retest-r2_ui.json'), JSON.stringify({ sufijo: SUF, fecha: new Date().toISOString(), api: API, front: FRONT, resultados, diagnostico }, null, 2));
  }
}
main().catch((e) => { console.error(e); process.exitCode = 1; });
