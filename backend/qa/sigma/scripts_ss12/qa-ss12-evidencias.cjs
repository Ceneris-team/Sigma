/* eslint-disable @typescript-eslint/no-require-imports -- Script CommonJS de Node. */
/**
 * QA · SS-250 · SS-12 · Convierte las salidas originales (JSON de qa-ss12-api.mjs y de Jest) en
 * páginas HTML legibles y su captura PNG para el informe. No calcula nada nuevo: solo presenta.
 *
 *   QA_NODE_MODULES=<backend> node qa-ss12-evidencias.cjs <carpeta-evidencias>
 */
const path = require('node:path');
const fs = require('node:fs');
const req = (m) => require(require.resolve(m, { paths: [process.env.QA_NODE_MODULES ?? process.cwd()] }));
const { chromium } = req('playwright');
const EV = process.argv[2];
const leer = (f) => JSON.parse(fs.readFileSync(path.join(EV, f), 'utf8'));
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const css = `body{font:13px/1.45 Segoe UI,Arial,sans-serif;margin:18px;color:#1f2937;width:1180px}
h1{font-size:17px;margin:0 0 4px}p.m{color:#6b7280;margin:0 0 12px}table{border-collapse:collapse;width:100%;margin-bottom:14px}
th,td{border:1px solid #e5e7eb;padding:5px 7px;text-align:left;vertical-align:top}th{background:#f3f4f6}
.ok{color:#15803d;font-weight:600}.ko{color:#b91c1c;font-weight:600}.am{color:#b45309;font-weight:600}code{font-size:12px}`;
const pagina = (t, sub, cuerpo) => `<!doctype html><meta charset="utf-8"><title>${esc(t)}</title><style>${css}</style><h1>${esc(t)}</h1><p class="m">${esc(sub)}</p>${cuerpo}`;
const tono = (r) => (/Aprobado|Pasa/.test(r) ? 'ok' : /Fallido|No pasa/.test(r) ? 'ko' : 'am');

function api() {
  const r = leer('resultados.json');
  const filas = r.map((x) => `<tr><td><b>${esc(x.cp)}</b></td><td>${esc(x.que)}</td><td>${esc(x.esperado)}</td><td>${esc(x.observado)}</td><td class="${tono(x.resultado)}">${esc(x.resultado)}${x.defecto ? ' · ' + esc(x.defecto) : ''}</td></tr>`).join('');
  const ui = leer('EV-CP-302_ui.json');
  const filasUi = ui.map((u) => `<tr><td>${esc(u.quien)}</td><td>${u.configurarLimites}</td><td>${u.justificarAlarmas + u.justificarHoras}</td><td>${u.avisoSinPermiso ? 'Aviso «solo para quien configura»' : ''}${u.editarLimites ? 'Editor con «Editar límites»' : ''}</td></tr>`).join('');
  return pagina('SS-12 · HU-02 · API real y pantalla', 'develop d5a41f8e · backend local + PostgreSQL 18 (instalación con npm run db:migrate y db:seed:roles) · qa-ss12-api.mjs y qa-ss12-ui.cjs · 30/11/2026',
    `<table><tr><th>Caso</th><th>Qué verifica</th><th>Esperado</th><th>Observado</th><th>Resultado</th></tr>${filas}
     <tr><td><b>CP-302</b></td><td>Pantalla: el lector no ve controles de edición</td><td>Lector sin «Configurar límites» ni «Justificar»; Configuración con aviso. Admin con ambos.</td><td>Ver tabla inferior</td><td class="ok">Aprobado</td></tr></table>
     <table><tr><th>Usuario (Edge)</th><th>«Configurar límites»</th><th>Botones «Justificar»</th><th>Configuración de gases</th></tr>${filasUi}</table>`);
}

function auditoria() {
  const a = leer('EV-CP-303_auditoria.json');
  const r304 = leer('EV-CP-304_sin_cambio_y_rollback.json');
  const r305 = leer('EV-CP-305_falsificar_autor.json');
  const hist = Array.isArray(a.historialGas.json) ? a.historialGas.json : [];
  const filas = a.auditoria.map((e, i) => `<tr><td>${i + 1}</td><td>${esc(e.usuario)}</td><td>${esc(new Date(e.fecha).toLocaleString('es-PE', { timeZone: 'America/Lima' }))}</td><td>${esc(e.twaAntes)} → ${esc(e.twaDespues)}</td><td>${esc(e.ip)}</td></tr>`).join('');
  const filasH = hist.map((h) => `<tr><td>${esc(h.usuario)}</td><td><code>${esc(String(h.usuarioId).slice(0, 8))}…</code></td><td>${esc(h.fecha)}</td><td>${esc((h.cambios ?? []).map((c) => `${c.campo}: ${c.antes} → ${c.despues}`).join('; '))}</td></tr>`).join('');
  return pagina('SS-12 · CP-303 a CP-305 · auditoría de umbrales', 'auditoria_acciones (accion gas_umbral.actualizar) del programa QA-SS12-A y GET /umbrales/SO2/historial · develop d5a41f8e',
    `<table><tr><th>#</th><th>Usuario (sesión)</th><th>Fecha (created_at, Lima)</th><th>TWA</th><th>IP</th></tr>${filas}</table>
     <table><tr><th>Historial · usuario</th><th>usuarioId</th><th>fecha</th><th>cambios</th></tr>${filasH}</table>
     <table><tr><th>CP-304</th><td>Guardar sin cambios: HTTP ${r304.sinCambio.status}, eventos ${r304.sinCambio.eventosAntes} → ${r304.sinCambio.eventosDespues}. Auditoría caída a propósito (trigger): HTTP ${r304.auditoriaCaida.status}, TWA ${r304.auditoriaCaida.twaAntes} → ${r304.auditoriaCaida.twaDespues} (revertido).</td></tr>
     <tr><th>CP-305</th><td>${r305.intentos.map((x) => `${esc(x.que)}: HTTP ${x.status} (${esc([].concat(x.mensaje).join(', ')).slice(0, 90)})`).join('<br>')}<br>Eventos ${r305.eventosAntes} → ${r305.eventosDespues}.</td></tr></table>`);
}

function regresion() {
  const resumen = (f) => { const d = leer(f); return { ok: d.numPassedTests, ko: d.numFailedTests, total: d.numTotalTests, fallidas: d.testResults.flatMap((s) => s.assertionResults.filter((x) => x.status === 'failed').map((x) => ({ suite: path.basename(s.name), titulo: x.title, ss12: /Identifica al usuario/.test(x.failureMessages.join('')) }))) }; };
  const completo = resumen('RG-114_jest.json');
  const padre = resumen('RG-114_8suites_padre.json');
  const dev = resumen('RG-114_8suites_develop.json');
  const h3 = resumen('RG-114_qa-ht03.json');
  const h3p = resumen('RG-114_qa-ht03_padre.json');
  const nuevas = dev.fallidas.filter((x) => x.ss12);
  const previas = padre.fallidas;
  return pagina('SS-12 · RG-114 · regresión de Análisis de datos', 'Suites de .github/workflows/analisis-datos.yml (+ rbac-gases-configurar, qa-gases-configurar, qa-ht92) en local con PostgreSQL 18 · develop d5a41f8e frente al padre 2fe4e99d',
    `<table><tr><th>Corrida</th><th>Commit</th><th>Aprobadas</th><th>Fallidas</th><th>Total</th></tr>
     <tr><td>Suite completa, en paralelo</td><td>d5a41f8e</td><td>${completo.ok}</td><td class="ko">${completo.ko}</td><td>${completo.total}</td></tr>
     <tr><td>8 suites con fallos, en serie</td><td>2fe4e99d (padre)</td><td>${padre.ok}</td><td class="am">${padre.ko}</td><td>${padre.total}</td></tr>
     <tr><td>8 suites con fallos, en serie</td><td>d5a41f8e (develop)</td><td>${dev.ok}</td><td class="ko">${dev.ko}</td><td>${dev.total}</td></tr>
     <tr><td>qa-ht03 (con frontend)</td><td>2fe4e99d / d5a41f8e</td><td>${h3p.ok} / ${h3.ok}</td><td class="am">${h3p.ko} / ${h3.ko}</td><td>${h3.total}</td></tr></table>
     <p><b class="ko">${nuevas.length} pruebas nuevas en rojo por SS-12</b> (UnauthorizedException «Identifica al usuario antes de modificar los umbrales»: llaman a guardarUmbral sin usuarioId) · DEF-37</p>
     <table><tr><th>Suite</th><th>Prueba</th></tr>${nuevas.map((x) => `<tr><td>${esc(x.suite)}</td><td>${esc(x.titulo)}</td></tr>`).join('')}</table>
     <p><b class="am">${previas.length} ya fallaban en el padre</b> (no son de SS-12) · los timeouts de la corrida en paralelo pasan en serie (entorno)</p>
     <table><tr><th>Suite</th><th>Prueba</th></tr>${previas.map((x) => `<tr><td>${esc(x.suite)}</td><td>${esc(x.titulo)}</td></tr>`).join('')}</table>`);
}

(async () => {
  const paginas = {
    'EV-CP-294-306_api.html': api(),
    'EV-CP-303-305_auditoria.html': auditoria(),
    'EV-RG-114_regresion.html': regresion(),
  };
  const browser = await chromium.launch({ channel: 'msedge' });
  const page = await browser.newPage({ viewport: { width: 1220, height: 800 } });
  for (const [nombre, html] of Object.entries(paginas)) {
    const f = path.join(EV, nombre);
    fs.writeFileSync(f, html);
    await page.goto('file:///' + f.replace(/\\/g, '/'));
    await page.screenshot({ path: f.replace(/\.html$/, '.png'), fullPage: true });
    console.log('ok', nombre);
  }
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
