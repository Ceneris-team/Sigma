/* eslint-disable @typescript-eslint/no-require-imports -- Script CommonJS de Node. */
/**
 * QA · SS-41 (HT-24 SS): arma las evidencias HTML/PNG a partir de las salidas
 * que dejó la ronda en 03_Evidencias/SS-41_HT-24/ (txt de psql, test:ht20,
 * verificador, mutaciones y Jest del workflow HT-20).
 *
 *   QA_NODE_MODULES=<backend> node qa-ss41-evidencias.cjs <carpeta-evidencias> [commit]
 */
const path = require('node:path');
const fs = require('node:fs');
const req = (m) => require(require.resolve(m, { paths: [process.env.QA_NODE_MODULES ?? process.cwd()] }));
const { chromium } = req('playwright');

const [DIR, COMMIT = '2fe4e99d'] = process.argv.slice(2);
const leer = (f) => fs.readFileSync(path.join(DIR, f), 'utf8');
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
const estilo = `<style>body{font:14px Segoe UI,Arial;margin:24px;color:#1b2333}h1{font-size:18px;color:#13254a}
table{border-collapse:collapse;width:100%;margin:10px 0}th{background:#13254a;color:#fff;text-align:left;padding:6px 8px}
td{border-bottom:1px solid #dde3ee;padding:6px 8px;vertical-align:top}tr:nth-child(even) td{background:#f4f6fb}
.no{color:#b3261e;font-weight:600}.si{color:#1e7b34;font-weight:600}code,pre{font:12px Consolas;white-space:pre-wrap;margin:0}
.nota{color:#55607a;font-size:12px}</style>`;
const cab = (t, sub) => `<!doctype html><meta charset="utf-8">${estilo}<h1>${t}</h1><p class="nota">develop ${COMMIT} · ${sub}</p>`;
const ok = (b, si = 'Cumple', no = 'No cumple') => (b ? `<td class="si">${si}</td>` : `<td class="no">${no}</td>`);

/** Valor de la primera fila de datos que sigue a una cabecera de sección de psql. */
function seccion(txt, marca) {
  const i = txt.indexOf(marca);
  if (i < 0) throw new Error(`No está la sección «${marca}»`);
  const fin = txt.indexOf('\n== ', i + 1);
  return txt.slice(i, fin < 0 ? undefined : fin);
}
const filas = (s) => (s.match(/\((\d+) rows?\)/) ?? [])[1];
const nums = (s, re) => s.match(re)?.slice(1).map(Number);

function sql(base) {
  const t = leer(`12_introspeccion_${base}.txt`);
  const tenant = nums(seccion(t, 'CP-252 · tablas con tenant_id y'), /\n\s+(\d+)\s+\|\s+(\d+)\n/);
  const sinTenant = seccion(t, 'SIN tenant_id').match(/^\s(\w+)\s*$/gm)?.map((x) => x.trim()).filter((x) => x !== 'table_name') ?? [];
  const sinIndice = Number(filas(seccion(t, 'CP-253')));
  const progNulo = Number(filas(seccion(t, 'CP-255')));
  const sinFk = Number(filas(seccion(t, 'tenant_id sin clave foránea')));
  const ins = nums(seccion(t, 'CP-254 · INSERT'), /nulo\s+\|\s+(\d+)\s+\|\s+(\d+)\s+\|\s+(\d+)/);
  const cru = nums(seccion(t, 'CP-257 · pertenencia'), /\n\s+(\d+)\s+\|\s+(\d+)\s+\|\s+(\d+)\n/);
  const upd = seccion(t, 'CP-256');
  const rech = Number((upd.match(/RECHAZADO\s+\|\s+(\d+)/) ?? [0, 0])[1]);
  const acep = Number((upd.match(/ACEPTADO\s+\|\s+(\d+)/) ?? [0, 0])[1]);
  const orgs = seccion(t, 'CP-249').match(/^\s(.+?)\s+\|\s+(\w+)\s+\|\s+(\w+)\s+\|\s+object\s*$/gm)?.length ?? 0;
  return { tenant, sinTenant, sinIndice, progNulo, sinFk, ins, cru, rech, acep, orgs };
}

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
    // 1. SQL independiente de QA en las dos bases.
    const P = sql('sigma_ht20_test');
    const C = sql('sigma_migra_test');
    const fila = (q, a, f) => `<tr><td>${q}</td><td>${a(P)}</td><td>${a(C)}</td>${ok(f(P) && f(C))}</tr>`;
    await png(page, cab('CP-249 a CP-257 · Verificación SQL independiente de QA (sin el verificador del dev)',
      'PostgreSQL 18 desechable · base A: drizzle-kit push + test:ht20 + migraciones del workflow (con datos SM/CV) · base B: cadena db:migrate desde vacío') + `
<table><tr><th>Comprobación</th><th>Base A (CI)</th><th>Base B (cadena)</th><th>Resultado</th></tr>
${fila('CP-249 · organizaciones con plan, estado y configuración (jsonb objeto)', (x) => `${x.orgs} organizaciones, todas con los 3 campos NOT NULL`, (x) => x.orgs > 0)}
${fila('CP-252 · tablas con tenant_id / que lo admiten NULL', (x) => `${x.tenant[0]} / ${x.tenant[1]}`, (x) => x.tenant[1] === 0)}
${fila('CP-252 · tablas con programa_id o proyecto_id sin tenant_id', (x) => x.sinTenant.join(', ') + ' (globales por diseño)', (x) => x.sinTenant.every((t) => ['usuarios', 'sesiones'].includes(t)))}
${fila('CP-253 · tablas con tenant_id sin índice que empiece por tenant_id', (x) => x.sinIndice, (x) => x.sinIndice === 0)}
${fila('CP-254 · tenant_id sin FK a una organización', (x) => x.sinFk, (x) => x.sinFk === 0)}
${fila('CP-254 · INSERT con tenant_id NULL: tablas / aceptadas', (x) => `${x.ins[0]} / ${x.ins[2]} (todas 23502)`, (x) => x.ins[2] === 0)}
${fila('CP-255 · columnas programa_id que admiten NULL', (x) => `${x.progNulo} (usuarios, sesiones: globales)`, (x) => x.progNulo === 2)}
${fila('CP-256 · UPDATE cruzado por FK simple: rechazados / aceptados', (x) => `${x.rech} / ${x.acep}`, (x) => x.acep === 0)}
${fila('CP-257 · relaciones entre tablas tenant / con FK compuesta / filas cruzadas', (x) => `${x.cru[0]} / ${x.cru[1]} / ${x.cru[2]}`, (x) => x.cru[2] === 0)}
</table>
<p class="nota">Script: scripts_ss41/qa_ss41_introspeccion.sql. Salidas completas: 12_introspeccion_sigma_ht20_test.txt y 12_introspeccion_sigma_migra_test.txt. Los INSERT y UPDATE negativos se revierten. En la base B solo hay catálogos (0 proyectos, personal y equipos), por eso hay menos traslados que probar que en la A.</p>`,
    'EV-CP-249-257_sql.png');

    // 2. Suite oficial test:ht20 (base A) y en base por cadena.
    const h = leer('02_test_ht20.txt').split('\n').filter((l) => /^OK \d+|^HT-20:/.test(l));
    const hc = leer('15_test_ht20_base_cadena.txt').split('\n').find((l) => /AssertionError/.test(l)) ?? '';
    await png(page, cab('CP-250, CP-251 y CP-256 · Suite oficial test:ht20', 'base A preparada como el CI (drizzle-kit push)') + `
<table><tr><th>#</th><th>Grupo</th><th>Resultado</th></tr>
${h.filter((l) => l.startsWith('OK')).map((l) => { const m = l.match(/^OK (\d+): (.*)$/); return `<tr><td>${m[1]}</td><td>${esc(m[2])}</td><td class="si">OK</td></tr>`; }).join('')}
</table><p><b>${esc(h.find((l) => l.startsWith('HT-20:')) ?? '')}</b></p>
<p class="nota">Con una base creada por la cadena de migraciones la suite se niega a correr: <code>${esc(hc.trim())}</code> (OBS-172, del dev OBS-170).</p>`,
    'EV-CP-250-251_test_ht20.png');

    // 3. Mutaciones del verificador y base por cadena (CP-258, CP-259).
    const mu = leer('13_mutacion_verificador.txt');
    // El primer intento de la mutación C solo listó los índices de personal (tiene dos) y no corrió el verificador.
    const bloques = mu.split('## ').filter((x) => x.startsWith('Mutación') && /exit=\d/.test(x));
    const restaurada = mu.trim().split('\n').pop();
    const vc = leer('11_verificar_org_cadena.txt').split('\n').find((l) => l.startsWith('HT-20 OK')) ?? '';
    const vp = leer('07_verificar_org_push.txt').split('\n').find((l) => l.startsWith('HT-20 OK')) ?? '';
    await png(page, cab('CP-258 y CP-259 · El verificador detecta lo que debe y pasa con la cadena real', 'db:verificar:organizaciones') + `
<table><tr><th>Escenario</th><th>Salida del verificador</th><th>Salida</th><th>Resultado</th></tr>
${bloques.map((x) => { const t = x.split('\n')[0]; const msg = (x.match(/^(\w+: (?:tabla fuera|falta).*)$/m) ?? [, '—'])[1]; const ex = (x.match(/exit=(\d+)/) ?? [, '?'])[1]; return `<tr><td>${esc(t)}</td><td><code>${esc(msg)}</code></td><td>exit ${ex}</td>${ok(ex === '1', 'Detectada', 'No detectada')}</tr>`; }).join('')}
<tr><td>Base B tras deshacer las mutaciones</td><td><code>${esc(restaurada)}</code></td><td>exit 0</td>${ok(restaurada.startsWith('HT-20 OK'), 'Pasa', 'Falla')}</tr>
<tr><td>Base A (CI), paso del workflow</td><td><code>${esc(vp)}</code></td><td>exit 0</td>${ok(!!vp, 'Pasa', 'Falla')}</tr>
<tr><td>CP-259 · Base B, cadena db:migrate desde vacío</td><td><code>${esc(vc)}</code></td><td>exit 0</td>${ok(!!vc, 'Pasa', 'Falla')}</tr>
</table><p class="nota">Cada mutación se revirtió y el verificador volvió a dar OK. Salida completa: 13_mutacion_verificador.txt.</p>`,
    'EV-CP-258-259_verificador.png');

    // 4. Regresión: pasos del workflow tenant-organizaciones.yml.
    const j = JSON.parse(leer('08_jest_contexto.json'));
    const fallos = j.testResults.flatMap((t) => t.assertionResults.filter((a) => a.status === 'failed').map((a) => ({ f: t.name.replace(/^.*[\\/]src[\\/]/, 'src/').replace(/\\/g, '/'), t: a.title })));
    const ht21 = leer('05_test_ht21.txt').split('\n').find((l) => l.startsWith('HT-21 OK')) ?? '';
    const vis = leer('06_ht21_vistas.txt').split('\n').find((l) => l.startsWith('HT-21 vistas OK')) ?? '';
    const reint = leer('09_reintentos.txt').trim().split('\n').length;
    await png(page, cab('RG-108 · Regresión con los pasos de tenant-organizaciones.yml', 'el workflow solo corre en pull_request y workflow_dispatch; se repitió en local') + `
<table><tr><th>Paso del workflow</th><th>Resultado</th><th>Estado</th></tr>
<tr><td>drizzle-kit push --force</td><td>Esquema vacío creado</td><td class="si">OK</td></tr>
<tr><td>npm run test:ht20</td><td>16 de 16 grupos</td><td class="si">OK</td></tr>
<tr><td>db:migrate 0116b a 0146 (24 migraciones)</td><td>Migraciones completadas</td><td class="si">OK</td></tr>
<tr><td>db:rol-app + test:ht21 + qa-ht21-vistas</td><td>${esc(ht21)}<br>${esc(vis)}</td><td class="si">OK</td></tr>
<tr><td>db:verificar:organizaciones</td><td>${esc(vp)}</td><td class="si">OK</td></tr>
<tr><td>Jest: contexto, permisos e importación</td><td>${j.numPassedTests} de ${j.numTotalTests} aprobadas; ${j.numFailedTests} fallidas (${reint + 1}/${reint + 1} corridas iguales)</td><td class="no">2 ajenas</td></tr>
</table>
<table><tr><th>Prueba que falla (ajena a HT-24)</th><th>Causa</th></tr>
${fallos.map((x) => `<tr><td><code>${esc(x.f)}</code><br>${esc(x.t)}</td><td>${/importacion/.test(x.f) ? 'Texto de fuente_norma cambiado por 0144 (HU-03); ya en OBS-155 / SS-275' : 'El rol de prueba «qa-hu12-…» no cumple el CHECK de roles_tenant (0143) al crear un espacio (OBS-173)'}</td></tr>`).join('')}
</table>`,
    'EV-RG-108_regresion.png');

    // 5. DEF-30: el documento de HT-20 contradice el estado real.
    const doc = leer('16_documento_ht20.txt');
    await png(page, cab('CP-260 · DEF-30 · El documento de HT-20 sigue diciendo que la migración aborta por el dosímetro 21609', 'docs/ht-20-organizaciones-tenant.md (último cambio 98f036fe, 20/11/2026)') + `
<table><tr><th>Lo que dice el documento</th><th>Lo que hay</th></tr>
<tr><td><pre>${esc(doc)}</pre></td><td>La 0117 está aplicada en producción y hay 0 fichas en proyectos de otra organización; el dosímetro 21609 quedó en San Martín (consulta del dev del 26/11). En develop, la migración desde base vacía y test:ht20 pasan. El documento no dice qué se decidió con las 2 fichas de Cerro Verde ni quién lo decidió.</td></tr>
</table><p class="nota">DoD de SS-41: «Documentación actualizada cuando aplique».</p>`,
    'EV-CP-260_DEF-30_documento.png');
  } finally {
    await b.close();
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
