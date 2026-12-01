#!/usr/bin/env node
// HT-10 / SS-26: lectura de versiones; nunca modifica AWS ni proveedores.
import { pathToFileURL } from 'node:url';

function pares(texto) {
  let datos;
  try {
    datos = JSON.parse(texto);
  } catch {
    throw new Error('Formato de secreto inválido.');
  }
  if (!datos || typeof datos !== 'object' || Array.isArray(datos))
    throw new Error('Formato de secreto inválido.');
  return datos;
}
const texto = (datos, clave) =>
  typeof datos[clave] === 'string' ? datos[clave] : '';
function passwordPostgres(datos, clave) {
  try {
    const url = new URL(texto(datos, clave));
    if (
      !['postgres:', 'postgresql:'].includes(url.protocol) ||
      !url.username ||
      !url.password
    )
      return '';
    return decodeURIComponent(url.password);
  } catch {
    return '';
  }
}

/** Compara credenciales, no URLs completas: cambiar solo el host no es rotarlas. */
export function compararVersiones(actual, anterior) {
  const filas = [];
  const agregar = (
    credencial,
    nueva,
    vieja,
    obligatoria = true,
    valida = true,
  ) => {
    let estado;
    if (!nueva && !vieja && !obligatoria) estado = 'NO_CONFIGURADA';
    else if (!nueva.trim()) estado = 'FALTA_CREDENCIAL_VIGENTE';
    else if (!vieja) estado = 'SIN_BASE_COMPARABLE';
    else if (!valida) estado = 'CONFIGURACION_INVALIDA';
    else estado = nueva !== vieja ? 'CAMBIO_EN_GESTOR' : 'SIN_CAMBIO';
    filas.push({ credencial, estado });
  };
  agregar(
    'JWT_SECRET',
    texto(actual, 'JWT_SECRET'),
    texto(anterior, 'JWT_SECRET'),
    true,
    texto(actual, 'JWT_SECRET').trim().length >= 32,
  );
  for (const clave of ['DATABASE_URL', 'CENERIS_DB_URL']) {
    agregar(
      clave,
      passwordPostgres(actual, clave),
      passwordPostgres(anterior, clave),
    );
  }
  agregar(
    'SMTP_PASS',
    texto(actual, 'SMTP_PASS'),
    texto(anterior, 'SMTP_PASS'),
    false,
    Boolean(texto(actual, 'SMTP_USER').trim()),
  );
  // Un usuario SMTP sin contraseña también es una configuración incompleta.
  if (texto(actual, 'SMTP_USER') && !texto(actual, 'SMTP_PASS'))
    filas.find((f) => f.credencial === 'SMTP_PASS').estado =
      'CONFIGURACION_INVALIDA';
  agregar(
    'RRHH_SYNC_API_KEY',
    texto(actual, 'RRHH_SYNC_API_KEY'),
    texto(anterior, 'RRHH_SYNC_API_KEY'),
    false,
  );
  return filas;
}

/** El entorno selecciona un identificador distinto; no hay caída a .env local. */
export async function verificarRotacion(args, env, leer) {
  const entorno = args[0];
  const capturar = args.length === 2 && args[1] === '--capturar-base';
  const versionBase =
    args.length === 3 && args[1] === '--comparar-con' ? args[2] : '';
  if (
    !['staging', 'production'].includes(entorno) ||
    (!capturar && !/^[a-zA-Z0-9-]{32,64}$/.test(versionBase))
  ) {
    throw new Error(
      'Uso: node scripts/verificar-rotacion-secretos.mjs staging|production --capturar-base | --comparar-con <VersionId>',
    );
  }
  const secretId =
    env[
      entorno === 'staging'
        ? 'AWS_SECRET_ID_STAGING'
        : 'AWS_SECRET_ID_PRODUCTION'
    ]?.trim();
  if (!secretId)
    throw new Error(
      'Configura AWS_SECRET_ID_STAGING o AWS_SECRET_ID_PRODUCTION para el entorno elegido.',
    );
  if (
    env.AWS_SECRET_ID_STAGING?.trim() === env.AWS_SECRET_ID_PRODUCTION?.trim()
  )
    throw new Error('Staging y producción deben usar secretos distintos.');
  const actual = await leer({ SecretId: secretId, VersionStage: 'AWSCURRENT' });
  if (!actual.VersionId || !actual.SecretString)
    throw new Error('El gestor no devolvió una versión de texto.');
  const fecha = new Date().toISOString();
  if (capturar)
    return {
      codigo: 0,
      informe: {
        ticket: 'SS-26',
        entorno,
        fecha,
        versionBase: actual.VersionId,
        estado: 'BASE_CAPTURADA',
      },
    };
  if (actual.VersionId === versionBase)
    throw new Error(
      'La versión vigente coincide con la base: no se ha publicado una versión nueva.',
    );
  const anterior = await leer({ SecretId: secretId, VersionId: versionBase });
  if (anterior.VersionId !== versionBase || !anterior.SecretString)
    throw new Error('No se pudo leer la versión base indicada.');
  const credenciales = compararVersiones(
    pares(actual.SecretString),
    pares(anterior.SecretString),
  );
  const cambiosVerificados = credenciales.every((f) =>
    ['CAMBIO_EN_GESTOR', 'NO_CONFIGURADA'].includes(f.estado),
  );
  return {
    codigo: cambiosVerificados ? 0 : 1,
    informe: {
      ticket: 'SS-26',
      entorno,
      fecha,
      versionBase,
      versionActual: actual.VersionId,
      estado: cambiosVerificados
        ? 'CAMBIOS_EN_GESTOR_VERIFICADOS'
        : 'CAMBIOS_INCOMPLETOS',
      credenciales,
      revocacionEnProveedores: 'PENDIENTE_DE_VERIFICAR',
      continuidadServicios: 'PENDIENTE_DE_VERIFICAR',
      nota: 'Cambiar valores en el gestor no demuestra su rotación en los proveedores ni su recarga en el servicio.',
    },
  };
}

if (
  process.argv[1] &&
  import.meta.url === pathToFileURL(process.argv[1]).href
) {
  let cliente;
  try {
    const resultado = await verificarRotacion(
      process.argv.slice(2),
      process.env,
      async (parametros) => {
        const { SecretsManagerClient, GetSecretValueCommand } =
          await import('@aws-sdk/client-secrets-manager');
        cliente ??= new SecretsManagerClient({
          region: process.env.AWS_REGION?.trim() || 'us-east-1',
        });
        return cliente.send(new GetSecretValueCommand(parametros));
      },
    );
    console.log(JSON.stringify(resultado.informe, null, 2));
    process.exitCode = resultado.codigo;
  } catch {
    // Ni SyntaxError de JSON ni mensajes del proveedor: pueden contener valores.
    console.error(
      'No se pudo verificar la rotación. Revisa el entorno (staging|production), AWS_SECRET_ID_STAGING/AWS_SECRET_ID_PRODUCTION, los permisos GetSecretValue y --capturar-base o --comparar-con <VersionId>. No se registraron valores.',
    );
    process.exitCode = 2;
  } finally {
    cliente?.destroy();
  }
}
