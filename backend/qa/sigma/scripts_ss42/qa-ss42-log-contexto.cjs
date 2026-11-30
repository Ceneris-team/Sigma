/**
 * SS-42 · HT-25 · CP-264: analiza el registro de PostgreSQL (log_statement=all,
 * log_line_prefix='%m [%p] %u ') de una corrida de la API conectada como sigma_app.
 *
 * Para cada conexión (pid) sigue el último set_config('app.tenant_id', $1)/('role', $2)
 * y clasifica cada sentencia siguiente por el contexto con que corrió.
 *
 * Uso: node qa-ss42-log-contexto.cjs <pg.log> <tenantA> <tenantB> [tablas_tenant.txt]
 */
const fs = require('node:fs');
const [, , archivo, ta, tb, archTablas] = process.argv;
const tablas = archTablas
  ? fs.readFileSync(archTablas, 'utf8').split(/\r?\n/).map((s) => s.trim()).filter(Boolean)
  : [];
const reTabla = tablas.length
  ? new RegExp(`"(${tablas.map((t) => t.replace(/[^a-z0-9_]/g, '')).join('|')})"|\\b(${tablas.join('|')})\\b`)
  : null;

const lineas = fs.readFileSync(archivo, 'utf8').split(/\r?\n/);
const cab = /^(\S+ \S+) UTC \[(\d+)\] (\S*) (LOG|DETAIL|ERROR|STATEMENT):\s+(.*)$/;

// Agrupar en entradas (una sentencia puede ocupar varias líneas).
const entradas = [];
for (const l of lineas) {
  const m = cab.exec(l);
  if (m) entradas.push({ ts: m[1], pid: m[2], usr: m[3], tipo: m[4], txt: m[5] });
  else if (entradas.length) entradas[entradas.length - 1].txt += '\n' + l;
}

const esSetConfig = (t) => /set_config\('app\.tenant_id'/.test(t);
const nombreCtx = (tenant, rol) =>
  rol === 'sigma_plataforma' ? 'plataforma'
    : tenant === ta ? 'tenant A'
    : tenant === tb ? 'tenant B'
    : tenant === '' ? 'sin tenant'
    : `otro (${tenant})`;

const ctxPorPid = new Map();
const tenantsPorPid = new Map();
const cambiosPorPid = new Map();
const r = {
  sentencias_sigma_app: 0, set_config: 0, sin_fijar_antes: 0, sin_fijar_ejemplos: [],
  por_contexto: {}, tabla_tenant_sin_tenant: 0, tabla_tenant_sin_tenant_ejemplos: {},
  set_config_valores: {}, conexiones: 0, conexiones_con_a_y_b: 0, cambios_a_b_en_misma_conexion: 0,
};

for (let i = 0; i < entradas.length; i++) {
  const e = entradas[i];
  if (e.usr !== 'sigma_app' || e.tipo !== 'LOG') continue;
  const m = /^(?:execute [^:]*|statement):\s*([\s\S]*)$/.exec(e.txt);
  if (!m) continue;
  const sqlTxt = m[1].trim();
  if (esSetConfig(sqlTxt)) {
    r.set_config++;
    const det = entradas[i + 1];
    const p = det && det.pid === e.pid && det.tipo === 'DETAIL'
      ? /\$1 = '([^']*)', \$2 = '([^']*)'/i.exec(det.txt) : null;
    const tenant = p ? p[1] : '?';
    const rol = p ? p[2] : '?';
    const nuevo = nombreCtx(tenant, rol);
    const prev = ctxPorPid.get(e.pid);
    if (prev && ((prev === 'tenant A' && nuevo === 'tenant B') || (prev === 'tenant B' && nuevo === 'tenant A')))
      cambiosPorPid.set(e.pid, (cambiosPorPid.get(e.pid) || 0) + 1);
    ctxPorPid.set(e.pid, nuevo);
    r.set_config_valores[nuevo] = (r.set_config_valores[nuevo] || 0) + 1;
    if (!tenantsPorPid.has(e.pid)) tenantsPorPid.set(e.pid, new Set());
    tenantsPorPid.get(e.pid).add(nuevo);
    continue;
  }
  if (!sqlTxt) continue; // sentencia preparada sin texto en esta línea
  if (/^(begin|commit|rollback|savepoint|release|show|set |select (current_setting|pg_|version)|select b\.oid)/i.test(sqlTxt)) continue;
  r.sentencias_sigma_app++;
  const ctx = ctxPorPid.get(e.pid);
  if (!ctx) {
    r.sin_fijar_antes++;
    if (r.sin_fijar_ejemplos.length < 10) r.sin_fijar_ejemplos.push(`[${e.pid}] ${sqlTxt.slice(0, 140)}`);
    continue;
  }
  r.por_contexto[ctx] = (r.por_contexto[ctx] || 0) + 1;
  if (ctx === 'sin tenant' && reTabla) {
    const t = reTabla.exec(sqlTxt);
    if (t) {
      r.tabla_tenant_sin_tenant++;
      const n = t[1] || t[2];
      r.tabla_tenant_sin_tenant_ejemplos[n] = (r.tabla_tenant_sin_tenant_ejemplos[n] || 0) + 1;
    }
  }
}
r.conexiones = tenantsPorPid.size;
for (const s of tenantsPorPid.values()) if (s.has('tenant A') && s.has('tenant B')) r.conexiones_con_a_y_b++;
for (const n of cambiosPorPid.values()) r.cambios_a_b_en_misma_conexion += n;

console.log(JSON.stringify(r, null, 2));
