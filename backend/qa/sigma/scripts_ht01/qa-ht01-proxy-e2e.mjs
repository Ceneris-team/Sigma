/**
 * SS-13 / HT-01 · QA ronda 1 · la PAGINA, por HTTP real contra el Next en marcha.
 *
 * Comprueba CA-03: el frontend aplica la validacion y usa los flags por tenant.
 * No usa dobles de fetch: la web (WEB) habla con el API real (API) y el modulo se
 * enciende y apaga por el endpoint del panel, como lo haria un administrador.
 */
const WEB = process.env.WEB_BASE ?? 'http://localhost:3000';
const API = process.env.API_BASE ?? 'http://localhost:3001';
const ESPACIO = process.env.QA_ESPACIO ?? 'MINSUR';
const EMAIL = process.env.QA_EMAIL ?? 'minsur.admin@local.test';
const PASS = process.env.QA_PASS ?? 'MinsurLocal!2026';
const MODULO = 'analisis_datos';

const RUTAS_GASES = [
  `/espacios/${ESPACIO}/analisis-datos`,
  `/espacios/${ESPACIO}/analisis-datos/importar`,
  `/espacios/${ESPACIO}/analisis-datos/jornadas`,
  `/espacios/${ESPACIO}/analisis-datos/flota`,
  `/espacios/${ESPACIO}/analisis-datos/detectores`,
  `/espacios/${ESPACIO}/analisis-datos/configuracion`,
  `/espacios/${ESPACIO}/analisis-datos/reportes`,
];

async function login() {
  const res = await fetch(`${API}/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: EMAIL, password: PASS }),
  });
  if (!res.ok) throw new Error(`login ${res.status}`);
  return (res.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]).join('; ');
}

/** Abre la ruta en la web sin seguir redirecciones; devuelve lo que decidio el proxy. */
async function abrir(cookie, ruta) {
  const res = await fetch(`${WEB}${ruta}`, { headers: { cookie }, redirect: 'manual' });
  const html = res.status < 400 || res.status === 404 ? (await res.text()).slice(0, 4000) : '';
  return {
    ruta, status: res.status,
    ubicacion: res.headers.get('location'),
    noDisponible: /modulo-no-disponible|m[oó]dulo no disponible|no est[aá] disponible/i.test(html),
    es404: /404|no encontrada|no encontrado/i.test(html),
    tituloGases: /An[aá]lisis de datos|Concentraciones y alarmas/i.test(html),
  };
}

async function cambiarModulo(cookie, activo) {
  const res = await fetch(`${API}/configuracion-espacio/${ESPACIO}/modulos/${MODULO}`, {
    method: 'PATCH', headers: { cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ activo }),
  });
  return res.status;
}

const informe = { web: WEB, api: API, espacio: ESPACIO, cuando: new Date().toISOString(), fases: {} };
const cookie = await login();

informe.fases.conModulo = [];
for (const r of RUTAS_GASES) informe.fases.conModulo.push(await abrir(cookie, r));

// CP-187: el codigo del espacio en minusculas tiene que resolverse igual.
informe.fases.codigoMinusculas = await abrir(cookie, `/espacios/${ESPACIO.toLowerCase()}/analisis-datos`);

// CP-184: se apaga el modulo y se vuelve a navegar con LA MISMA sesion.
informe.fases.apagar = await cambiarModulo(cookie, false);
informe.fases.sinModulo = [];
for (const r of RUTAS_GASES) informe.fases.sinModulo.push(await abrir(cookie, r));

// CP-188: un modulo que no es gases no se endurecio de mas.
informe.fases.otroModuloSinGases = await abrir(cookie, `/espacios/${ESPACIO}/inicio`);

informe.fases.encender = await cambiarModulo(cookie, true);
informe.fases.trasEncender = await abrir(cookie, RUTAS_GASES[0]);

// CP-186: el API no responde -> el proxy no puede abrir gases.
informe.fases.sinBackend = { nota: 'se mide aparte, apagando el API' };

informe.resumen = {
  conModuloAbiertas: informe.fases.conModulo.filter((f) => f.status === 200 && !f.noDisponible).length,
  conModuloTotal: RUTAS_GASES.length,
  sinModuloBloqueadas: informe.fases.sinModulo.filter((f) => f.noDisponible || f.status === 404).length,
  sinModuloTotal: RUTAS_GASES.length,
  sinModuloQueSiguenAbriendo: informe.fases.sinModulo
    .filter((f) => !(f.noDisponible || f.status === 404)).map((f) => `${f.ruta} -> ${f.status}`),
  codigoMinusculas: informe.fases.codigoMinusculas.status,
  inicioSigueAbriendo: informe.fases.otroModuloSinGases.status,
  trasEncender: informe.fases.trasEncender.status,
};
process.stdout.write(JSON.stringify(informe, null, 1));
console.error('\n== HT-01 proxy / pantalla ==');
console.error(JSON.stringify(informe.resumen, null, 1));
