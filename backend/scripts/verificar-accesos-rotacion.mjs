import { pathToFileURL } from 'node:url';

const FAMILIAS = ['jwt', 'postgres', 'ceneris', 'smtp', 'emos-retirado'];
const ACEPTADA = 'ACEPTADA';
const RECHAZADA = 'RECHAZADA';
const INCONCLUSA = 'INCONCLUSA';

function configuracion(args, env) {
  const [entorno, familia] = args;
  if (args.length !== 2 || !['staging', 'production'].includes(entorno) || !FAMILIAS.includes(familia))
    throw Error('CONFIGURACION_INVALIDA');
  const prefijo = `SS26_${entorno.toUpperCase()}_`;
  const obtener = clave => {
    const valor = env[prefijo + clave];
    if (typeof valor !== 'string' || !valor.trim()) throw Error('CONFIGURACION_INCOMPLETA');
    return valor;
  };
  return { entorno, familia, obtener };
}

function urlPostgres(valor) {
  const u = new URL(valor);
  if (!['postgres:', 'postgresql:'].includes(u.protocol) || !u.username || !u.password)
    throw Error('CONFIGURACION_INVALIDA');
  return u;
}

function jwtVigente(token, ahora) {
  const partes = token.split('.');
  if (partes.length !== 3) return false;
  try {
    const p = JSON.parse(Buffer.from(partes[1], 'base64url').toString());
    return typeof p.exp === 'number' && p.exp > ahora / 1000;
  } catch { return false; }
}

async function resultado(probar, esRechazo) {
  try { return await probar() ? ACEPTADA : INCONCLUSA; }
  catch (e) { return esRechazo(e) ? RECHAZADA : INCONCLUSA; }
}

/** Pruebas de autenticación de solo lectura. Nunca modifica ni rota credenciales. */
export async function verificarAccesos(args, env, adaptadores = {}, ahora = Date.now()) {
  const { entorno, familia, obtener } = configuracion(args, env);
  let nueva = 'NO_APLICA', anterior;
  if (['postgres', 'ceneris', 'emos-retirado'].includes(familia)) {
    const clave = familia === 'postgres' ? 'POSTGRES' : familia === 'ceneris' ? 'CENERIS' : 'EMOS';
    const vieja = obtener(`${clave}_ANTERIOR`);
    const uAnterior = urlPostgres(vieja);
    const probar = adaptadores.postgres ?? probarPostgres;
    // 28P01 es rechazo de contraseña; red, HBA, permisos y base ausente no lo son.
    const rechazada = e => e?.code === '28P01';
    if (familia !== 'emos-retirado') {
      const actual = obtener(`${clave}_ACTUAL`), uActual = urlPostgres(actual);
      if (actual === vieja || uAnterior.hostname !== uActual.hostname || uAnterior.port !== uActual.port || uAnterior.pathname !== uActual.pathname)
        throw Error('CONFIGURACION_NO_COMPARABLE');
      nueva = await resultado(() => probar(actual), rechazada);
    }
    anterior = await resultado(() => probar(vieja), rechazada);
  } else if (familia === 'jwt') {
    const actual = obtener('JWT_ACTUAL'), vieja = obtener('JWT_ANTERIOR');
    // Un token expirado no acredita rechazo por rotación.
    if (actual === vieja || !jwtVigente(actual, ahora) || !jwtVigente(vieja, ahora))
      throw Error('TOKENS_NO_COMPARABLES');
    const endpoint = new URL(obtener('JWT_ENDPOINT'));
    if (endpoint.protocol !== 'https:' && !(endpoint.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(endpoint.hostname)))
      throw Error('ENDPOINT_INSEGURO');
    if (endpoint.username || endpoint.password || endpoint.search || endpoint.hash) throw Error('ENDPOINT_INVALIDO');
    const peticion = adaptadores.jwt ?? probarJwt;
    const revisar = async token => {
      try {
        const estado = await peticion(endpoint.href, token);
        return estado === 200 ? ACEPTADA : estado === 401 ? RECHAZADA : INCONCLUSA;
      } catch { return INCONCLUSA; }
    };
    nueva = await revisar(actual);
    anterior = await revisar(vieja);
  } else {
    const host = obtener('SMTP_HOST'), puerto = Number(obtener('SMTP_PORT'));
    if (!Number.isInteger(puerto) || puerto < 1 || puerto > 65535) throw Error('CONFIGURACION_INVALIDA');
    const actual = { user: obtener('SMTP_USER_ACTUAL'), pass: obtener('SMTP_PASS_ACTUAL') };
    const vieja = { user: obtener('SMTP_USER_ANTERIOR'), pass: obtener('SMTP_PASS_ANTERIOR') };
    if (actual.user === vieja.user && actual.pass === vieja.pass) throw Error('CONFIGURACION_NO_COMPARABLE');
    const probar = adaptadores.smtp ?? probarSmtp;
    const rechazo = e => e?.code === 'EAUTH' && e.responseCode === 535;
    nueva = await resultado(() => probar(host, puerto, actual), rechazo);
    anterior = await resultado(() => probar(host, puerto, vieja), rechazo);
  }
  const comprobado = anterior === RECHAZADA && (nueva === ACEPTADA || familia === 'emos-retirado');
  return {
    codigo: comprobado ? 0 : 1,
    informe: {
      ticket: 'SS-26', entorno, familia, fecha: new Date(ahora).toISOString(),
      accesoNuevo: nueva, accesoAnterior: anterior,
      estado: comprobado ? 'ACCESO_Y_RECHAZO_VERIFICADOS' : 'VERIFICACION_INCOMPLETA',
      alcance: 'Solo autenticación; no acredita despliegue, entrega de correos, revisión de PR ni aceptación de QA.',
      continuidadFuncional: 'PENDIENTE_DE_VERIFICAR',
    },
  };
}

async function probarPostgres(url) {
  const { default: postgres } = await import('postgres');
  const cx = postgres(url, { max: 1, connect_timeout: 8, onnotice: () => {} });
  try { await cx`SELECT 1`; return true; }
  finally { await cx.end({ timeout: 1 }); }
}
async function probarJwt(url, token) {
  // No seguir redirecciones ni emitir el cuerpo del perfil o el token.
  const r = await fetch(url, { headers: { Authorization: `Bearer ${token}` }, redirect: 'error', signal: AbortSignal.timeout(10000) });
  await r.body?.cancel();
  return r.status;
}
async function probarSmtp(host, port, auth) {
  const { default: nodemailer } = await import('nodemailer');
  const t = nodemailer.createTransport({ host, port, secure: port === 465, requireTLS: true, auth, connectionTimeout: 8000, greetingTimeout: 8000, socketTimeout: 10000 });
  try { await t.verify(); return true; }
  finally { t.close(); }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    const r = await verificarAccesos(process.argv.slice(2), process.env);
    console.log(JSON.stringify(r.informe, null, 2));
    process.exitCode = r.codigo;
  } catch {
    console.error('No se pudo verificar. Uso: node scripts/verificar-accesos-rotacion.mjs staging|production jwt|postgres|ceneris|smtp|emos-retirado. Configura las variables SS26_<ENTORNO> indicadas en la documentación. No se registraron valores.');
    process.exitCode = 2;
  }
}
