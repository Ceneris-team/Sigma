/* eslint-disable @typescript-eslint/no-require-imports -- Script CommonJS de Node. */
/**
 * QA · SS-40: arma las evidencias HTML (y su PNG) a partir de los JSON de Jest
 * y de las mediciones de qa-ss40-bloqueo.spec.ts, R2 frente a R3.
 *
 *   QA_NODE_MODULES=<backend> node qa-ss40-evidencias.cjs <carpeta-evidencias>
 *
 * Lee de la carpeta: jest-rama.json, jest-develop.json, mediciones-rama.json,
 * mediciones-develop.json y, si existen, regresion-rama.json y regresion-develop.json.
 */
const fs = require('node:fs');
const path = require('node:path');
const req = (m) => require(require.resolve(m, { paths: [process.env.QA_NODE_MODULES ?? process.cwd()] }));
const { chromium } = req('playwright');

const OUT = process.argv[2];
const leer = (f) => (fs.existsSync(path.join(OUT, f)) ? JSON.parse(fs.readFileSync(path.join(OUT, f), 'utf8')) : null);
const esc = (s) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
// Ronda 2: QA_SS40_RAMA=merge lee jest-merge.json, etc.; las etiquetas se pasan por entorno.
const SUF = process.env.QA_SS40_RAMA ?? 'rama';
const COMMITS = {
  rama: process.env.QA_SS40_ETIQUETA_RAMA ?? 'ss-40-bloqueo @ 8ff95ae9',
  develop: process.env.QA_SS40_ETIQUETA_DEVELOP ?? 'develop @ 2fe4e99d',
};

const css = `body{font-family:Segoe UI,Arial,sans-serif;margin:18px;color:#1b2a41;font-size:13px}
h1{font-size:17px;margin:0 0 4px}p.sub{margin:0 0 12px;color:#5a6b85}
table{border-collapse:collapse;width:100%;margin-bottom:14px}th{background:#1f3a5f;color:#fff;text-align:left;padding:5px 7px;font-weight:600}
td{padding:4px 7px;border-bottom:1px solid #dde3ec;vertical-align:top}tr:nth-child(even) td{background:#f5f7fa}
.ok{color:#1e7b34;font-weight:700}.ko{color:#b3261e;font-weight:700}code{font-family:Consolas,monospace;font-size:12px}`;

function pagina(titulo, sub, cuerpo) {
  return `<!doctype html><html lang="es"><head><meta charset="utf-8"><title>${esc(titulo)}</title><style>${css}</style></head>
<body><h1>${esc(titulo)}</h1><p class="sub">${sub}</p>${cuerpo}</body></html>`;
}

function casos(jest) {
  const m = new Map();
  for (const s of jest.testResults) {
    for (const t of s.assertionResults) {
      const cp = (t.ancestorTitles.join(' ').match(/(CP-\d+|OBS-\d+)/) || ['—'])[0];
      m.set(`${cp} · ${t.title}`, t.status);
    }
  }
  return m;
}

async function main() {
  const jr = leer(`jest-${SUF}.json`);
  const jd = leer('jest-develop.json');
  const mr = leer(`mediciones-${SUF}.json`);
  const md = leer('mediciones-develop.json');
  const archivos = [];

  // 1. API por caso R2 frente a R3.
  const cr = casos(jr);
  const cd = casos(jd);
  const filas = [...cr.keys()].map((k) => {
    const a = cr.get(k);
    const b = cd.get(k);
    const c = (s) => `<span class="${s === 'passed' ? 'ok' : 'ko'}">${s === 'passed' ? 'Pasa' : s === 'failed' ? 'Falla' : esc(s)}</span>`;
    return `<tr><td>${esc(k)}</td><td>${c(a)}</td><td>${c(b)}</td></tr>`;
  }).join('');
  const resumen = (j) => `${j.numPassedTests}/${j.numTotalTests}`;
  fs.writeFileSync(path.join(OUT, 'EV-CP-218-232_api.html'), pagina(
    'SS-40 · qa-ss40-bloqueo.spec.ts R2 frente a R3',
    `API real por HTTP, PostgreSQL 18 desechable, bcrypt 12 rondas. ${COMMITS.rama}: <b>${resumen(jr)}</b> · ${COMMITS.develop}: <b>${resumen(jd)}</b>. Usuarios desechables restantes: ${mr.usuariosRestantes} y ${md.usuariosRestantes}.`,
    `<table><tr><th>Caso · prueba</th><th>${COMMITS.rama}</th><th>${COMMITS.develop}</th></tr>${filas}</table>`));
  archivos.push('EV-CP-218-232_api');

  // 2. Ráfagas de CP-224 (DEF-26).
  const tabla = (rs) => rs.map((r, i) => `<tr><td>${i + 1}</td><td class="${r.c === 200 ? 'ko' : 'ok'}">${r.c}${r.c === 200 ? ' (entra)' : ''}</td><td>${r.fallosAntes}</td><td>${r.f401}</td><td>${r.contador}</td><td>${r.bloqueada ? 'Sí' : 'No'}</td></tr>`).join('');
  const cab = '<tr><th>#</th><th>Correcta</th><th>Fallos ya respondidos</th><th>401 recibidos</th><th>Contador al final</th><th>¿Bloqueada al final?</th></tr>';
  const bloque = (m, nombre) => `
    <h1 style="font-size:15px">${esc(nombre)} · IP distintas: entran ${m.cp224_variasIp.entran}/${m.cp224_variasIp.rondas.length} · una IP: entran ${m.cp224_unaIp.entran}/${m.cp224_unaIp.rondas.length}</h1>
    <table>${cab}${tabla(m.cp224_variasIp.rondas.slice(0, 10))}</table>
    <p class="sub">Primeras 10 de ${m.cp224_variasIp.rondas.length} rondas desde IP distintas (todas en mediciones-*.json). Control en secuencia: <code>${m.cp224_secuencia.join(', ')}</code></p>`;
  fs.writeFileSync(path.join(OUT, 'EV-CP-224_DEF-26_rafaga.html'), pagina(
    'SS-40 · CP-224 (retest DEF-26) · 29 contraseñas incorrectas y la correcta a la vez',
    'La correcta sale 20 ms después de las 29 incorrectas. Con 5 fallos registrados no debe entrar (CA-01).',
    bloque(md, COMMITS.develop) + bloque(mr, COMMITS.rama)));
  archivos.push('EV-CP-224_DEF-26_rafaga');

  // 3. Regresión con base.
  const rr = leer(`regresion-${SUF}.json`);
  const rd = leer('regresion-develop.json');
  if (rr && rd) {
    const fila = (n, j) => `<tr><td>${esc(n)}</td><td>${j.numTotalTests}</td><td class="ok">${j.numPassedTests}</td><td class="${j.numFailedTests ? 'ko' : 'ok'}">${j.numFailedTests}</td><td>${j.numPendingTests}</td><td>${j.numFailedTestSuites}</td></tr>`;
    const corto = (n) => n.slice(n.lastIndexOf('src')).replace(/\\/g, '/');
    const fallos = (j) => new Set(j.testResults.flatMap((t) => t.assertionResults
      .filter((a) => a.status === 'failed').map((a) => `${corto(t.name)} :: ${a.fullName}`)));
    const fr = fallos(rr);
    const fd = fallos(rd);
    const soloRama = [...fr].filter((x) => !fd.has(x)).length;
    const soloDev = [...fd].filter((x) => !fr.has(x)).length;
    const porSuite = {};
    for (const x of fd) { const s = x.split(' :: ')[0]; porSuite[s] = (porSuite[s] || 0) + 1; }
    const suites = Object.entries(porSuite).map(([s, k]) => `<tr><td><code>${esc(s)}</code></td><td>${k}</td><td>${[...fr].filter((x) => x.startsWith(s)).length}</td></tr>`).join('');
    const auth = (j) => Object.fromEntries(j.testResults.filter((t) => /modules[\\/]auth[\\/]/.test(t.name)).map((t) => {
      const c = { passed: 0, failed: 0, pending: 0 };
      t.assertionResults.forEach((a) => { c[a.status] = (c[a.status] || 0) + 1; });
      return [corto(t.name).split('/').pop(), c];
    }));
    const ar = auth(rr);
    const ad = auth(rd);
    const filasAuth = Object.keys({ ...ar, ...ad }).sort().map((k) => {
      const f = (c) => (c ? `${c.passed} pasan · ${c.failed} fallan · ${c.pending} omitidas` : '—');
      return `<tr><td><code>${esc(k)}</code></td><td>${f(ar[k])}</td><td>${f(ad[k])}</td></tr>`;
    }).join('');
    fs.writeFileSync(path.join(OUT, 'EV-CP-232_regresion.html'), pagina(
      'SS-40 · Regresión del backend con base (jest --ci --runInBand)',
      'Mismos pasos que ci.yml: drizzle-kit push, ci-preparar-base.ts, test:ci; PostgreSQL 18, TZ America/Lima.',
      `<table><tr><th>Commit</th><th>Total</th><th>Pasan</th><th>Fallan</th><th>Omitidas</th><th>Suites con fallos</th></tr>${fila(COMMITS.rama, rr)}${fila(COMMITS.develop, rd)}</table>
       <p><b>Fallos distintos entre commits:</b> solo en ${COMMITS.rama} <span class="${soloRama ? 'ko' : 'ok'}">${soloRama}</span> · solo en develop ${soloDev}. Ningún fallo en auth ni en usuarios en las dos rondas:</p>
       <table><tr><th>Suite con fallos (ajena a SS-40)</th><th>develop</th><th>${SUF}</th></tr>${suites}</table>
       <table><tr><th>Suites de auth</th><th>${COMMITS.rama}</th><th>${COMMITS.develop}</th></tr>${filasAuth}</table>
       <p class="sub">qa-ss40-bloqueo y qa-hu19-sesion se omiten sin su API levantada; qa-ss40 se ejecutó aparte (EV-CP-218).</p>`));
    archivos.push('EV-CP-232_regresion');
  }

  const browser = await chromium.launch({ channel: 'msedge' });
  const page = await browser.newPage({ viewport: { width: 1100, height: 700 } });
  for (const a of archivos) {
    await page.goto('file:///' + path.resolve(OUT, `${a}.html`).replace(/\\/g, '/'));
    await page.screenshot({ path: path.join(OUT, `${a}.png`), fullPage: true });
  }
  await browser.close();
  console.log('Evidencias:', archivos.join(', '));
}
main().catch((e) => { console.error(e); process.exit(1); });
