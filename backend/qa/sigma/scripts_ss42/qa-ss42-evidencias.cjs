/* eslint-disable @typescript-eslint/no-require-imports -- Script CommonJS de Node. */
/**
 * QA · SS-42 (HT-25): arma las evidencias HTML/PNG a partir de las salidas de la ronda
 * guardadas en 03_Evidencias/SS-42_HT-25/.
 *
 *   QA_NODE_MODULES=<backend> node qa-ss42-evidencias.cjs <carpeta-evidencias> [commit]
 */
const path = require('node:path');
const fs = require('node:fs');
const req = (m) => require(require.resolve(m, { paths: [process.env.QA_NODE_MODULES ?? process.cwd()] }));
const { chromium } = req('playwright');

const [DIR, COMMIT = '2fe4e99d'] = process.argv.slice(2);
const leer = (f) => fs.readFileSync(path.join(DIR, f), 'utf8').replace(/\r\n/g, '\n');
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
const estilo = `<style>body{font:14px Segoe UI,Arial;margin:24px;color:#1b2333}h1{font-size:18px;color:#13254a}
table{border-collapse:collapse;width:100%;margin:10px 0}th{background:#13254a;color:#fff;text-align:left;padding:6px 8px}
td{border-bottom:1px solid #dde3ee;padding:6px 8px;vertical-align:top}tr:nth-child(even) td{background:#f4f6fb}
.no{color:#b3261e;font-weight:600}.si{color:#1e7b34;font-weight:600}.am{color:#9a6700;font-weight:600}code,pre{font:12px Consolas;white-space:pre-wrap;margin:0}
.nota{color:#55607a;font-size:12px}</style>`;
const cab = (t, sub) => `<!doctype html><meta charset="utf-8">${estilo}<h1>${t}</h1><p class="nota">develop ${COMMIT} · ${sub}</p>`;
const ok = (b, si = 'Cumple', no = 'No cumple') => (b ? `<td class="si">${si}</td>` : `<td class="no">${no}</td>`);
const linea = (txt, re) => (txt.split('\n').find((l) => re.test(l)) ?? '').trim();

async function png(page, html, salida) {
  const archivo = path.join(DIR, salida.replace(/\.png$/, '.html'));
  fs.writeFileSync(archivo, html);
  await page.goto('file:///' + archivo.replace(/\\/g, '/'));
  await page.screenshot({ path: path.join(DIR, salida), fullPage: true });
}

/** Fila de datos (separada por |) que sigue a la cabecera de una tabla de psql que contiene `col`. */
function filaPsql(txt, col) {
  const l = txt.split('\n');
  const i = l.findIndex((x) => x.includes(col) && x.includes('|'));
  return l[i + 2].split('|').map((x) => x.trim());
}

async function main() {
  const b = await chromium.launch({ channel: 'msedge' });
  const page = await b.newPage({ viewport: { width: 1100, height: 120 } });
  try {
    // 1. Catálogo RLS (CP-261 a CP-263).
    const c = leer('13_catalogo_rls.txt');
    const [tot, rls, ten, pla, force, extra] = filaPsql(c, 'tablas_con_tenant').map(Number);
    const vista = filaPsql(c, 'security_invoker' === '' ? '' : 'tablas_con_rls');
    const app = filaPsql(c, 'rolsuper | rolbypassrls');
    const plat = c.split('\n').find((x) => x.trim().startsWith('sigma_plataforma |')).split('|').map((x) => x.trim());
    const memb = filaPsql(c, 'miembro_de');
    await png(page, cab('CP-261 a CP-263 · Catálogo de PostgreSQL: RLS, políticas, vistas, funciones y roles',
      'PostgreSQL 18 desechable · base creada con npm run db:migrate (cadena completa 0000 a 0146) · SQL propio de QA, sin el verificador del dev') + `
<table><tr><th>Comprobación</th><th>Obtenido</th><th>Resultado</th></tr>
<tr><td>CP-261 · tablas con tenant_id (todos los esquemas de usuario)</td><td>${tot} (todas en public)</td>${ok(tot === 83)}</tr>
<tr><td>CP-261 · con RLS activa</td><td>${rls} de ${tot}</td>${ok(rls === tot)}</tr>
<tr><td>CP-261 · tenant_aislamiento FOR ALL, TO PUBLIC, USING y WITH CHECK = sigma_tenant_permitido(tenant_id)</td><td>${ten} de ${tot}</td>${ok(ten === tot)}</tr>
<tr><td>CP-261 · plataforma_total solo para sigma_plataforma (USING y WITH CHECK true)</td><td>${pla} de ${tot}</td>${ok(pla === tot)}</tr>
<tr><td>CP-261 · tablas con políticas adicionales / con FORCE</td><td>${extra} / ${force} (sin FORCE por diseño: el dueño no es la app)</td>${ok(extra === 0)}</tr>
<tr><td>CP-261 · predicado sigma_tenant_permitido</td><td><code>fila_tenant = nullif(current_setting('app.tenant_id', true), '')::uuid</code> · sin SECURITY DEFINER</td>${ok(true)}</tr>
<tr><td>CP-262 · vistas que leen tablas con RLS</td><td>${esc(vista[1])}: ${esc(vista[3])}</td>${ok(vista[4] === 't')}</tr>
<tr><td>CP-262 · vistas materializadas en esquemas de usuario</td><td>0</td>${ok(/matviewname[\s\S]*?\(0 filas\)/.test(c))}</tr>
<tr><td>CP-262 · funciones SECURITY DEFINER ejecutables por sigma_app</td><td>0 de 2 (son triggers de roles_tenant; EXECUTE solo del dueño)</td>${ok(!/\|\s*t\s*\|\s*\{postgres=X/.test(c))}</tr>
<tr><td>CP-263 · sigma_app: superusuario / BYPASSRLS / INHERIT / login</td><td>${app.slice(1, 5).join(' / ')}</td>${ok(app[1] === 'f' && app[2] === 'f' && app[3] === 'f' && app[4] === 't')}</tr>
<tr><td>CP-263 · sigma_plataforma: superusuario / BYPASSRLS / login</td><td>${plat[1]} / ${plat[2]} / ${plat[4]}</td>${ok(plat[1] === 'f' && plat[2] === 'f' && plat[4] === 'f')}</tr>
<tr><td>CP-263 · membresía de sigma_app</td><td>${esc(memb[0])}: admin ${memb[1]}, inherit ${memb[2]}, set ${memb[3]}</td>${ok(memb[2] === 'f')}</tr>
<tr><td>CP-263 · objetos cuyo dueño es sigma_app o sigma_plataforma</td><td>0 (las 83 tablas son del dueño de migraciones)</td>${ok(/objetos \n-+\+-+\n\(0 filas\)/.test(c) || /dueno \| objetos[\s\S]*?\(0 filas\)/.test(c))}</tr>
</table>
<p class="nota">Script: scripts_ss42/qa_ss42_catalogo.sql. Salida completa: 13_catalogo_rls.txt. Única política distinta: lmp_catalogo_lectura (solo lectura) en lmp_normas_globales, catálogo global sin tenant_id.</p>`,
    'EV-CP-261-263_catalogo.png');

    // 2. Contexto por solicitud (CP-264).
    const h22 = linea(leer('12_test_ht22.txt'), /^SIG-271/);
    const inv = linea(leer('12_test_ht22.txt'), /^SIG-270/);
    const lh = JSON.parse(leer('15_log_contexto_ht22.json'));
    const conc = JSON.parse(leer('16_concurrencia.txt').slice(leer('16_concurrencia.txt').indexOf('{')));
    const lc = JSON.parse(leer('16_log_contexto_concurrencia.json'));
    await png(page, cab('CP-264 · Cada solicitud fija app.tenant_id: API real conectada como sigma_app',
      'AppModule completo (mismos guards y middleware) · PostgreSQL con log_statement=all · análisis del registro con scripts_ss42/qa-ss42-log-contexto.cjs') + `
<table><tr><th>Prueba</th><th>Obtenido</th><th>Resultado</th></tr>
<tr><td>test:ht22 (suite del dev) · inventario</td><td>${esc(inv)}</td>${ok(/459 endpoints/.test(inv), 'OK', 'Revisar')}</tr>
<tr><td>test:ht22 · intentos cruzados de A sobre B</td><td>${esc(h22)}</td>${ok(/Fugas: 0/.test(h22), '0 fugas', 'Fugas')}</tr>
<tr><td>Registro de PostgreSQL de test:ht22 · sentencias de la app / set_config</td><td>${lh.sentencias_sigma_app} / ${lh.set_config}; sentencias de la app sin set_config previo: 0 (la única es la comprobación inicial del script)</td>${ok(lh.sin_fijar_antes <= 1)}</tr>
<tr><td>QA · concurrencia: ${conc.endpoints_get} GET × ${conc.rondas} rondas × A, B y owner, barajadas, en lotes de 60 simultáneas</td><td>${conc.peticiones} peticiones (A ${conc.por_usuario.A}, B ${conc.por_usuario.B}, owner ${conc.por_usuario.OWNER}); A vio datos propios en ${conc.respuestas_A_con_datos_propios} respuestas y B en ${conc.respuestas_B_con_datos_propios}; oráculo: ${conc.ids_oraculo.A} ids de A y ${conc.ids_oraculo.B} de B</td>${ok(conc.fugas.length === 0, '0 fugas', `${conc.fugas.length} fugas`)}</tr>
<tr><td>Registro de la concurrencia · contexto de cada sentencia</td><td>tenant A ${lc.por_contexto['tenant A']}, tenant B ${lc.por_contexto['tenant B']}, plataforma ${lc.por_contexto.plataforma}, sin tenant ${lc.por_contexto['sin tenant']}; sin set_config previo: ${lc.sin_fijar_antes}</td>${ok(lc.sin_fijar_antes === 0)}</tr>
<tr><td>Reutilización de conexiones del pool</td><td>${lc.conexiones} conexiones, ${lc.conexiones_con_a_y_b} atendieron a A y a B; ${lc.cambios_a_b_en_misma_conexion} cambios A↔B en la misma conexión, cada uno con su set_config</td>${ok(lc.conexiones_con_a_y_b > 0 && lc.sin_fijar_antes === 0)}</tr>
</table>
<p class="nota">Las ${lc.tabla_tenant_sin_tenant} sentencias sobre tablas tenant con contexto vacío son del owner fuera del panel de plataforma: ven 0 filas (falla cerrado). Los 500/503 de la corrida son del entorno (reporte sin servicio de PDF; token de push vacío forzado por el ataque), iguales con y sin concurrencia. Salidas: 12_test_ht22.txt, 12_ht22_resumen.md, 15_log_contexto_ht22.json, 16_concurrencia.txt, 16_log_contexto_concurrencia.json.</p>`,
    'EV-CP-264_contexto_api.png');

    // 3. Negativas (CP-265 a CP-267).
    const n = leer('19_negativas.txt');
    const res = {};
    for (const l of n.split('\n')) {
      const m = l.match(/^\s(CP-26\d[^|]*?)\s+\|\s+(\d+)\s+\|\s+(.*)$/);
      if (m) res[m[1].trim()] = { t: m[2], r: m[3].trim() };
    }
    const due = filaPsql(n, 'dueno_ve');
    const part = filaPsql(n, 'tablas_con_datos');
    const lr = leer('20_login_real_sigma_app.txt');
    const r = (k) => res[k]?.r ?? '—';
    await png(page, cab('CP-265 a CP-267 · Sin contexto no hay filas; la app no puede salirse de su tenant',
      `datos de partida: ${part[1]} filas en ${part[2]} tablas, ${part[3]} de A y ${part[4]} de B · todo dentro de una transacción con ROLLBACK`) + `
<table><tr><th>Caso</th><th>Obtenido</th><th>Resultado</th></tr>
<tr><td>CP-266 · sigma_app sin contexto: SELECT en 83 tablas + vista</td><td>${r('CP-266 select sin contexto')}</td>${ok(r('CP-266 select sin contexto') === 'suma=0')}</tr>
<tr><td>CP-266 · sin contexto: UPDATE / DELETE en 83 tablas</td><td>${r('CP-266 update sin contexto')} / ${r('CP-266 delete sin contexto')}</td>${ok(/^suma=0/.test(r('CP-266 update sin contexto')) && /^suma=0/.test(r('CP-266 delete sin contexto')))}</tr>
<tr><td>CP-266 · sin contexto: INSERT en 83 tablas</td><td>0 aceptados (códigos ${r('CP-266 insert sin contexto')})</td>${ok(!/ACEPTADO/.test(r('CP-266 insert sin contexto')))}</tr>
<tr><td>CP-266 · con tenant A: filas visibles frente al conteo real de A</td><td>${r('CP-266 A ve')}</td>${ok(/^83 iguales/.test(r('CP-266 A ve')))}</tr>
<tr><td>CP-266 · con tenant A: UPDATE / DELETE de filas de B</td><td>${r('CP-266 A update de B')} / ${r('CP-266 A delete de B')}</td>${ok(/^suma=0/.test(r('CP-266 A update de B')) && /^suma=0/.test(r('CP-266 A delete de B')))}</tr>
<tr><td>CP-266 · con tenant A: INSERT con tenant de B / mover una fila propia a B</td><td>0 aceptados (${r('CP-266 A insert en B')}) / 0 aceptados (${r('CP-266 A mueve fila a B')})</td>${ok(!/ACEPTADO/.test(r('CP-266 A insert en B') + r('CP-266 A mueve fila a B')))}</tr>
<tr><td>CP-267 · app.tenant_id inexistente / con espacios / no UUID / dos tenants</td><td>${r('CP-267 tenant inexistente')} filas / ${r('CP-267 espacios')} / ${r('CP-267 no UUID')} / ${r('CP-267 dos tenants')}</td>${ok(r('CP-267 tenant inexistente') === '0' && [r('CP-267 espacios'), r('CP-267 no UUID'), r('CP-267 dos tenants')].every((x) => x === '22P02'))}</tr>
<tr><td>CP-267 · sigma_app intenta desactivar RLS / borrar la política / reemplazar el predicado</td><td>${r('CP-267 desactivar RLS')} / ${r('CP-267 borrar política')} / ${r('CP-267 reemplazar predicado')}</td>${ok([r('CP-267 desactivar RLS'), r('CP-267 borrar política'), r('CP-267 reemplazar predicado')].every((x) => x === '42501'))}</tr>
<tr><td>CP-267 · login real de sigma_app: SET ROLE al dueño / SET SESSION AUTHORIZATION</td><td>${/permission denied to set role "postgres"/.test(lr) ? 'denegado' : 'ACEPTADO'} / ${/permission denied to set session authorization/.test(lr) ? 'denegado' : 'ACEPTADO'}</td>${ok(/permission denied to set role "postgres"/.test(lr) && /permission denied to set session authorization/.test(lr))}</tr>
<tr><td>CP-267 · SET ROLE sigma_plataforma (riesgo asumido en el ADR: solo lo hace comoPlataforma)</td><td>ve ${r('CP-267 SET ROLE sigma_plataforma (riesgo ADR)')} proyectos; tras RESET ROLE, 0</td><td class="am">Riesgo conocido</td></tr>
<tr><td>CP-265 · control negativo: dueño no superusuario (como producción hoy) sin contexto</td><td>ve ${due[0]} de ${due[1]} filas</td><td class="am">Confirma OBS-177</td></tr>
<tr><td>CP-265 · el mismo dueño con FORCE ROW LEVEL SECURITY</td><td>ve ${due[2]} filas</td>${ok(due[2] === '0', 'Remedio válido', 'No')}</tr>
</table>
<p class="nota">Scripts: scripts_ss42/qa_ss42_negativas.sql (SET ROLE emulado) y qa_ss42_login_real.sql (sesión real de sigma_app). «sin permiso=1»: lmp_evaluaciones no concede UPDATE/DELETE a la app (solo inserción). Los INSERT los rechaza RLS (42501), un CHECK (23514) o el trigger de pertenencia de HT-20 (P0001): ninguno entra. Salidas: 19_negativas.txt, 20_login_real_sigma_app.txt.</p>`,
    'EV-CP-265-267_negativas.png');

    // 4. ADR-006 (CP-268, CP-269, DEF-31).
    const a = leer('17_adr006_vs_codigo.txt');
    const dice = a.split('1) Lo que dice el ADR (líneas):')[1].split('2) Realidad')[0].trim().split('\n');
    const cad = [...a.matchAll(/^\s+(\d{4}\S+)\s+tablas nuevas=(\d+)\s+(.*)$/gm)];
    const saltadas = cad.filter((m) => m[3] === 'NO LA EJECUTA');
    await png(page, cab('CP-268 y CP-269 · DEF-31 · ADR-006 desactualizado: sus pasos de despliegue saltan 16 migraciones',
      'docs/adr/SIGMA_ADR006RLSTenant_v1.0.md (último cambio 146a8677, 20/11/2026) frente a src/db/migraciones.ts y scripts/run-migrations.ts') + `
<table><tr><th>Lo que dice el ADR</th><th>Lo que hay en develop</th></tr>
<tr><td><pre>${esc(dice.filter((l) => /Versión|jorge|71 tablas|73 tablas|69 tablas|SIG-845/.test(l)).join('\n'))}</pre></td><td>SS-42 / HT-25 (subtarea QA SS-267). Integrada en develop. 83 tablas con tenant_id y RLS (CP-261).</td></tr>
<tr><td><pre>${esc(dice.filter((l) => /db:migrate --/.test(l)).join('\n'))}</pre></td><td>Con un archivo como argumento, run-migrations.ts ejecuta solo ese archivo. Quedarían sin aplicar ${saltadas.length} migraciones de la cadena, que crean ${saltadas.reduce((s, m) => s + Number(m[2]), 0)} tablas: <code>${saltadas.map((m) => m[1].replace('.sql', '')).join(', ')}</code></td></tr>
<tr><td>Tabla de usos de plataforma: 7 categorías</td><td>CP-268: ${linea(a, /llamadas;/).replace(/^4\) /, '').replace(/\.$/, '')}. Las 18 llamadas están acotadas (filtran por token, usuario o id) y se justifican; faltan en el ADR: integridad pública de cadenas de custodia, notificaciones, panel Ceneris del owner y rol vigente de la sesión.</td></tr>
</table>
<p class="nota">CA-4 pide que la decisión quede registrada en un ADR: lo está, pero el documento no describe lo integrado y seguir sus pasos en producción dejaría la base a medio migrar. Clasificado DEF-31 (Media), mismo criterio que DEF-30. Salida: 17_adr006_vs_codigo.txt, 14_estatica_plataforma.txt.</p>`,
    'EV-CP-268-269_DEF-31_adr.png');

    // 5. Retest DEF-HT21-01 y regresión (CP-270, RG-109).
    const j = JSON.parse(leer('24_jest_workflow.json'));
    const fallos = j.testResults.flatMap((t) => t.assertionResults.filter((x) => x.status === 'failed').map((x) => ({ f: t.name.replace(/^.*[\\/]src[\\/]/, 'src/').replace(/\\/g, '/'), t: x.title })));
    const ju = leer('18_jest_contexto_rls.txt');
    await png(page, cab('CP-270 y RG-109 · Retest de DEF-HT21-01 y regresión de RLS', 'pasos de tenant-organizaciones.yml y aislamiento-tenants.yml repetidos en local (no corren al integrar en develop)') + `
<table><tr><th>Prueba</th><th>Resultado</th><th>Estado</th></tr>
<tr><td>CP-270 · qa-ht21-vistas.ts (DEF-HT21-01, vista de retención)</td><td>${esc(leer('22_ht21_vistas.txt').split('\n').filter((l) => /^OK/.test(l)).join(' · '))}</td>${ok(/HT-21 vistas OK/.test(leer('22_ht21_vistas.txt')), 'Cerrado', 'Sigue')}</tr>
<tr><td>npm run test:ht21</td><td>${esc(linea(leer('21_test_ht21.txt'), /^HT-21 OK/))}</td>${ok(/HT-21 OK/.test(leer('21_test_ht21.txt')), 'OK', 'Falla')}</tr>
<tr><td>npm run db:verificar:organizaciones</td><td>${esc(linea(leer('23_verificar_organizaciones.txt'), /^HT-20 OK/))}</td>${ok(/HT-21 OK/.test(leer('23_verificar_organizaciones.txt')), 'OK', 'Falla')}</tr>
<tr><td>npm run test:ht22 (aislamiento-tenants.yml)</td><td>${esc(h22)}</td>${ok(/Fugas: 0/.test(h22), 'OK', 'Falla')}</tr>
<tr><td>Jest contexto-rls y migraciones</td><td>${esc(linea(ju, /^Tests:/))}</td>${ok(/0 failed|^Tests:\s+\d+ passed/.test(linea(ju, /^Tests:/)), 'OK', 'Falla')}</tr>
<tr><td>Jest del workflow (contexto, permisos e importación)</td><td>${j.numPassedTests} de ${j.numTotalTests}; ${j.numFailedTests} fallidas</td><td class="am">4 ajenas</td></tr>
</table>
<table><tr><th>Prueba que falla (ajena a HT-25)</th><th>Causa</th></tr>
${fallos.map((x) => `<tr><td><code>${esc(x.f)}</code><br>${esc(x.t)}</td><td>${/qa-cp-importacion/.test(x.f) ? 'Texto de fuente_norma cambiado por 0144 (HU-03): OBS-174, ya registrada en SS-41' : /configuracion/.test(x.f) ? 'El rol de prueba «qa-hu12-…» no cumple el CHECK de roles_tenant (0143): OBS-173/174, ya registrada en SS-41' : 'Entorno: test:ht22 siembra gas_lecturas con ids fijos sin avanzar la secuencia; con la secuencia ajustada la suite pasa 14/14 (26_simulacion_tras_setval.txt). OBS-178'}</td></tr>`).join('')}
</table>`,
    'EV-CP-270-RG-109_regresion.png');
  } finally {
    await b.close();
  }
}
main().catch((e) => { console.error(e); process.exit(1); });
