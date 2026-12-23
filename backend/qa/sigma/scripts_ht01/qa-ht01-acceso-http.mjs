/**
 * SS-13 / HT-01 · QA ronda 1 · comprobacion por HTTP real contra el API en marcha.
 *
 * No usa dobles: levanta nada, solo llama al API que ya corre (API_BASE) con la
 * sesion real de un administrador del espacio. Comprueba los CA del ticket:
 *   CA-01  las 31 rutas de /monitoreo/analisis-datos dan 403 en un espacio sin el modulo
 *   CA-03  apagar el modulo se aplica a la MISMA sesion sin volver a iniciarla
 *
 * Uso:  node qa-ht01-acceso-http.mjs
 * Salida: JSON por stdout y resumen legible por stderr.
 */
const API = process.env.API_BASE ?? 'http://localhost:3001';
const ESPACIO = process.env.QA_ESPACIO ?? 'MINSUR';
const EMAIL = process.env.QA_EMAIL ?? 'minsur.admin@local.test';
const PASS = process.env.QA_PASS ?? 'MinsurLocal!2026';
const MODULO = 'analisis_datos';
const ID = '00000000-0000-4000-8000-000000000001';

/** Las 31 rutas del controlador, tal como las declara analisis-datos.controller.ts. */
const RUTAS = [
  ['GET', 'detectores'], ['POST', 'detectores'],
  ['PUT', `detectores-inventario/${ID}/desactivar-duplicado`], ['PUT', `detectores/${ID}`],
  ['GET', 'flota'], ['GET', 'resumen'], ['GET', 'serie'], ['GET', 'reporte'],
  ['GET', 'jornadas/agrupadas'], ['GET', 'jornadas'], ['GET', 'seguridad'],
  ['GET', 'alarmas'], ['PUT', 'seguridad'], ['GET', 'asistente/estado'],
  ['POST', 'asistente'], ['POST', 'asistente/chat'], ['POST', 'importar'],
  ['POST', 'revisar-detectores'], ['POST', 'importar-lote'], ['GET', 'estado-gases'],
  ['GET', 'cobertura'], ['DELETE', 'importaciones'], ['GET', 'importaciones/historial'],
  ['GET', `importaciones/${ID}/original`], ['DELETE', `importaciones/${ID}`],
  ['PUT', 'umbrales/O2'], ['GET', 'umbrales/O2/historial'],
  ['GET', 'configuracion/historial'], ['GET', 'configuracion/deriva'],
  ['PUT', 'justificaciones'], ['PUT', 'alarmas/justificaciones'],
];

async function login() {
  const res = await fetch(`${API}/auth/login`, {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email: EMAIL, password: PASS }),
  });
  if (!res.ok) throw new Error(`login ${res.status}`);
  const cookies = (res.headers.getSetCookie?.() ?? []).map((c) => c.split(';')[0]);
  if (!cookies.length) throw new Error('el login no devolvio cookie de sesion');
  return cookies.join('; ');
}

async function pedir(cookie, metodo, ruta) {
  const res = await fetch(`${API}/monitoreo/analisis-datos/${ruta}`, {
    method: metodo, headers: { cookie, 'Content-Type': 'application/json' },
    body: metodo === 'GET' || metodo === 'DELETE' ? undefined : '{}',
  });
  let cuerpo = null;
  try { cuerpo = await res.json(); } catch { /* respuesta vacia */ }
  return { status: res.status, moduloInactivo: cuerpo?.moduloInactivo ?? null,
    moduloNoPermitido: cuerpo?.moduloNoPermitido ?? null, mensaje: cuerpo?.message ?? null };
}

async function cambiarModulo(cookie, activo) {
  const res = await fetch(`${API}/configuracion-espacio/${ESPACIO}/modulos/${MODULO}`, {
    method: 'PATCH', headers: { cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify({ activo }),
  });
  return res.status;
}

async function navegacion(cookie) {
  const res = await fetch(`${API}/configuracion-espacio/${ESPACIO}/navegacion`, { headers: { cookie } });
  const c = res.ok ? await res.json() : null;
  return { status: res.status, codigo: c?.codigo ?? null,
    modulosActivos: c?.modulosActivos ?? null, modulos: (c?.modulos ?? []).map((m) => m.clave) };
}

async function barrido(cookie) {
  const filas = [];
  for (const [metodo, ruta] of RUTAS) filas.push({ metodo, ruta, ...(await pedir(cookie, metodo, ruta)) });
  return filas;
}

const informe = { espacio: ESPACIO, api: API, cuando: new Date().toISOString(), fases: {} };
const cookie = await login();
informe.fases.sesion = { login: 'ok', usuario: EMAIL };

informe.fases.navegacionConModulo = await navegacion(cookie);
informe.fases.conModulo = await barrido(cookie);

informe.fases.apagar = { patch: await cambiarModulo(cookie, false) };
informe.fases.navegacionSinModulo = await navegacion(cookie);
informe.fases.sinModulo = await barrido(cookie);

informe.fases.encender = { patch: await cambiarModulo(cookie, true) };
informe.fases.trasEncender = await pedir(cookie, 'GET', 'resumen');

const conM = informe.fases.conModulo;
const sinM = informe.fases.sinModulo;
informe.resumen = {
  rutas: RUTAS.length,
  conModulo403: conM.filter((f) => f.status === 403).length,
  conModuloBloqueadasPorModulo: conM.filter((f) => f.moduloInactivo).length,
  sinModulo403: sinM.filter((f) => f.status === 403).length,
  sinModuloConMarcaModuloInactivo: sinM.filter((f) => f.moduloInactivo).length,
  sinModuloQueNoDieron403: sinM.filter((f) => f.status !== 403).map((f) => `${f.metodo} ${f.ruta} -> ${f.status}`),
  trasEncenderStatus: informe.fases.trasEncender.status,
};
process.stdout.write(JSON.stringify(informe, null, 1));
console.error('\n== HT-01 acceso por HTTP ==');
console.error(JSON.stringify(informe.resumen, null, 1));
