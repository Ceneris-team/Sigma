/* eslint-disable @typescript-eslint/no-require-imports -- Script CommonJS de Node. */
/**
 * QA · SS-252 · SS-15 (SS HU-08) · Convierte las salidas originales (JSON de qa-ss15-*.mjs/.cjs y de la
 * suite HT-22) en páginas HTML legibles y su captura PNG para el informe. No calcula nada: solo presenta.
 *
 *   QA_NODE_MODULES=<backend> node qa-ss15-evidencias.cjs <carpeta-evidencias>
 */
const path = require('node:path');
const fs = require('node:fs');
const req = (m) => require(require.resolve(m, { paths: [process.env.QA_NODE_MODULES ?? process.cwd()] }));
const { chromium } = req('playwright');
const EV = process.argv[2];
const leer = (f) => JSON.parse(fs.readFileSync(path.join(EV, f), 'utf8'));
const esc = (s) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const css = `body{font:13px/1.45 Segoe UI,Arial,sans-serif;margin:18px;color:#1f2937;width:1180px}
h1{font-size:17px;margin:0 0 4px}h2{font-size:14px;margin:14px 0 6px}p.m{color:#6b7280;margin:0 0 12px}table{border-collapse:collapse;width:100%;margin-bottom:14px}
th,td{border:1px solid #e5e7eb;padding:5px 7px;text-align:left;vertical-align:top}th{background:#f3f4f6}
.ok{color:#15803d;font-weight:600}.ko{color:#b91c1c;font-weight:600}.am{color:#b45309;font-weight:600}code{font-size:12px}`;
const pagina = (t, sub, cuerpo) => `<!doctype html><meta charset="utf-8"><title>${esc(t)}</title><style>${css}</style><h1>${esc(t)}</h1><p class="m">${esc(sub)}</p>${cuerpo}`;
const tono = (r) => (/Aprobado|Pasa/.test(r) ? 'ok' : /Fallido|No pasa/.test(r) ? 'ko' : 'am');
const tabla = (res) => `<table><tr><th>Caso</th><th>Qué verifica</th><th>Esperado</th><th>Observado</th><th>Resultado</th></tr>${res
  .map((x) => `<tr><td><b>${esc(x.cp)}</b></td><td>${esc(x.que)}</td><td>${esc(x.esperado)}</td><td>${esc(x.observado)}</td><td class="${tono(x.resultado)}">${esc(x.resultado)}</td></tr>`).join('')}</table>`;

function migracionA() {
  const a = leer('EV-SS15-migracion_a.json').resultados;
  return pagina('SS-15 · HU-08 · comando habilitar-minsur-gases.mjs · escenario A y negativos',
    'develop d5a41f8e · PostgreSQL 18.7 temporal (cadena npm run db:migrate + db:seed:roles) · copia de CV cargada por la API real · MINSUR no existe (0130 no trasladó nada) · qa-ss15-migracion.mjs · 30/11/2026',
    tabla(a));
}

function migracionB() {
  const b = leer('EV-SS15-migracion_b.json').resultados;
  const d = leer('EV-SS15-migracion_b-down.json').resultados;
  const tz = leer('EV-CP-310_trazabilidad_B.json');
  return pagina('SS-15 · HU-08 · escenario B (MINSUR con datos propios) y reversión 0130',
    'MINSUR con datos propios, el mismo archivo común que CV (25 lecturas), su límite de H₂S 10/15 y un veto para gabinete · develop d5a41f8e · 30/11/2026',
    `${tabla(b)}
     <table><tr><th>Trazabilidad B · tabla</th><th>Acción</th><th>Filas</th></tr>${tz.map((t) => `<tr><td>${esc(t.tabla)}</td><td>${esc(t.accion)}</td><td>${t.n}</td></tr>`).join('')}</table>
     <h2>Reversión manual 0130_…down.sql sobre B</h2>${tabla(d)}`);
}

function apiUi() {
  const api = leer('EV-CP-315-316_api.json').resultados;
  const ui = leer('EV-CP-317_ui.json');
  const ori = leer('EV-CP-316_originales.json');
  return pagina('SS-15 · HU-08 · API real y pantalla en MINSUR tras el traslado',
    'develop d5a41f8e · backend Nest (sigma_app con RLS) + Next dev + Edge · qa-ss15-api.mjs y qa-ss15-ui.cjs · 30/11/2026',
    `${tabla(api)}
     <table><tr><th>Original migrado</th><th>HTTP</th><th>SHA-256 cuerpo = base</th><th>Cabecera = base</th><th>Bytes</th></tr>${ori.map((o) => `<tr><td>${esc(o.archivo)}</td><td>${o.status}</td><td class="${o.shaCuerpo === o.shaBase ? 'ok' : 'ko'}">${o.shaCuerpo === o.shaBase}</td><td class="${o.shaCabecera === o.shaBase ? 'ok' : 'ko'}">${o.shaCabecera === o.shaBase}</td><td>${o.bytes}</td></tr>`).join('')}</table>
     <h2>CP-317 · pantalla (Edge) · 3 corridas, 3/3 iguales</h2>
     <table><tr><th>Usuario</th><th>Espacio</th><th>Esperado</th><th>Enlaces al módulo en el menú</th><th>/analisis-datos</th><th>Detectores visibles</th><th>Marca demo del espacio</th><th>Etiqueta «Proyecto demo» del menú</th><th>Resultado</th></tr>${ui.map((u) => `<tr><td>${esc(u.quien)}</td><td>${esc(u.espacio)}</td><td>${esc(u.esperado)}</td><td>${u.enlacesMenu}</td><td>HTTP ${u.httpModulo}</td><td>${esc(u.detectoresVisibles.join(', ') || '—')}</td><td>${u.marcaDemo + (u.marcaDemoModulo ? 1 : 0)}</td><td class="${u.etiquetaShellProyectoDemo ? 'ko' : 'ok'}">${u.etiquetaShellProyectoDemo ? 'Sí (DEF-38)' : 'No'}</td><td class="${u.ok ? 'ok' : 'ko'}">${u.ok ? 'Aprobado' : 'Fallido'}</td></tr>`).join('')}</table>`);
}

function regresion() {
  const md = fs.readFileSync(path.join(EV, 'RG-115_aislamiento_resumen.md'), 'utf8');
  const v = (k) => (md.match(new RegExp(`\\*\\*${k}\\*\\*: (.*)`)) ?? [])[1] ?? '—';
  const insp = fs.readFileSync(path.join(EV, 'EV-CP-318_inspeccion.txt'), 'utf8');
  return pagina('SS-15 · HU-08 · RG-115 regresión de aislamiento y CP-318 inspección',
    'Flujo .github/workflows/aislamiento-tenants.yml en local (db:migrate + db:rol-app + npm run test:ht22) · base sigma_ss15_ht22_test · develop d5a41f8e · 30/11/2026',
    `<table><tr><th>Medida</th><th>Valor</th></tr>
      <tr><td>Endpoints inventariados / probados</td><td>${esc(v('endpointsInventariados'))} / ${esc(v('endpointsProbados'))}</td></tr>
      <tr><td>Intentos cruzados (lectura / escritura)</td><td>${esc(v('intentos'))} (${esc(v('intentosLectura'))} / ${esc(v('intentosEscritura'))})</td></tr>
      <tr><td>Rutas sin prueba</td><td>${esc(v('rutasSinPrueba'))}</td></tr>
      <tr><td>Estados de B</td><td><code>${esc(v('estadosConB'))}</code></td></tr>
      <tr><td><b>Fugas entre tenants</b></td><td class="${v('fugas') === '0' ? 'ok' : 'ko'}">${esc(v('fugas'))}</td></tr></table>
     <h2>CP-318 · inspección de código y documentación</h2><pre style="white-space:pre-wrap;font-size:11.5px;border:1px solid #e5e7eb;padding:8px">${esc(insp)}</pre>`);
}

function recorteDef38() {
  const img = 'EV-CP-317-admin-minsur-inicio.png';
  return `<!doctype html><meta charset="utf-8"><style>body{margin:0;font:13px Segoe UI,Arial}
   .r{width:760px;height:170px;background:url('${img}') 0 0 no-repeat;border:2px solid #b91c1c}
   p{margin:6px 4px;color:#b91c1c;font-weight:600}</style>
   <div class="r"></div><p>DEF-38 · MINSUR (administrador, Edge): el menú del espacio real muestra «Proyecto demo» (NOMBRE_PROYECTO_PUBLICO del AppShell)</p>`;
}

(async () => {
  const paginas = {
    'EV-CP-307-314_migracion_A.html': migracionA(),
    'EV-CP-309-314_migracion_B.html': migracionB(),
    'EV-CP-315-317_api_ui.html': apiUi(),
    'EV-RG-115_CP-318.html': regresion(),
    'EV-DEF-38_proyecto_demo.html': recorteDef38(),
  };
  const browser = await chromium.launch({ channel: 'msedge' });
  const page = await browser.newPage({ viewport: { width: 1220, height: 800 } });
  for (const [nombre, html] of Object.entries(paginas)) {
    const f = path.join(EV, nombre);
    fs.writeFileSync(f, html);
    await page.goto('file:///' + f.replace(/\\/g, '/'));
    await page.waitForTimeout(300);
    const opciones = nombre.startsWith('EV-DEF-38') ? { clip: { x: 0, y: 0, width: 1060, height: 210 } } : { fullPage: true };
    await page.screenshot({ path: f.replace(/\.html$/, '.png'), ...opciones });
    console.log('ok', nombre);
  }
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
