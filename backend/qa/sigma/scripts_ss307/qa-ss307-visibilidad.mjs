/**
 * QA SS-307 · CP-616 y riesgo 3 · visibilidad del módulo para el monitorista
 * en los tres estados posibles del espacio: sin fila de visibilidad, con la
 * fila en visible=true y con la fila en visible=false.
 */
import { execFileSync } from 'node:child_process';

const API = 'http://127.0.0.1:3001';
const PASS = 'MinsurLocal!2026';
const sql = (q) => execFileSync('docker', ['exec', 'sigma-qa-pg', 'psql', '-U', 'postgres',
  '-d', 'sigma_local', '-tAc', q], { encoding: 'utf8' }).trim();

const ROL = "(SELECT id FROM roles WHERE nombre='monitorista')";
const PROG = "(SELECT id FROM programas WHERE codigo='MINSUR')";

async function navegacion() {
  const r = await fetch(`${API}/auth/login`, {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: 'minsur.monitorista@local.test', password: PASS }),
  });
  const cookies = (r.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).join('; ');
  const n = await fetch(`${API}/configuracion-espacio/MINSUR/navegacion`, { headers: { cookie: cookies } });
  const cuerpo = await n.json();
  const modulos = (cuerpo.modulos ?? cuerpo.visibles ?? cuerpo ?? [])
    .map?.((m) => m.clave ?? m.moduloClave ?? m) ?? cuerpo;
  return { estado: n.status, modulos };
}

const paso = async (etiqueta, preparar) => {
  if (preparar) sql(preparar);
  const r = await navegacion();
  console.log(`${etiqueta}: HTTP ${r.estado} · módulos ${JSON.stringify(r.modulos)}`);
  return r;
};

console.log('CP-616 · visibilidad de «analisis_datos» para el rol monitorista en MINSUR\n');
const sinFila = await paso('1) sin fila de visibilidad (como está hoy el espacio)',
  `DELETE FROM programa_rol_modulos WHERE programa_id=${PROG} AND rol_id=${ROL}`);
const visible = await paso('2) con la fila en visible = TRUE',
  `INSERT INTO programa_rol_modulos (programa_id, rol_id, modulo_clave, visible) VALUES (${PROG}, ${ROL}, 'analisis_datos', TRUE) ON CONFLICT (programa_id, rol_id, modulo_clave) DO UPDATE SET visible = TRUE`);
const oculto = await paso('3) con la fila en visible = FALSE (el espacio lo oculta a propósito)',
  `UPDATE programa_rol_modulos SET visible = FALSE WHERE programa_id=${PROG} AND rol_id=${ROL} AND modulo_clave='analisis_datos'`);
// se deja el espacio como estaba
sql(`DELETE FROM programa_rol_modulos WHERE programa_id=${PROG} AND rol_id=${ROL}`);
console.log('\nEstado del espacio restaurado (sin fila para monitorista).');

const tiene = (r) => JSON.stringify(r.modulos).includes('analisis_datos');
console.log(`\nResultado: sin fila ${tiene(sinFila) ? 'VE' : 'no ve'} el módulo · visible=TRUE ${tiene(visible) ? 'VE' : 'no ve'} · visible=FALSE ${tiene(oculto) ? 'VE (riesgo 3)' : 'no ve'}`);
