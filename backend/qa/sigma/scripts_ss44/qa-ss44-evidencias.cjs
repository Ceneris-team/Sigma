/* eslint-disable @typescript-eslint/no-require-imports -- Script CommonJS de Node. */
/**
 * QA · SS-44 (HU-30 SS): arma las evidencias HTML/PNG de API a partir de lo
 * que dejó la ronda en 03_Evidencias/SS-44_HU-30/:
 *   EV-CP-240_DEF-27_invitacion.html/.png  aceptar una invitación con B suspendida
 *   EV-CP-233-247_api.png                  captura del reporte de Jest (reporte-qa.html)
 *   EV-RG-106_regresion.html/.png          regresión con los pasos de ci.yml (si existe regresion-con-bd.json)
 *
 *   QA_NODE_MODULES=<backend> node qa-ss44-evidencias.cjs <carpeta-evidencias> [commit]
 */
const path = require('node:path');
const fs = require('node:fs');
const req = (m) => require(require.resolve(m, { paths: [process.env.QA_NODE_MODULES ?? process.cwd()] }));
const { chromium } = req('playwright');

const [DIR, COMMIT = '2fe4e99d'] = process.argv.slice(2);
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
const estilo = `<style>body{font:14px Segoe UI,Arial;margin:24px;color:#1b2333}h1{font-size:18px;color:#13254a}
table{border-collapse:collapse;width:100%;margin:10px 0}th{background:#13254a;color:#fff;text-align:left;padding:6px 8px}
td{border-bottom:1px solid #dde3ee;padding:6px 8px;vertical-align:top}tr:nth-child(even) td{background:#f4f6fb}
.no{color:#b3261e;font-weight:600}.si{color:#1e7b34;font-weight:600}code{font:12px Consolas;white-space:pre-wrap}
.nota{color:#55607a;font-size:12px}</style>`;

async function png(page, html, salida) {
  const archivo = path.join(DIR, salida.replace(/\.png$/, '.html'));
  fs.writeFileSync(archivo, html);
  await page.goto('file:///' + archivo.replace(/\\/g, '/'));
  await page.screenshot({ path: path.join(DIR, salida), fullPage: true });
}

async function main() {
  const m = JSON.parse(fs.readFileSync(path.join(DIR, 'mediciones-api.json'), 'utf8'));
  const b = await chromium.launch({ channel: 'msedge' });
  const page = await b.newPage({ viewport: { width: 1100, height: 120 } });
  try {
    const c = m['CP-240'];
    const s = m['CP-239'];
    await png(page, `<!doctype html><meta charset="utf-8">${estilo}
<h1>CP-240 · DEF-27 · Una invitación se acepta con la organización suspendida</h1>
<p class="nota">develop ${COMMIT} · API compilada conectada como sigma_app (RLS) · base desechable · organización «QA SS44 Beta» suspendida por el owner.</p>
<table><tr><th>Paso</th><th>Esperado</th><th>Obtenido</th></tr>
<tr><td>Sesión abierta del administrador de B</td><td>401</td><td class="si">${s.despues.adminB} · ${esc(s.mensaje)}</td></tr>
<tr><td>Login del administrador de B</td><td>403</td><td class="si">${s.login.ok}</td></tr>
<tr><td>POST /auth/invitaciones/consultar (token vigente de B)</td><td>4xx</td><td>${c.consultar.status} · ${esc(c.consultar.body.message)}</td></tr>
<tr><td>POST /auth/invitaciones/aceptar (mismo token)</td><td>4xx: la organización está suspendida</td><td class="no">${c.aceptar.status} No Content</td></tr>
<tr><td>Usuarios creados en B</td><td>0</td><td class="no">${c.usuarioCreado}</td></tr>
<tr><td>Login de la cuenta recién creada</td><td>—</td><td>${c.loginInvitada ? c.loginInvitada.status + ' · ' + esc(c.loginInvitada.body.message) : '—'}</td></tr>
</table>
<p class="nota">Frecuencia 2/2 (dos corridas completas de qa-ss44-organizaciones.spec.ts). «consultar» responde 400 también con una organización activa (DEF-29, de HT-21, ajeno a HU-30).</p>`, 'EV-CP-240_DEF-27_invitacion.png');

    // Resumen por caso del reporte de Jest (el HTML completo queda en EV-CP-233-247_api.html).
    const j = JSON.parse(fs.readFileSync(path.join(DIR, 'jest-ss44.json'), 'utf8'));
    const porCp = new Map();
    for (const a of j.testResults[0].assertionResults) {
      const cp = (a.ancestorTitles.find((t) => /^CP-\d+/.test(t)) ?? '—').replace(/^(CP-\d+) (.*)$/, '$1 · $2');
      const fila = porCp.get(cp) ?? { ok: 0, ko: 0, fallos: [] };
      if (a.status === 'passed') fila.ok++;
      else if (a.status === 'failed') { fila.ko++; fila.fallos.push(a.title); }
      porCp.set(cp, fila);
    }
    await png(page, `<!doctype html><meta charset="utf-8">${estilo}
<h1>CP-233 a CP-247 · qa-ss44-organizaciones.spec.ts · develop ${COMMIT}</h1>
<p><b>${j.numPassedTests} aprobadas · <span class="${j.numFailedTests ? 'no' : 'si'}">${j.numFailedTests} fallida</span> · ${j.numPendingTests} omitidas</b> (ninguna con it.failing). API compilada como sigma_app en tres instancias: con precios, sin precios y con precios inválidos.</p>
<table><tr><th>Caso</th><th>Aprobadas</th><th>Fallidas</th><th>Detalle</th></tr>
${[...porCp].map(([cp, f]) => `<tr><td>${esc(cp)}</td><td class="si">${f.ok}</td><td class="${f.ko ? 'no' : ''}">${f.ko}</td><td>${esc(f.fallos.join('; ') || 'Todas aprobadas')}</td></tr>`).join('')}</table>`, 'EV-CP-233-247_resumen.png');

    const reg = path.join(DIR, 'regresion-con-bd.json');
    if (fs.existsSync(reg)) {
      const r = JSON.parse(fs.readFileSync(reg, 'utf8'));
      const suites = r.testResults
        .map((t) => ({
          f: path.basename(t.name),
          ok: t.assertionResults.filter((a) => a.status === 'passed').length,
          ko: t.assertionResults.filter((a) => a.status === 'failed').length,
          error: t.status === 'failed' && !t.assertionResults.length ? (t.message || '').split('\n')[0].slice(0, 140) : '',
        }))
        .filter((t) => t.ko || t.error);
      const pasos = fs.existsSync(path.join(DIR, 'regresion-pasos.json'))
        ? JSON.parse(fs.readFileSync(path.join(DIR, 'regresion-pasos.json'), 'utf8'))
        : [];
      await png(page, `<!doctype html><meta charset="utf-8">${estilo}
<h1>RG-106 · Regresión del backend con los pasos de ci.yml · develop ${COMMIT}</h1>
<table><tr><th>Paso de ci.yml</th><th>Resultado</th></tr>${pasos.map((p) => `<tr><td>${esc(p.paso)}</td><td class="${p.ok ? 'si' : 'no'}">${esc(p.resultado)}</td></tr>`).join('')}</table>
<p><b>Jest --ci --runInBand con base:</b> ${r.numPassedTests} aprobadas · <span class="${r.numFailedTests ? 'no' : 'si'}">${r.numFailedTests} fallidas</span> · ${r.numPendingTests} omitidas · ${r.numTotalTestSuites} suites (${r.numFailedTestSuites} con fallos).</p>
<table><tr><th>Suite con fallos</th><th>Aprobadas</th><th>Fallidas</th><th>Error de carga</th></tr>
${suites.map((t) => `<tr><td>${esc(t.f)}</td><td>${t.ok}</td><td class="no">${t.ko}</td><td><code>${esc(t.error)}</code></td></tr>`).join('') || '<tr><td colspan=4>Ninguna</td></tr>'}</table>
<p class="nota">Suites del módulo de organizaciones: ${r.testResults.filter((t) => /organizaciones/.test(t.name)).map((t) => `${path.basename(t.name)} ${t.assertionResults.filter((a) => a.status === 'passed').length}/${t.assertionResults.length}`).join(' · ')}</p>`, 'EV-RG-106_regresion.png');
    }
  } finally {
    await b.close();
  }
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
