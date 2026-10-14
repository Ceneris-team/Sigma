/**
 * Cuentas de prueba para las rafagas de login de la prueba de estres (k6).
 *
 * Con una sola cuenta, los 50 logins simultaneos actualizan la misma fila de
 * `usuarios` (ultimo acceso, intentos fallidos) y se esperan entre si: la rafaga
 * mide esa espera y no un cambio de guardia real. Este script crea N cuentas
 * (qa.estres01 ... qa.estresNN) por la API, como lo haria un administrador, y
 * las borra al terminar.
 *
 *   npm run qa:cuentas-estres -- --base=http://localhost:3005 --cantidad=50
 *   npm run qa:cuentas-estres -- --base=https://sigma.ceneris.com/api --si-no-es-local --cantidad=50
 *   npm run qa:cuentas-estres -- --base=... --borrar          (las da de baja)
 *
 * Opciones: --programa=MINSUR (dueño de las cuentas), --rol=supervisor,
 * --patron=qa.estres{nn}@sigma.test.
 *
 * Entorno: QA_EMAIL y QA_PASSWORD (owner o administrador del programa, quien
 * crea las cuentas) y QA_PASSWORD_CUENTAS (la contraseña que tendran todas; al
 * menos 8 caracteres). La misma QA_PASSWORD_CUENTAS es la que usa k6.
 */
const arg = (n, def) => {
  const p = process.argv.slice(2).find((a) => a.startsWith(`--${n}=`));
  return p ? p.slice(n.length + 3) : def;
};
const base = arg('base', 'http://localhost:3005').replace(/\/$/, '');
const cantidad = Number(arg('cantidad', '50'));
const programa = arg('programa', 'MINSUR');
const rol = arg('rol', 'supervisor');
const patron = arg('patron', 'qa.estres{nn}@sigma.test');
const borrar = process.argv.includes('--borrar');
const host = new URL(base).hostname;
const esLocal = ['localhost', '127.0.0.1', '::1'].includes(host);

const salir = (msg) => {
  console.error(`\n  ${msg}\n`);
  process.exit(2);
};
if (!esLocal && !process.argv.includes('--si-no-es-local')) {
  salir(`${base} no es local. Para crear o borrar cuentas ahi, repite con --si-no-es-local.`);
}
if (!/\{nn?\}/.test(patron)) salir('--patron debe llevar {n} o {nn}, p. ej. qa.estres{nn}@sigma.test');
if (!process.env.QA_EMAIL || !process.env.QA_PASSWORD) salir('Faltan QA_EMAIL y QA_PASSWORD (quien crea las cuentas).');
const clave = process.env.QA_PASSWORD_CUENTAS;
if (!borrar && (!clave || clave.length < 8)) salir('Falta QA_PASSWORD_CUENTAS (al menos 8 caracteres).');
if (!Number.isInteger(cantidad) || cantidad < 1 || cantidad > 200) salir('--cantidad debe ser un entero entre 1 y 200.');

const email = (n) => patron.replace('{nn}', String(n).padStart(2, '0')).replace('{n}', String(n)).toLowerCase();
// El mismo patron como expresion, para reconocer las cuentas al borrarlas sin
// tocar ninguna otra del programa.
const esDelPatron = new RegExp(
  `^${patron
    .toLowerCase()
    .replace(/[.*+?^$()|[\]\\]/g, '\\$&')
    .replace(/\{nn?\}/, '\\d+')}$`,
);

async function iniciarSesion() {
  const r = await fetch(`${base}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ email: process.env.QA_EMAIL, password: process.env.QA_PASSWORD }),
  });
  if (!r.ok) salir(`No se pudo iniciar sesion como ${process.env.QA_EMAIL} (${r.status}).`);
  return r.headers
    .getSetCookie()
    .map((c) => c.split(';')[0])
    .join('; ');
}

const cookie = await iniciarSesion();
const cabeceras = { cookie, 'X-Programa': programa, 'content-type': 'application/json' };
const api = (ruta, init = {}) => fetch(`${base}${ruta}`, { ...init, headers: cabeceras });
const cuerpo = async (r) => {
  const t = await r.text();
  try {
    return JSON.parse(t)?.message ?? t;
  } catch {
    return t;
  }
};

console.log(`\nCuentas de estres · ${base} · programa ${programa}\n`);

if (borrar) {
  const r = await api(`/usuarios?programa=${encodeURIComponent(programa)}`);
  if (!r.ok) salir(`No se pudo listar los usuarios de ${programa} (${r.status}): ${await cuerpo(r)}`);
  const lista = (await r.json()).filter((u) => esDelPatron.test(String(u.email).toLowerCase()));
  if (!lista.length) console.log('  No hay cuentas del patron que borrar.');
  let borradas = 0;
  for (const u of lista) {
    const d = await api(`/usuarios/${u.id}`, { method: 'DELETE' });
    if (d.ok) borradas++;
    else console.log(`  ✗ ${u.email}: ${d.status} ${await cuerpo(d)}`);
  }
  console.log(`  ${borradas} de ${lista.length} cuentas dadas de baja.\n`);
  process.exit(borradas === lista.length ? 0 : 1);
}

let creadas = 0;
let existian = 0;
const fallidas = [];
for (let n = 1; n <= cantidad; n++) {
  const r = await api('/usuarios', {
    method: 'POST',
    body: JSON.stringify({
      nombres: 'QA Estres',
      apellidos: `Cuenta ${String(n).padStart(2, '0')}`,
      email: email(n),
      contrasena: clave,
      rol,
      programa,
    }),
  });
  if (r.ok) creadas++;
  else if (r.status === 409) existian++;
  else fallidas.push(`${email(n)}: ${r.status} ${await cuerpo(r)}`);
}
console.log(`  ${creadas} creadas · ${existian} ya existian · ${fallidas.length} con error`);
for (const f of fallidas) console.log(`  ✗ ${f}`);
if (existian) {
  console.log('  Las que ya existian conservan su contraseña: si no es QA_PASSWORD_CUENTAS, k6 lo detecta antes de empezar.');
}
console.log(
  `\n  Para la prueba:  npm run test:estres:k6 -- --base=${base}${esLocal ? '' : ' --si-no-es-local'} --programa=${programa} --cuentas=${cantidad}` +
    (patron === 'qa.estres{nn}@sigma.test' ? '' : ` --patron=${patron}`) +
    `\n  Al terminar:     npm run qa:cuentas-estres -- --base=${base}${esLocal ? '' : ' --si-no-es-local'} --programa=${programa} --borrar\n`,
);
process.exit(fallidas.length ? 1 : 0);
