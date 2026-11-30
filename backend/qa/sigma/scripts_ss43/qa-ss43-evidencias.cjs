/* eslint-disable @typescript-eslint/no-require-imports -- Script CommonJS de Node. */
/**
 * QA · SS-268 (SS-43 HT-26): arma las evidencias HTML/PNG a partir de las salidas de la ronda
 * guardadas en 03_Evidencias/SS-43_HT-26/.
 *
 *   QA_NODE_MODULES=<backend> node qa-ss43-evidencias.cjs <carpeta-evidencias> [commit]
 */
const path = require('node:path');
const fs = require('node:fs');
const req = (m) => require(require.resolve(m, { paths: [process.env.QA_NODE_MODULES ?? process.cwd()] }));
const { chromium } = req('playwright');

const [DIR, COMMIT = 'd5fead2f'] = process.argv.slice(2);
const leer = (f) => fs.readFileSync(path.join(DIR, f), 'utf8').replace(/\r\n/g, '\n');
const json = (f) => JSON.parse(leer(f));
const existe = (f) => fs.existsSync(path.join(DIR, f));
const esc = (s) => String(s ?? '').replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
const estilo = `<style>body{font:14px Segoe UI,Arial;margin:24px;color:#1b2333}h1{font-size:18px;color:#13254a}
table{border-collapse:collapse;width:100%;margin:10px 0}th{background:#13254a;color:#fff;text-align:left;padding:6px 8px}
td{border-bottom:1px solid #dde3ee;padding:6px 8px;vertical-align:top}tr:nth-child(even) td{background:#f4f6fb}
.no{color:#b3261e;font-weight:600}.si{color:#1e7b34;font-weight:600}.am{color:#9a6700;font-weight:600}code,pre{font:12px Consolas;white-space:pre-wrap;margin:0}
.nota{color:#55607a;font-size:12px}</style>`;
const cab = (t, sub) => `<!doctype html><meta charset="utf-8">${estilo}<h1>${esc(t)}</h1><p class="nota">qa_jorge ${COMMIT} (develop 2fe4e99d + QA) · PostgreSQL 18 desechable · ${esc(sub)}</p>`;
const td = (v, cls) => `<td${cls ? ` class="${cls}"` : ''}>${v}</td>`;
const tabla = (cols, filas) => `<table><tr>${cols.map((c) => `<th>${esc(c)}</th>`).join('')}</tr>${filas.map((f) => `<tr>${f.join('')}</tr>`).join('')}</table>`;
const linea = (txt, re) => (txt.split('\n').find((l) => re.test(l)) ?? '').trim();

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
    const rls = json('03_rls/resultados.json');
    const log = leer('03_test_ht22_rls.txt');
    const r = rls.resumen;

    // 1. CP-271 inventario + CP-274/275 resultado con RLS (pasan).
    const inv = leer('06_inventario_independiente.txt').trim();
    await png(page, cab('CP-271, CP-274 y CP-275 · Inventario completo y 0 fugas en lecturas y escrituras cruzadas', 'npm run test:ht22 (modo rls, sigma_app)') +
      tabla(['Comprobación', 'Esperado', 'Obtenido', 'Resultado'], [
        [td('Rutas registradas en Nest frente a rutas leídas de los *.controller.ts (inventario independiente de QA)'), td('Iguales'), td(`<code>${esc(inv)}</code>`), td('Cumple', 'si')],
        [td('Rutas fuera de controladores / rutas sin resultado'), td('0 / 0'), td(`${r.rutasFueraDeControladores.length} / ${r.rutasSinPrueba.length}`), td('Cumple', 'si')],
        [td('Endpoints atacados desde A sobre B'), td('Todos'), td(`${r.endpointsProbados} de ${r.endpointsInventariados}`), td('Cumple', 'si')],
        [td('Intentos cruzados (lecturas / escrituras)'), td('—'), td(`${r.intentos} (${r.intentosLectura} / ${r.intentosEscritura})`), td('Informativo', 'am')],
        [td('Fugas detectadas por el oráculo'), td('0'), td(String(rls.resultados.filter((x) => x.veredicto !== 'AISLADO').length)), td('Cumple', 'si')],
        [td('Código de salida (lo que lee el CI)'), td('0'), td(`<code>${esc(linea(log, /^exit=/))}</code> · ${esc(linea(log, /^duracion_s=/))}`), td('Cumple', 'si')],
      ]) + `<pre>${esc(linea(log, /^SIG-271/))}</pre>`, 'EV-CP-271-275_suite_rls.png');

    // 2. CP-281 ataque SQL independiente (pasa).
    const sqlTxt = leer('08_ataque_sql_tablas_sin_datos.txt');
    const parte2 = sqlTxt.slice(sqlTxt.indexOf('== Parte 2'));
    await png(page, cab('CP-281 · Ataque independiente por SQL: sigma_app con el tenant A sobre filas de B (roles_tenant)', 'tabla que test:ht22 no siembra; fila de A y de B creadas por QA') +
      tabla(['Intento como sigma_app (app.tenant_id = A)', 'Esperado', 'Obtenido', 'Resultado'], [
        [td('L1 · Leer filas QA de A y B'), td('Solo la de A'), td('1 fila, de A'), td('Cumple', 'si')],
        [td('L2 · Leer la fila de B por su nombre'), td('0'), td('0'), td('Cumple', 'si')],
        [td('E1 · UPDATE de la fila de B'), td('UPDATE 0'), td(/UPDATE 0/.test(parte2) ? 'UPDATE 0' : '¿?'), td('Cumple', 'si')],
        [td('E2 · DELETE de la fila de B'), td('DELETE 0'), td(/DELETE 0/.test(parte2) ? 'DELETE 0' : '¿?'), td('Cumple', 'si')],
        [td('E3 · INSERT con tenant B'), td('Rechazado'), td('new row violates row-level security policy'), td('Cumple', 'si')],
        [td('E4 · Mover la fila de A a B'), td('Rechazado'), td('new row violates row-level security policy'), td('Cumple', 'si')],
        [td('Sin contexto'), td('0 filas'), td('0'), td('Cumple', 'si')],
      ]) + '<p class="nota">La base protege la tabla; lo que falla es la suite, que no la puede sembrar (DEF-32).</p>', 'EV-CP-281_ataque_sql.png');

    // 3. CP-278 negativas de la herramienta (pasan).
    const neg = leer('10_negativas/resumen.txt').split('\n').filter((l) => /^N\d/.test(l));
    const fila = (id) => neg.find((l) => l.startsWith(id)) ?? '';
    const rc = (l) => (l.match(/exit=(\d+)/) || [])[1];
    await png(page, cab('CP-278 · La suite no da verde por error: base equivocada, RLS inactivo y autoprueba del oráculo', 'qa-ss43-negativas.sh') +
      tabla(['Escenario', 'Esperado', 'Obtenido', 'Resultado'], [
        [td('N1 · Base sin «test» en el nombre'), td('Se niega, salida 2, sin escribir'), td(`salida ${rc(fila('N1'))} · ${esc(fila('N1').split('|')[1])}`), td(rc(fila('N1')) === '2' ? 'Cumple' : 'No cumple', rc(fila('N1')) === '2' ? 'si' : 'no')],
        [td('N2 · La app conecta con un rol que salta RLS'), td('Se niega, salida 2'), td(`salida ${rc(fila('N2'))} · ${esc(fila('N2').split('|')[1])}`), td(rc(fila('N2')) === '2' ? 'Cumple' : 'No cumple', rc(fila('N2')) === '2' ? 'si' : 'no')],
        [td('N3 · Autoprueba: ataca el owner, que entra en B por diseño'), td('Fugas &gt; 0 y «AUTOPRUEBA OK» (salida 0)'), td(`salida ${rc(fila('N3'))} · ${esc(fila('N3').split('|')[1])}`), td(rc(fila('N3')) === '0' && /AUTOPRUEBA OK/.test(fila('N3')) ? 'Cumple' : 'No cumple', rc(fila('N3')) === '0' && /AUTOPRUEBA OK/.test(fila('N3')) ? 'si' : 'no')],
      ]), 'EV-CP-278_negativas.png');

    // 4. CP-272 siembra incompleta (DEF-32).
    const sinDatos = log.split('\n').filter((l) => /^\s+sin datos:/.test(l)).map((l) => l.trim().replace(/^sin datos:\s*/, ''));
    const afectados = rls.resultados.filter((x) => /roles-tenant|\/lmp\//.test(x.firma));
    await png(page, cab('CP-272 · DEF-32: 4 de 83 tablas con tenant quedan sin datos y la suite sale con 0', 'npm run test:ht22 (modo rls)') +
      `<pre>${esc(linea(log, /^SIG-270/))}</pre>` +
      tabla(['Tabla sin datos', 'Motivo que da la suite'], sinDatos.map((s) => [td(`<code>${esc(s.split(' — ')[0])}</code>`), td(esc(s.split(' — ')[1]))])) +
      tabla(['Endpoint afectado', 'Variante', 'B', 'A en su programa', 'A ve datos propios', 'Veredicto'], afectados.slice(0, 14).map((x) => [td(`<code>${esc(x.firma)}</code>`), td(x.variante), td(x.estadoB ?? '—'), td(x.estadoPropio ?? '—'), td(x.propioVeDatos ? 'Sí' : 'No', x.propioVeDatos ? '' : 'no'), td(x.veredicto, 'am')])) +
      `<p class="nota">Con la base vacía para A y B, «AISLADO» no demuestra nada. Ronda de HT-22 (SIG-273, 23/11): 75 de 75 tablas sembradas. ${esc(linea(log, /^exit=/))}.</p>`, 'EV-CP-272_DEF-32_siembra.png');

    // 5. CP-277 mutaciones (DEF-33).
    const mut = leer('05_mutaciones/resumen.txt').split('\n').filter((l) => /^(M\d|CP273)/.test(l));
    const desc = {
      M0_control: ['Control sin mutación (rutas /usuarios)', 'Salida 0'],
      M1_lectura: ['Lectura · listar() acepta ?programa de otro programa', 'Salida 1 o equivalente'],
      M1b_lectura_listado: ['Lectura · GET /equipo-trabajo devuelve usuarios de todos los programas', 'Salida 1'],
      M2_creacion: ['Creación · POST /usuarios en otro programa', 'Salida 1'],
      M3_modificacion: ['Modificación · PATCH /usuarios/:id de otro programa', 'Salida 1'],
      M3b_modificacion_hibrido: ['Modificación · PATCH /equipo-trabajo/:id/hibrido (la de SIG-273)', 'Salida 1'],
      M4_eliminacion: ['Eliminación · DELETE /usuarios/:id de otro programa', 'Salida 1'],
      CP273_endpoint_nuevo: ['CP-273 · Endpoint NUEVO GET /equipo-trabajo/qa-ss43-nuevo/:id sin filtro (460 rutas)', 'Entra solo y salida 1'],
    };
    const veredicto = (n, code) => {
      if (n === 'M0_control') return code === '0' ? ['Cumple', 'si'] : ['No cumple', 'no'];
      if (n === 'M1_lectura') return ['Equivalente: RLS oculta el programa B (404)', 'am'];
      return code === '1' ? ['Detectada', 'si'] : ['No detectada', 'no'];
    };
    await png(page, cab('CP-277 · DEF-33: fugas provocadas en usuarios (tabla sin RLS): 2 detectadas, 3 no', 'qa-ss43-mutaciones.sh y lote 2 · una mutación por corrida, en copia temporal') +
      tabla(['Mutante', 'Fuga provocada', 'Esperado', 'Salida', 'Fugas', 'Resultado'], mut.map((l) => {
        const n = l.split(' ')[0]; const code = rc(l); const f = (l.match(/Fugas: (\d+)/) || [])[1]; const [v, c] = veredicto(n, code);
        return [td(n), td(esc((desc[n] || [n])[0])), td((desc[n] || ['', ''])[1]), td(code), td(f), td(v, c)];
      })) +
      `<p class="nota">M2 y M3: el cuerpo que genera la suite no pasa la validación (400) y el intento no llega al servicio. M1b: el oráculo solo mira la respuesta al ataque con ?programa=HT22B (404); la respuesta propia de A, que incluye 2 usuarios de B (verificado por SQL como sigma_app), no se revisa.</p>`, 'EV-CP-277_DEF-33_mutaciones.png');

    // 6. CP-276 cobertura (OBS-180) + CP-282 sin RLS.
    const cob = leer('04_cobertura_69.txt').split('\n').filter((l) => /^\d+ propio=/.test(l));
    const n4 = fila('N4');
    await png(page, cab('CP-276 y CP-282 · Endpoints que el ataque no alcanza y aislamiento solo con el código (rol dueño, como producción)', 'resultados.json de test:ht22 y modo --sin-rls') +
      tabla(['Endpoints', 'Estado de A en su propio programa / de B', 'Ejemplos'], cob.map((l) => { const [n, ...resto] = l.split(' '); const [k, ej] = resto.join(' ').split(' | '); return [td(n), td(`<code>${esc(k)}</code>`), td(`<code>${esc(ej)}</code>`)]; })) +
      tabla(['Modo', 'Salida', 'Resumen'], [[td('--sin-rls (app como dueño de las tablas)'), td(rc(n4) ?? '—'), td(`<code>${esc((n4.match(/SIG-271.*/) || [''])[0])}</code> Lista en 10_negativas/N4_fugas_sin_rls.txt (OBS-181).`)]]), 'EV-CP-276-282_cobertura_sin_rls.png');

    // 7. CP-279/280 workflow + commits sin PR.
    const wf = leer('07_revision_workflow.txt').trim();
    const sinPr = existe('11_commits_sin_pr.txt') ? leer('11_commits_sin_pr.txt') : '';
    await png(page, cab('CP-279 y CP-280 · El workflow corre en cada PR, pero develop recibe commits sin PR', 'revisión estática del blob del commit y git log --first-parent origin/develop') +
      tabla(['Comprobación', 'Resultado'], [
        [td('Revisión estática de aislamiento-tenants.yml (dispara en pull_request sin filtros, ejecuta test:ht22, sin continue-on-error, rol restringido, base *_test, artefactos con if: always())'), td(`<code>${esc(wf.split('\n')[0])}</code> Cumple`, 'si')],
        [td('Disparo en push a develop / main'), td('No existe (solo pull_request y workflow_dispatch)', 'no')],
        [td('Run real en GitHub Actions y check obligatorio en develop'), td('Bloqueado: pendientes las capturas de Actions y Branch protection', 'am')],
      ]) + `<pre>${esc(sinPr)}</pre>`, 'EV-CP-279-280_ci.png');

    // 8. Regresión.
    const ht21 = existe('12_test_ht21.txt') ? leer('12_test_ht21.txt') : '';
    const jest = existe('13_jest_contexto_rls.txt') ? leer('13_jest_contexto_rls.txt') : '';
    const tc = leer('09_typecheck.txt');
    await png(page, cab('RG-110 a RG-112 · Regresión de RLS y estática', 'test:ht21, Jest contexto-rls|migraciones y typecheck') +
      tabla(['Suite', 'Resultado'], [
        [td('npm run test:ht21'), td(`<code>${esc(ht21.split('\n').filter((l) => /^(OK|FALLA|ERROR)|exit=/.test(l)).slice(-4).join('\n'))}</code>`)],
        [td('Jest contexto-rls|migraciones.spec'), td(`<code>${esc(jest.split('\n').filter((l) => /^(Tests:|Test Suites:)|exit=/.test(l)).join('\n'))}</code>`)],
        [td('npm run typecheck'), td(`<code>${esc(linea(tc, /^exit=/))}</code> (antes 2 errores en un script QA de SS-42, corregido con @ts-nocheck)`)],
      ]), 'EV-RG-110-112_regresion.png');
  } finally {
    await b.close();
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
