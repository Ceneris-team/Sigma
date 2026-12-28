/**
 * QA SS-307 · CP-626 · riesgo 1: con el módulo de gases visible, la pantalla
 * de Inicio del monitorista monta PanoramaGases, que lee GET /flota. Ese
 * endpoint NO recibió el permiso de consulta. Se comprueba qué ve el rol.
 */
import { execFileSync } from 'node:child_process';
const API = 'http://127.0.0.1:3001';
const PASS = 'MinsurLocal!2026';
const sql = (q) => execFileSync('docker', ['exec', 'sigma-qa-pg', 'psql', '-U', 'postgres',
  '-d', 'sigma_local', '-tAc', q], { encoding: 'utf8' }).trim();
const ROL = "(SELECT id FROM roles WHERE nombre='monitorista')";
const PROG = "(SELECT id FROM programas WHERE codigo='MINSUR')";

const entrar = async (email) => {
  const r = await fetch(`${API}/auth/login`, { method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email, password: PASS }) });
  return (r.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).join('; ');
};
const get = async (cookie, ruta) => {
  const r = await fetch(`${API}${ruta}`, { headers: { cookie } });
  return { estado: r.status, cuerpo: await r.text() };
};

// Inicio solo aparece si el espacio lo hace visible para el rol.
sql(`INSERT INTO programa_rol_modulos (programa_id, rol_id, modulo_clave, visible)
     VALUES (${PROG}, ${ROL}, 'inicio', TRUE), (${PROG}, ${ROL}, 'analisis_datos', TRUE)
     ON CONFLICT (programa_id, rol_id, modulo_clave) DO UPDATE SET visible = TRUE`);

const cookie = await entrar('minsur.monitorista@local.test');
const nav = await get(cookie, '/configuracion-espacio/MINSUR/navegacion');
console.log('navegación del monitorista:', nav.cuerpo.slice(0, 300));
const flota = await get(cookie, '/monitoreo/analisis-datos/flota?desde=2026-12-22&hasta=2026-12-22');
const resumen = await get(cookie, '/monitoreo/analisis-datos/resumen');
console.log(`\nGET /flota (lo pide PanoramaGases en Inicio) → HTTP ${flota.estado}`);
console.log(`GET /resumen (lo pide también PanoramaGases)  → HTTP ${resumen.estado}`);
console.log(flota.estado === 403
  ? '\n⚠ Con Inicio visible, la tarjeta de gases del Inicio del monitorista se queda sin datos de flota.'
  : '\n✓ PanoramaGases puede cargar sus dos consultas.');

sql(`DELETE FROM programa_rol_modulos WHERE programa_id=${PROG} AND rol_id=${ROL}`);
console.log('Espacio restaurado (sin filas de visibilidad para monitorista).');
