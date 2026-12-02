/* eslint-disable @typescript-eslint/no-require-imports -- Script CommonJS de Node. */
/**
 * QA · SS-253 · SS-17 (SS HU-12) · Ronda 1 · CP-345 a CP-356 por HTTP real, SQL y en pantalla (Edge).
 *
 *   QA_NODE_MODULES=<backend> node qa-ss17-ui.cjs <url-front> <url-api> <DATABASE_URL_ADMIN> <carpeta-evidencias>
 *
 * Crea dos organizaciones desechables QA-SS17-A/B-*, con el módulo analisis_datos activo:
 *   A · norma SSOst0026, CSV con huecos (cobertura < 50 %) y lecturas negativas de PID (deriva);
 *       administrador (configura) y supervisor (solo lee).
 *   B · sin norma, CSV completo; administrador. Sirve para «sin datos» y «sin fuente».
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
const CLAVE = 'QaSs17!' + randomUUID().slice(0, 8);
const SUF = randomUUID().slice(0, 6).toUpperCase();
const NORMA = 'SSOst0026 6.1.5.A';
const G = '/monitoreo/analisis-datos';
const C = '/configuracion-espacio';

const hhmm = (min) => `${String(Math.floor(min / 60)).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;
/** A: 07:00–08:19 y 11:00–11:10 (≈ 36 % del periodo); PID con lecturas negativas. */
const csvA = () => ['Time,O2 (%vol),PID (ppm)',
  ...[...Array.from({ length: 80 }, (_, i) => 420 + i), ...Array.from({ length: 11 }, (_, i) => 660 + i)]
    .map((m, i) => `24/11/2026 ${hhmm(m)}:00,${(20.8 - (i % 4) * 0.1).toFixed(1)},${i % 5 === 0 ? '-0.3' : ((i % 3) * 0.2).toFixed(1)}`)].join('\r\n');
/** B: 07:00–09:00 cada minuto, sin huecos ni negativas. */
const csvB = () => ['Time,O2 (%vol),PID (ppm)',
  ...Array.from({ length: 121 }, (_, i) => `24/11/2026 ${hhmm(420 + i)}:00,20.9,${(0.2 + (i % 3) * 0.2).toFixed(1)}`)].join('\r\n');

const resultados = [];
const textos = {};
const diagnostico = [];
function anotar(cp, que, esperado, obtenido, ok, extra) {
  resultados.push({ cp, que, esperado, obtenido, resultado: ok ? 'Aprobado' : 'Fallido', ...(extra ? { extra } : {}) });
  console.log(`${ok ? '✓' : '✕'} ${cp} · ${que} → ${obtenido}`);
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
    const cuentas = { adminA: await nuevo('admin-a', 'administrador', 'A'), supA: await nuevo('sup-a', 'supervisor', 'A'), adminB: await nuevo('admin-b', 'administrador', 'B') };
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
    const uA = await umbrales(A);
    console.log(`Norma A ${pN.status}; import A ${iA.status}; umbrales A: ${uA.map((u) => `${u.gas}=${u.fuenteNorma}`).join(', ')}`);

    // ── Pantalla ──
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
    const elegirGas = async (page, gas) => {
      const sel = page.getByRole('combobox', { name: /^Gas/ });
      await sel.waitFor({ timeout: 60_000 });
      // La opción se rotula «O₂ · 91 lecturas» / «COV (PID) · 91 lecturas»: se elige por el rótulo.
      const valor = await sel.locator('option').evaluateAll((os, g) => os.find((o) => o.value === g || o.textContent.includes(`(${g})`) || o.textContent.startsWith(g.replace('2', '₂')))?.value, gas);
      if (!valor) throw new Error(`Gas ${gas} no está en el selector`);
      const antes = page.url();
      await sel.selectOption(valor);
      await page.waitForTimeout(2500);
      let elegido = await sel.evaluate((s) => s.options[s.selectedIndex].textContent);
      if (gas === 'PID' && !diagnostico.some((d) => d.gas === 'PID')) await page.screenshot({ path: path.join(OUT, 'EV-DEF-41_selector_gas_r1.png') });
      diagnostico.push({ gas, valor, antes, despues: page.url(), elegido, via: 'selectOption' });
      const ok = (t) => t.includes(`(${gas})`) || t.startsWith(gas.replace('2', '₂'));
      if (!ok(elegido)) {
        // Segundo intento como lo haría una persona: foco y flechas.
        await sel.focus();
        await page.keyboard.press(gas === 'O2' ? 'ArrowUp' : 'ArrowDown');
        await page.waitForTimeout(3000);
        elegido = await sel.evaluate((s) => s.options[s.selectedIndex].textContent);
        diagnostico.push({ gas, despues: page.url(), elegido, via: 'teclado' });
      }
      if (!ok(elegido)) {
        // Rodeo: el equipo por defecto no se escribe en la URL; se fija explícito y se vuelve a elegir el gas.
        const eq = await page.getByRole('combobox', { name: /^Equipo/ }).first().inputValue();
        const u = new URL(page.url());
        u.searchParams.set('equipo', eq);
        u.searchParams.set('gas', valor);
        await page.goto(u.toString(), { waitUntil: 'networkidle', timeout: 120_000 });
        await page.waitForTimeout(2500);
        elegido = await page.getByRole('combobox', { name: /^Gas/ }).evaluate((s) => s.options[s.selectedIndex].textContent);
        diagnostico.push({ gas, despues: page.url(), elegido, via: 'URL con equipo explícito' });
      }
      if (!ok(elegido)) throw new Error(`Se pidió ${gas} y quedó «${elegido}»`);
      return diagnostico.filter((d) => d.gas === gas).at(-1).via;
    };
    /** Texto de cada nodo visible por separado y sin text-transform (para el inventario de siglas). */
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
    const avisos = async (page) => {
      const sec = page.getByTestId('avisos-calidad');
      if (!(await sec.count())) return null;
      const titulo = (await sec.locator('h3').first().textContent())?.trim();
      const plegable = sec.locator('button[aria-expanded]');
      // Hijos directos que son avisos a la vista (ni el título, ni la frase, ni el plegable).
      const aLaVista = await sec.evaluate((s) => [...s.children].filter((el) => !['H3', 'P'].includes(el.tagName) && !el.querySelector('button[aria-expanded]')).map((el) => el.textContent.trim()));
      return { sec, titulo, aLaVista, total: Number(titulo?.match(/\((\d+)\)/)?.[1]), plegable: (await plegable.count()) ? plegable.first() : null };
    };
    const abrirAyuda = async (page, tab) => {
      await page.getByRole('button', { name: /Ayuda y glosario/ }).click();
      const dlg = page.getByRole('dialog');
      await dlg.waitFor({ timeout: 15_000 });
      if (tab) await dlg.getByRole('tab', { name: tab }).click();
      await page.waitForTimeout(500);
      return dlg;
    };

    try {
      // CP-345 · glosario sin datos (B aún sin importar)
      {
        const { ctx, page, foto } = await entrar(cuentas.adminB);
        await irModulo(page, orgs.B.codigo);
        const dlg = await abrirAyuda(page, 'Glosario');
        const sec = dlg.getByRole('region', { name: 'Siglas y unidades' });
        const visible = await sec.isVisible().catch(() => false);
        const dts = visible ? (await sec.locator('dt').allTextContents()).map((t) => t.trim()) : [];
        const dds = visible ? (await sec.locator('dd').allTextContents()).map((t) => t.trim()) : [];
        textos.glosarioSinDatos = await nodosTexto(dlg);
        textos.tabsAyuda = await dlg.getByRole('tab').allTextContents();
        await foto('EV-CP-345_glosario_sin_datos_r1.png');
        const esperadas = ['TWA', 'STEL', 'EPP', 'LEL', 'PPM'];
        anotar('CP-345', 'Ayuda › Glosario sin lecturas: «Siglas y unidades»', '5 siglas con nombre y definición no vacía',
          `sección visible=${visible}; ${dts.join(' | ')}; definiciones vacías=${dds.filter((d) => d.length < 20).length}`,
          visible && esperadas.every((s) => dts.some((d) => d.includes(`(${s})`))) && dds.length === dts.length && dds.every((d) => d.length >= 20),
          { siglas: dts.map((t, i) => ({ sigla: t, definicion: dds[i] })) });
        // Las otras pestañas de la ayuda, para el inventario de siglas
        for (const t of textos.tabsAyuda) {
          await dlg.getByRole('tab', { name: t }).click();
          await page.waitForTimeout(400);
          // abrir todos los desplegables de preguntas
          for (const b of await dlg.locator('button[aria-expanded="false"]').all()) await b.click().catch(() => {});
          textos[`ayuda_${t}`] = await nodosTexto(dlg);
        }
        await dlg.getByRole('tab', { name: 'Preguntas frecuentes' }).click();
        await page.waitForTimeout(400);
        const faq = dlg.getByText('¿Por qué no se usan los límites que trae el equipo?');
        if (await faq.count()) {
          await faq.first().scrollIntoViewIfNeeded();
          if (!(await dlg.getByText(/Debajo de los indicadores puedes alternar/).isVisible().catch(() => false))) await faq.first().click().catch(() => {});
          await dlg.getByText(/Debajo de los indicadores puedes alternar/).scrollIntoViewIfNeeded().catch(() => {});
        }
        await page.waitForTimeout(400);
        await page.screenshot({ path: path.join(OUT, 'EV-DEF-44_faq_limites_equipo_r1.png') });
        await ctx.close();
      }

      // B importa completo y queda sin norma
      const iB = await importar(B, csvB(), 'B1');
      const uB = await umbrales(B);
      console.log(`import B ${iB.status}; umbrales B: ${uB.map((u) => `${u.gas}=${u.fuenteNorma}`).join(', ')}`);

      // CP-346 / CP-349 / CP-350 / CP-351 / CP-353 / CP-354 · configurador de A
      {
        const { ctx, page, foto } = await entrar(cuentas.adminA);
        await irModulo(page, orgs.A.codigo);
        const via = await elegirGas(page, 'PID');
        anotar('CP-356', 'cambiar de O₂ a COV (PID) en el selector «Gas» con el equipo por defecto', 'el selector, la serie y los avisos pasan a PID',
          `${diagnostico.filter((d) => d.gas === 'PID').map((d) => `${d.via}: URL ${new URL(d.despues).search} → «${d.elegido}»`).join(' ; ')}`, via === 'selectOption');
        textos.resultadosA_PID = await nodosTexto(page.locator('main'));
        const av = await avisos(page);
        await foto('EV-CP-349_avisos_pid_cerrado_r1.png');
        let visiblesAntes = 0, enPlegado = 0, expandido = null, tras = null, textosAvisos = [];
        if (av) {
          visiblesAntes = av.aLaVista.length;
          textosAvisos = await av.sec.innerText().then((t) => t.split('\n').filter(Boolean));
          if (av.plegable) {
            const tituloPleg = (await av.plegable.innerText()).trim();
            enPlegado = Number(tituloPleg.match(/^(\d+)/)?.[1]);
            // CP-351 · teclado
            await av.plegable.focus();
            await page.keyboard.press('Enter');
            await page.waitForTimeout(400);
            expandido = await av.plegable.getAttribute('aria-expanded');
            textosAvisos = await av.sec.innerText().then((t) => t.split('\n').filter(Boolean));
            await foto('EV-CP-351_avisos_desplegados_teclado_r1.png');
            await page.keyboard.press('Space');
            await page.waitForTimeout(400);
            tras = await av.plegable.getAttribute('aria-expanded');
          }
        }
        const nAvisos = av ? await av.sec.locator('[role="alert"], [role="status"], div > div').count() : 0;
        const duplicado = textosAvisos.some((t) => /Cobertura insuficiente/.test(t)) && textosAvisos.some((t) => /Faltan lecturas en parte del periodo/.test(t));
        anotar('CP-349', 'PID de A con huecos y negativas: total, visibles y plegados', 'título «Avisos sobre los datos (N)»; 2 visibles; N−2 plegados',
          `título=«${av?.titulo}»; a la vista=${visiblesAntes}; plegados=${enPlegado}; total=${av?.total}`,
          !!av && av.total >= 3 && visiblesAntes === 2 && enPlegado === av.total - 2, { avisos: textosAvisos, nodos: nAvisos });
        anotar('CP-351', 'abrir y cerrar el desplegable con teclado (Enter / Espacio)', 'aria-expanded true y luego false', `Enter→${expandido}; Espacio→${tras}`, expandido === 'true' && tras === 'false');
        anotar('CP-352', 'avisos de PID: el mismo hueco de lecturas no se avisa dos veces', 'un solo aviso de falta de lecturas',
          `«Cobertura insuficiente…» y «Faltan lecturas en parte del periodo…» a la vez = ${duplicado}`, !duplicado, { avisos: textosAvisos });
        const ordenOk = !!av && /negativas/.test(av.aLaVista[0] ?? '') && av.aLaVista.length === 2;
        anotar('CP-350', 'el aviso rojo (deriva del sensor) es el primero a la vista; los ámbar después', 'deriva primero', `a la vista: ${(av?.aLaVista ?? []).map((t) => `«${t.slice(0, 70)}…»`).join(' | ')}`, ordenOk);

        // Ayuda con datos (los términos del indicador aparecen con la selección): para el inventario de siglas
        {
          const dlg = await abrirAyuda(page, 'Glosario');
          for (const b of await dlg.locator('button[aria-expanded="false"]').all()) await b.click().catch(() => {});
          textos.glosarioConDatosA_PID = await nodosTexto(dlg);
          await foto('EV-CP-347_glosario_con_datos_r1.png');
          await page.getByRole('button', { name: 'Cerrar la ayuda' }).click();
        }

        // CP-346 · siglas en los indicadores, con foco de teclado
        await elegirGas(page, 'PID');
        const stelBtn = page.getByRole('button', { name: /Promedio de 15 minutos \(STEL\)/ }).first();
        const twaBtn = page.getByRole('button', { name: /Promedio de la jornada \(TWA\)/ }).first();
        const hayStel = await stelBtn.count(), hayTwa = await twaBtn.count();
        let defFoco = '';
        if (hayTwa) {
          // El panel se cierra con cualquier scroll: primero a la vista, luego foco de teclado.
          await twaBtn.scrollIntoViewIfNeeded();
          await page.waitForTimeout(600);
          await twaBtn.focus();
          await page.waitForTimeout(400);
          const id = await twaBtn.getAttribute('aria-controls');
          const tip = page.locator(`[id="${id}"][role="tooltip"]`);
          const conFoco = await tip.isVisible().catch(() => false);
          await page.keyboard.press('Enter');
          await page.waitForTimeout(400);
          defFoco = (await tip.textContent().catch(() => '')) ?? '';
          defFoco = `${conFoco ? '[foco abre] ' : '[foco no abre] '}${defFoco.trim()}`;
          await page.screenshot({ path: path.join(OUT, 'EV-CP-346_sigla_twa_foco_r1.png') });
          await page.keyboard.press('Escape');
        }
        anotar('CP-346', 'STEL y TWA con nombre completo; definición con foco + Enter', 'botones «Promedio de 15 minutos (STEL)» y «Promedio de la jornada (TWA)»; definición visible',
          `STEL=${hayStel}, TWA=${hayTwa}; definición=«${defFoco.slice(0, 70)}…»`, hayStel > 0 && hayTwa > 0 && /^\[foco abre\]/.test(defFoco) && /concentración media|promedio de la jornada/i.test(defFoco));

        // CP-353 · norma o fuente aplicada (O2 con norma; PID sin fuente)
        const fuentePID = await page.getByText(/Norma o fuente aplicada:|Sin fuente registrada|fuente pendiente/).first().textContent().catch(() => null);
        await elegirGas(page, 'O2');
        textos.resultadosA_O2 = await nodosTexto(page.locator('main'));
        const fuenteO2 = await page.getByText(/Norma o fuente aplicada:|Sin fuente registrada|fuente pendiente/).first().textContent().catch(() => null);
        const o2u = uA.find((u) => u.gas === 'O2');
        await foto('EV-CP-353_o2_norma_aplicada_r1.png');
        anotar('CP-353', 'A · O2 (cubierto por la norma) y PID (no cubierto)', `O2 «Norma o fuente aplicada: ${o2u?.fuenteNorma}»; PID sin fuente, sin norma atribuida`,
          `O2=«${fuenteO2?.trim()}»; PID=«${fuentePID?.trim()}»`,
          !!o2u?.fuenteNorma && fuenteO2?.includes(`Norma o fuente aplicada: ${o2u.fuenteNorma}`) && /Sin fuente registrada|fuente pendiente de registrar/.test(fuentePID ?? '') && !/O2/.test(fuentePID ?? ''));

        // CP-354 · límites del equipo: en Configuración, no en resultados
        const tabEquipoResultados = await page.getByRole('tab', { name: 'Los que trae el equipo' }).count();
        const treintaEnResultados = /\b30(,0)?\s*%/.test(textos.resultadosA_O2);
        await irModulo(page, orgs.A.codigo, '/configuracion?seccion=equipo');
        textos.configEquipo = await nodosTexto(page.locator('main'));
        await foto('EV-CP-354_configuracion_limites_equipo_r1.png');
        const enConfig = /QA equipo SS17|\b30\b/.test(textos.configEquipo);
        anotar('CP-354', 'configurador: límites del equipo (O2 = 30) en Configuración y no en resultados', 'Configuración › Límites del equipo muestra 30; resultados sin pestaña del equipo ni el 30',
          `config muestra 30/fuente=${enConfig}; resultados: pestaña equipo=${tabEquipoResultados}, valor 30=${treintaEnResultados}`,
          enConfig && tabEquipoResultados === 0 && !treintaEnResultados);
        // textos de Configuración para el inventario
        for (const s of ['norma', 'origenes', 'deriva', 'historial']) {
          await irModulo(page, orgs.A.codigo, `/configuracion?seccion=${s}`);
          textos[`config_${s}`] = await nodosTexto(page.locator('main'));
        }
        // CP-356 · cambiar de espacio por URL: A no entra a B
        const r = await page.goto(`${FRONT}/espacios/${orgs.B.codigo}/analisis-datos`, { waitUntil: 'networkidle', timeout: 120_000 });
        await page.waitForTimeout(2000);
        const cuerpo = await page.locator('body').innerText();
        await foto('EV-CP-356_admin_a_en_espacio_b_r1.png');
        anotar('CP-356', 'admin de A abre el módulo del espacio B por URL', 'sin acceso; no ve gases ni fuente de B', `HTTP ${r?.status()}; ve «Avisos sobre los datos»=${/Avisos sobre los datos/.test(cuerpo)}; ve selector de gas=${/· \d+ lecturas/.test(cuerpo)}`,
          !/Avisos sobre los datos|· \d+ lecturas/.test(cuerpo));
        await ctx.close();
      }

      // CP-351 · móvil 375 px, toque
      {
        const { ctx, page, foto } = await entrar(cuentas.adminA, { width: 375, height: 812 }, { isMobile: true, hasTouch: true });
        await irModulo(page, orgs.A.codigo);
        await elegirGas(page, 'PID');
        const av = await avisos(page);
        let e1 = null, e2 = null;
        if (av?.plegable) {
          await av.plegable.tap();
          await page.waitForTimeout(400);
          e1 = await av.plegable.getAttribute('aria-expanded');
          await foto('EV-CP-351_avisos_movil_375_r1.png');
          await av.plegable.tap();
          await page.waitForTimeout(400);
          e2 = await av.plegable.getAttribute('aria-expanded');
        }
        const desborde = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
        anotar('CP-351', 'móvil 375 px: tocar el desplegable abre y cierra', 'true → false; sin desborde horizontal', `${e1} → ${e2}; desborde=${desborde}px`, e1 === 'true' && e2 === 'false' && desborde <= 1);
        await ctx.close();
      }

      // CP-355 · lector (supervisor de A)
      {
        const { ctx, page, foto } = await entrar(cuentas.supA);
        await irModulo(page, orgs.A.codigo);
        await elegirGas(page, 'PID');
        const linkConfig = await page.getByRole('link', { name: /Configurar límites/ }).count();
        const av = await avisos(page);
        const deriva = av ? /negativas/.test(await av.sec.innerText()) : false;
        const dlg = await abrirAyuda(page, 'Glosario');
        const glosario = await dlg.getByRole('region', { name: 'Siglas y unidades' }).isVisible().catch(() => false);
        await foto('EV-CP-355_lector_resultados_glosario_r1.png');
        await page.keyboard.press('Escape');
        await irModulo(page, orgs.A.codigo, '/configuracion?seccion=equipo');
        const cfg = await page.locator('body').innerText();
        await foto('EV-CP-355_lector_configuracion_r1.png');
        const put = await llamar(S, 'PUT', `${G}/umbrales/O2`, { unidad: '%', limiteInferior: 19.5, limiteSuperior: 22, umbralCambio: 0.5 });
        const verEquipo = /QA equipo SS17/.test(cfg);
        anotar('CP-355', 'supervisor (lector): resultados y glosario sí; Configuración no', 'sin «Configurar límites», sin aviso de deriva, glosario visible, Configuración negada, PUT 403',
          `enlace config=${linkConfig}; deriva=${deriva}; glosario=${glosario}; ve límites del equipo=${verEquipo}; PUT ${put.status}`,
          linkConfig === 0 && !deriva && glosario && !verEquipo && put.status === 403, { configuracion: cfg.slice(0, 400) });
        await ctx.close();
      }

      // CP-348 / CP-353 / CP-356 · B: PID completo (0 avisos), O2 sin fuente
      {
        const { ctx, page, foto } = await entrar(cuentas.adminB);
        await irModulo(page, orgs.B.codigo);
        await elegirGas(page, 'PID');
        const av = await avisos(page);
        textos.resultadosB_PID = await nodosTexto(page.locator('main'));
        await foto('EV-CP-348_b_pid_sin_avisos_r1.png');
        anotar('CP-348', 'B · PID completo, sin huecos ni negativas', 'no se muestra el bloque de avisos', av ? `bloque «${av.titulo}»: ${(await av.sec.innerText()).replace(/\n/g, ' / ').slice(0, 240)}` : 'sin bloque', !av);
        await elegirGas(page, 'O2');
        const fuente = await page.getByText(/Norma o fuente aplicada:|Sin fuente registrada|fuente pendiente/).first().textContent().catch(() => null);
        await foto('EV-CP-353_b_o2_sin_fuente_r1.png');
        const o2A = uA.find((u) => u.gas === 'O2')?.fuenteNorma;
        anotar('CP-353', 'B · O2 sin norma en el espacio', 'indica fuente pendiente; no muestra la norma de A', `«${fuente?.trim()}»`, /Sin fuente registrada|pendiente/.test(fuente ?? '') && !(o2A && (fuente ?? '').includes(o2A)));
        anotar('CP-356', 'B ve su propia selección: la fuente y los avisos no vienen de A', 'sin la fuente de A ni el aviso de deriva de A', `fuente A en B=${!!o2A && textos.resultadosB_PID.includes(o2A)}`, !(o2A && textos.resultadosB_PID.includes(o2A)));
        await ctx.close();
      }
    } finally {
      await browser.close();
    }

    // CP-347 · inventario de siglas visibles frente a las definidas en el glosario
    const definidas = new Set((resultados.find((r) => r.cp === 'CP-345')?.extra?.siglas ?? []).map((s) => s.sigla.match(/\(([^)]+)\)/)?.[1]).filter(Boolean));
    const todo = Object.values(textos).flat().join('\n');
    const ignorar = new RegExp(`${SUF}|QA-SS17|SS17`);
    const conteo = {};
    for (const linea of todo.split('\n')) {
      if (ignorar.test(linea) || /\.xlsx|^(DATA|PROMEDIO)/.test(linea)) continue; // nombres literales de archivos de export
      for (const m of linea.matchAll(/(?<![\p{L}\d])(D\.S\.|[A-Z]{2,}[0-9]*|[A-Z][a-z]?[0-9₀-₉]+)(?![\p{L}\d])/gu)) conteo[m[1]] = (conteo[m[1]] ?? 0) + 1;
    }
    const sinDefinir = Object.keys(conteo).filter((s) => !definidas.has(s.toUpperCase())).sort();
    anotar('CP-347', 'siglas visibles en resultados, ayuda y Configuración vs. «Siglas y unidades»', 'toda sigla visible tiene definición',
      `definidas=${[...definidas].join(',')}; sin definir=${sinDefinir.map((s) => `${s}×${conteo[s]}`).join(', ')}`, sinDefinir.length === 0, { conteo, sinDefinir });
    fs.writeFileSync(path.join(OUT, 'EV-CP-347_textos_pantalla_r1.json'), JSON.stringify(textos, null, 2));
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
    fs.writeFileSync(path.join(OUT, 'EV-CP-345-356_ui_r1.json'), JSON.stringify({ sufijo: SUF, fecha: new Date().toISOString(), api: API, front: FRONT, resultados, diagnostico }, null, 2));
  }
}
main().catch((e) => { console.error(e); process.exitCode = 1; });
