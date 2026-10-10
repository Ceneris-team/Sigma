/**
 * Comprueba contra el API lo que añade la Fase 1 a la sesión (tareas 4 y 5):
 *
 *   1. `usuarios.permisos_version` corta el retraso de 8 horas — un token con
 *      la versión vieja se rechaza con 401.
 *   2. Un token sin el campo (emitido antes de la Fase 1) se sigue aceptando.
 *   3. `POST /auth/cambiar-programa` reemite el token con el rol del espacio:
 *      el owner puede entrar a cualquiera, los demás solo donde tengan
 *      membresía en `usuario_programa_rol`.
 *
 * Firma los tokens con el JWT_SECRET del .env; no necesita contraseñas. Hace
 * un POST, pero a `cambiar-programa`, que solo emite una cookie: no escribe
 * nada en la base.
 *
 * Uso: node scripts/verificar-auth-fase1.mjs
 */
import * as dotenv from 'dotenv';
import pg from 'pg';
import jwt from 'jsonwebtoken';

dotenv.config({ path: new URL('../.env', import.meta.url).pathname.replace(/^\//, '') });

const API = process.env.PROBE_API ?? 'http://localhost:3001';
const SECRET = process.env.JWT_SECRET;
if (!SECRET) {
  console.error('Falta JWT_SECRET en backend/.env');
  process.exit(1);
}

const resultados = [];
function comprobar(caso, esperado, obtenido, nota = '') {
  const ok = String(esperado) === String(obtenido);
  resultados.push({ caso, esperado, obtenido, ok: ok ? 'OK' : 'FALLA', nota });
}

function firmar(u, extra = {}) {
  return jwt.sign(
    {
      sub: u.id,
      email: u.email,
      rolNombre: u.rol_nombre,
      rolId: u.rol_id,
      permisos: ['*'],
      programaId: u.programa_id ?? null,
      programaCodigo: u.programa_codigo ?? null,
      ...extra,
    },
    SECRET,
    { expiresIn: '10m' },
  );
}

const get = (ruta, token) =>
  fetch(`${API}${ruta}`, { headers: { Authorization: `Bearer ${token}` } });

const post = (ruta, token, cuerpo) =>
  fetch(`${API}${ruta}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(cuerpo),
  });

async function main() {
  const c = new pg.Client({ connectionString: process.env.DATABASE_URL, ssl: false });
  await c.connect();
  const { rows: cv } = await c.query(`
    SELECT u.id, u.email, r.nombre AS rol_nombre, r.id AS rol_id,
           u.programa_id, g.codigo AS programa_codigo, u.permisos_version
      FROM usuarios u
      JOIN roles r ON r.id = u.rol_id
      JOIN programas g ON g.id = u.programa_id
     WHERE u.activo AND g.codigo = 'CV' AND g.es_demo = FALSE
     LIMIT 1`);
  const { rows: ow } = await c.query(`
    SELECT u.id, u.email, r.nombre AS rol_nombre, r.id AS rol_id,
           u.programa_id, NULL::text AS programa_codigo, u.permisos_version
      FROM usuarios u JOIN roles r ON r.id = u.rol_id
     WHERE r.nombre = 'owner' AND u.activo LIMIT 1`);
  await c.end();

  if (!cv[0] || !ow[0]) {
    console.error('Hacen falta un usuario de CV y un owner activos.');
    process.exit(1);
  }
  const usuarioCv = cv[0];
  const owner = ow[0];
  const v = usuarioCv.permisos_version;

  // 1. Versión correcta → pasa.
  comprobar(
    'token con permisos_version correcta',
    200,
    (await get('/auth/me', firmar(usuarioCv, { permisosVersion: v }))).status,
  );

  // 2. Versión vieja → 401. Es el punto de toda la tarea 5.
  comprobar(
    'token con permisos_version vieja',
    401,
    (await get('/auth/me', firmar(usuarioCv, { permisosVersion: v - 1 }))).status,
    'sin esto, los permisos viejos valdrian 8 horas',
  );

  // 3. Token de antes de la Fase 1, sin el campo → se tolera.
  comprobar(
    'token sin permisos_version (anterior a la Fase 1)',
    200,
    (await get('/auth/me', firmar(usuarioCv))).status,
    'para no echar a nadie a media jornada',
  );

  // 4. El owner entra a cualquier espacio.
  const tokenOwner = firmar(owner, { permisosVersion: owner.permisos_version });
  const resOwnerCv = await post('/auth/cambiar-programa', tokenOwner, { codigo: 'CV' });
  comprobar('owner entra a CV', 200, resOwnerCv.status);
  if (resOwnerCv.ok) {
    const cuerpo = await resOwnerCv.json();
    comprobar('owner entra a CV: devuelve el espacio', 'CV', cuerpo.programa?.codigo);
    comprobar('owner entra a CV: devuelve su rol', 'owner', cuerpo.rol?.nombre);
  }

  // 5. Un espacio que no existe.
  comprobar(
    'espacio inexistente',
    404,
    (await post('/auth/cambiar-programa', tokenOwner, { codigo: 'NO-EXISTE' })).status,
  );

  // 6. Un usuario de CV no puede entrar a SM: no tiene membresía ahí.
  const tokenCv = firmar(usuarioCv, { permisosVersion: v });
  comprobar(
    'usuario de CV intenta entrar a SM',
    403,
    (await post('/auth/cambiar-programa', tokenCv, { codigo: 'SM' })).status,
    'no tiene membresia en SM',
  );

  // 7. Pero sí a su propio espacio.
  const resCvCv = await post('/auth/cambiar-programa', tokenCv, { codigo: 'CV' });
  comprobar('usuario de CV entra a CV', 200, resCvCv.status);
  if (resCvCv.ok) {
    const cuerpo = await resCvCv.json();
    comprobar(
      'usuario de CV entra a CV: rol de su membresia',
      usuarioCv.rol_nombre,
      cuerpo.rol?.nombre,
    );
  }

  console.log(`API: ${API}`);
  console.log(`CV: ${usuarioCv.email} · owner: ${owner.email}\n`);
  console.table(resultados);
  const fallan = resultados.filter((r) => r.ok === 'FALLA').length;
  console.log(fallan ? `\n✗ ${fallan} caso(s) fallan.` : '\n✓ Todos los casos pasan.');
  process.exitCode = fallan ? 1 : 0;
}

main();
