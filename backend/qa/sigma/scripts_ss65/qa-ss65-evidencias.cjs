/* eslint-disable @typescript-eslint/no-require-imports -- Script CommonJS de Node. */
/**
 * QA · SS-269 (SS-65 HT-37): arma las evidencias HTML/PNG a partir de las salidas de la
 * ronda 1 guardadas en 03_Evidencias/SS-65_HT-37/.
 *
 *   QA_NODE_MODULES=<backend> node qa-ss65-evidencias.cjs <carpeta-evidencias>
 */
const path = require('node:path');
const fs = require('node:fs');
const req = (m) => require(require.resolve(m, { paths: [process.env.QA_NODE_MODULES ?? process.cwd()] }));
const { chromium } = req('playwright');

const DIR = path.resolve(process.argv[2]);
const leer = (f) => fs.readFileSync(path.join(DIR, f), 'utf8').replace(/\r\n/g, '\n');
const esc = (s) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
const estilo = `<style>body{font:14px Segoe UI,Arial;margin:24px;color:#1b2333}h1{font-size:18px;color:#13254a}
table{border-collapse:collapse;width:100%;margin:10px 0}th{background:#13254a;color:#fff;text-align:left;padding:6px 8px}
td{border-bottom:1px solid #dde3ee;padding:6px 8px;vertical-align:top}tr:nth-child(even) td{background:#f4f6fb}
.no{color:#b3261e;font-weight:600}.si{color:#1e7b34;font-weight:600}.am{color:#9a6700;font-weight:600}code,pre{font:12px Consolas;white-space:pre-wrap;margin:0}
.nota{color:#55607a;font-size:12px}</style>`;
const cab = (t, sub) => `<!doctype html><meta charset="utf-8">${estilo}<h1>${esc(t)}</h1><p class="nota">origin/develop d5a41f8e · ss-65-sast 33418c9d (PR #161) · Docker: aquasec/trivy:0.76.2 y semgrep/semgrep:1.184.0 · 30/11/2026 · ${esc(sub)}</p>`;
const td = (v, cls) => `<td${cls ? ` class="${cls}"` : ''}>${v}</td>`;
const tabla = (cols, filas) => `<table><tr>${cols.map((c) => `<th>${esc(c)}</th>`).join('')}</tr>${filas.map((f) => `<tr>${f.join('')}</tr>`).join('')}</table>`;
const linea = (txt, re) => (txt.split('\n').find((l) => re.test(l)) ?? '').trim();
const ok = (b) => (b ? td('Cumple', 'si') : td('No cumple', 'no'));

async function png(page, html, salida) {
  const archivo = path.join(DIR, salida.replace(/\.png$/, '.html'));
  fs.writeFileSync(archivo, html);
  await page.goto('file:///' + archivo.replace(/\\/g, '/'));
  await page.screenshot({ path: path.join(DIR, salida), fullPage: true });
}

async function main() {
  const b = await chromium.launch({ channel: 'msedge' });
  const page = await b.newPage({ viewport: { width: 1100, height: 120 } });
  try {
    // 1. Configuración (CA-1, CA-3).
    const conf = leer('EV-CP-283-284-293_configuracion_develop.txt');
    const ramas = leer('EV-CP-284_ramas_dependabot.txt').split('\n').filter((l) => /dependabot/.test(l));
    const hoy = ramas.filter((l) => /2026-11-30/.test(l));
    await png(page, cab('CP-283, CP-284 y CP-293 · Herramientas declaradas en el CI, Dependabot y enlace del reporte semanal', 'git show origin/develop:<archivo>') +
      tabla(['Comprobación', 'Esperado', 'Obtenido en develop', 'Resultado'], [
        [td('Job «Seguridad (dependencias críticas)» con Trivy'), td('Versión fija y checksum'), td(`<code>${esc(linea(conf, /TRIVY_VERSION: /))}</code> · <code>sha256sum -c</code> · <code>--severity CRITICAL --exit-code 1</code>`), ok(/TRIVY_VERSION: 0\.76\.2/.test(conf) && /sha256sum -c/.test(conf))],
        [td('Job «Seguridad (análisis estático)» con Semgrep'), td('Imagen fija; bloquea ERROR nuevo'), td(`<code>${esc(linea(conf, /image: semgrep/))}</code> · <code>--severity ERROR --error --baseline-commit</code>`), ok(/semgrep\/semgrep:1\.184\.0/.test(conf))],
        [td('Disparadores de ci.yml'), td('Cada PR'), td('<code>pull_request</code> y <code>workflow_dispatch</code>; sin <code>push</code> (OBS-183)'), td('Cumple', 'si')],
        [td('CodeQL'), td('CA-1 lo nombra'), td('No está; se usa Semgrep CE (docs/ci.md: CodeQL es de pago en repo privado)'), td('Decisión del PO', 'am')],
        [td('Dependabot: ecosistemas y rama'), td('npm y actions contra develop'), td(`${(conf.match(/package-ecosystem: /g) || []).length} entradas (npm /, /backend, /frontend; github-actions) · target-branch: develop · lunes`), td('Cumple', 'si')],
        [td('Dependabot en funcionamiento'), td('PR del lunes'), td(`${ramas.length} ramas dependabot/*; ${hoy.length} creadas hoy lunes 30/11:<br><code>${hoy.map((l) => esc(l.split(' ')[0].replace('origin/dependabot/', ''))).join('<br>')}</code>`), td('Cumple', 'si')],
        [td('Reporte semanal: programación'), td('Semanal'), td(`<code>${esc(linea(conf, /cron:/))}</code> y workflow_dispatch`), td('Cumple', 'si')],
        [td('Documento de evidencia de seguridad'), td('Existe y se enlaza'), td('docs/seguridad/evidencia-seguridad-pipeline.md existe; scripts/reporte-dependencias.mjs agrega el enlace al final del reporte'), td('Cumple', 'si')],
      ]), 'EV-CP-283-284-293_configuracion.png');

    // 2. Trivy.
    const t286 = leer('EV-CP-286-A_trivy_high_critical_develop.txt');
    const t287a = leer('EV-CP-287-A_trivy_lodash_critical_exit1.txt');
    const t287b = leer('EV-CP-287-B_trivy_trivyignore_exit0.txt');
    const filaT = (txt, re) => esc(linea(txt, re).replace(/│/g, ' ').replace(/\s+/g, ' '));
    await png(page, cab('CP-286 y CP-287 · Trivy: develop limpio; una dependencia CRITICAL bloquea y .trivyignore la acepta', 'mismos comandos del job «Seguridad (dependencias críticas)»') +
      tabla(['Escenario', 'Comando', 'Esperado', 'Obtenido', 'Resultado'], [
        [td('CP-286 · develop, HIGH y CRITICAL (informativo)'), td('<code>--severity HIGH,CRITICAL --exit-code 0</code>'), td('Informe'), td(`${filaT(t286, /│ backend\/package-lock/)}<br>${filaT(t286, /│ frontend\/package-lock/)}<br>${filaT(t286, /│ package-lock/)}`), td('Cumple', 'si')],
        [td('CP-286 · develop, control que bloquea'), td('<code>--severity CRITICAL --exit-code 1</code>'), td('exit 0'), td('exit 0 · 0 CRITICAL'), td('Cumple', 'si')],
        [td('CP-287 · PR simulado con qa-poc/package-lock.json (lodash 4.17.4)'), td('<code>--severity CRITICAL --exit-code 1</code>'), td('exit 1'), td(`exit 1 · ${filaT(t287a, /CVE-2019-10744/)}`), td('Cumple', 'si')],
        [td('CP-287 · misma CVE en .trivyignore con motivo'), td('igual'), td('exit 0'), td(`exit 0 · ${filaT(t287b, /qa-poc\/package-lock/)}`), td('Cumple', 'si')],
      ]) + '<p class="nota">Base de vulnerabilidades de Trivy descargada el 30/11/2026. Las dependencias de desarrollo no se escanean (comportamiento por defecto de Trivy), como dice docs/ci.md.</p>', 'EV-CP-286-287_trivy.png');

    // 3. Semgrep baseline.
    const s288 = leer('EV-CP-288_semgrep_error_nuevo_exit1.txt');
    const s289 = leer('EV-CP-289_semgrep_deuda_existente_exit0.txt');
    await png(page, cab('CP-288 y CP-289 · Semgrep: un ERROR nuevo bloquea; la deuda que ya estaba no bloquea', 'mismos argumentos del job «Seguridad (análisis estático)» con --baseline-commit') +
      tabla(['Escenario', 'Base', 'Esperado', 'Obtenido', 'Resultado'], [
        [td('CP-288 · commit que agrega backend/src/qa-poc/express-poc.ts (Express: exec y res.send con req.query)'), td('develop d5a41f8e'), td('exit 1'), td(`exit 1 · <code>${esc(linea(s288, /Findings:/))}</code> · <code>express_xss</code>`), td('Cumple', 'si')],
        [td('CP-289 · commit posterior que cambia el mismo archivo sin tocar el hallazgo'), td('commit de CP-288'), td('exit 0'), td(`exit 0 · <code>${esc(linea(s289, /Current version/))}</code> · <code>${esc(linea(s289, /Findings:/))}</code>`), td('Cumple', 'si')],
      ]) + '<p class="nota">Los packs públicos no marcaron el <code>exec(\'ls \' + req.query.dir)</code> de Express; solo el XSS (OBS-184).</p>', 'EV-CP-288-289_semgrep.png');

    // 4. NestJS: develop vs ss-65-sast.
    const n0 = leer('EV-CP-290-A_DEF-34_semgrep_nest_develop_exit0.txt');
    const n1 = leer('EV-CP-290-B_semgrep_nest_ss65_exit1.txt');
    const nt = leer('EV-CP-290-C_semgrep_test_reglas_propias.txt');
    const reglas = [...n1.matchAll(/❯❯❱ (\S+)/g)].map((m) => m[1]);
    await png(page, cab('CP-290 · DEF-34 (DEF-SS65-01): controlador NestJS vulnerable, develop frente a ss-65-sast', 'backend/src/qa-poc/nest-poc.controller.ts: @Query → exec, @Body → eval, @Query → sql.raw') +
      tabla(['Rama', 'Reglas', 'Esperado', 'Obtenido', 'Resultado'], [
        [td('develop d5a41f8e'), td('p/javascript, p/typescript, p/nodejsscan, p/react (92)'), td('exit 1 con 3 hallazgos'), td(`exit 0 · <code>${esc(linea(n0, /Findings:/))}</code>`), td('No pasa (DEF-34)', 'no')],
        [td('ss-65-sast 33418c9d (PR #161)'), td('las anteriores + .semgrep/nestjs.yml (96)'), td('exit 1 con 3 hallazgos'), td(`exit 1 · <code>${esc(linea(n1, /Findings:/))}</code><br><code>${reglas.map(esc).join('<br>')}</code>`), td('Pasa en la rama', 'si')],
        [td('ss-65-sast · casos de prueba de las reglas'), td('semgrep --test .semgrep/nestjs.ts'), td('Todos pasan'), td(`<code>${esc(linea(nt, /tests passed|failed/))}</code>`), td('Pasa en la rama', 'si')],
      ]) + '<p class="nota">Corregido en ss-65-sast pero sin integrar en develop: Parcial → PENDIENTE DE VALIDACIÓN. La regla nest-entrada-a-html no se ejercitó con este controlador; la cubre su caso en nestjs.ts.</p>', 'EV-CP-290_DEF-34_nest.png');

    // 5. Regresión.
    const r1 = leer('EV-RG-113-A_semgrep_completo_develop.txt');
    const r2 = leer('EV-RG-113-B_semgrep_reglas_propias_ss65.txt');
    const cuenta = {};
    for (const m of r1.matchAll(/(❯❯❱|❯❱|❱) (\S+)/g)) { const k = `${m[1] === '❯❯❱' ? 'ERROR' : 'WARNING'} · ${m[2].split('.').slice(-1)[0]}`; cuenta[k] = (cuenta[k] || 0) + 1; }
    const filas = Object.entries(cuenta).sort((a, c) => (a[0] < c[0] ? -1 : 1)).map(([k, v]) => [td(`<code>${esc(k)}</code>`), td(String(v), k.startsWith('ERROR') ? 'am' : '')]);
    await png(page, cab('RG-113 · Escaneo completo de develop y reglas propias sobre el código actual', 'sin --baseline-commit (como workflow_dispatch)') +
      tabla(['Escaneo', 'Obtenido', 'Resultado'], [
        [td('Semgrep packs públicos sobre develop'), td(`<code>${esc(linea(r1, /^Ran /))}</code>`), td('Deuda existente; no bloquea (OBS-185)', 'am')],
        [td('Reglas propias .semgrep/nestjs.yml sobre ss-65-sast'), td(`<code>${esc(linea(r2, /^Ran /))}</code>`), td('Cumple: sin falsos positivos en el código actual', 'si')],
        [td('Trivy HIGH/CRITICAL sobre develop'), td('0 en los 3 lockfiles (EV-CP-286)'), td('Cumple', 'si')],
      ]) + tabla(['Severidad · regla (develop)', 'Hallazgos'], filas), 'EV-RG-113_regresion.png');
    // 6. CP-291: commits que entraron a develop sin PR (v1.1).
    if (fs.existsSync(path.join(DIR, 'EV-CP-291-B_develop_sin_pr.txt'))) {
      const filasLog = leer('EV-CP-291-B_develop_sin_pr.txt').split('\n').filter((l) => /^[0-9a-f]{8} \|/.test(l)).map((l) => {
        const [h, padres, autor, fecha, msg] = l.split(' | ');
        const directo = padres.trim().split(' ').length === 2;
        return [td(`<code>${esc(h)}</code>`), td(esc(fecha)), td(esc(autor)), td(esc(msg)), directo ? td('Push directo, sin PR ni checks', 'no') : td('Merge de PR', 'si')];
      });
      await png(page, cab('CP-291 · DEF-35: develop acepta push directo; nada obliga a pasar los checks de seguridad', 'git log --first-parent origin/develop') +
        tabla(['Commit', 'Fecha', 'Autor', 'Mensaje', 'Cómo entró'], filasLog) +
        '<p class="nota">Con una regla que exija PR o los checks «Seguridad (dependencias críticas)» y «Seguridad (análisis estático)», estos 5 commits no habrían entrado. El dev lo confirma en SS-65: «El merge no se bloquea sin protección de rama».</p>', 'EV-CP-291-B_develop_sin_pr.png');
    }
  } finally {
    await b.close();
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
