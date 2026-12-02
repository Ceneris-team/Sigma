#!/usr/bin/env node
/**
 * Ejecuta un comando con los secretos de AWS Secrets Manager en su entorno
 * (HT-16-T02). Sirve para los scripts que corren en el servidor (migraciones,
 * verificaciones, cargas) y que leen las credenciales con dotenv: el `.env` del
 * servidor ya no las tiene, así que se las pasamos por el entorno. dotenv no
 * pisa una variable ya definida, de modo que el secreto gana.
 *
 *   AWS_SECRET_ID=sigma/prod/backend AWS_PROFILE=sigma-secrets \
 *     node scripts/con-secretos.mjs -- npm run db:migrate
 *
 * Misma regla que config/cargar-secretos.ts: sin AWS_SECRET_ID corre el
 * comando tal cual (manda el `.env`); si el secreto no se puede leer, no corre
 * nada. Nunca imprime valores, solo los nombres de las claves.
 */
import { spawn } from 'node:child_process';
import {
  GetSecretValueCommand,
  SecretsManagerClient,
} from '@aws-sdk/client-secrets-manager';

const separador = process.argv.indexOf('--');
const comando =
  separador >= 0 ? process.argv.slice(separador + 1) : process.argv.slice(2);
if (!comando.length) {
  console.error('Uso: node scripts/con-secretos.mjs -- <comando> [argumentos]');
  process.exit(2);
}

const entorno = { ...process.env };
const secretId = entorno.AWS_SECRET_ID?.trim();

if (secretId) {
  try {
    const cliente = new SecretsManagerClient({
      region: entorno.AWS_REGION?.trim() || 'us-east-1',
    });
    const { SecretString } = await cliente.send(
      new GetSecretValueCommand({ SecretId: secretId }),
    );
    const datos = JSON.parse(SecretString ?? '');
    if (!datos || typeof datos !== 'object' || Array.isArray(datos))
      throw new Error('no es un JSON de pares clave/valor');
    for (const [clave, valor] of Object.entries(datos)) {
      if (valor === null || typeof valor === 'object')
        throw new Error(`la clave "${clave}" no es un texto`);
      entorno[clave] = String(valor);
    }
    console.error(
      `[con-secretos] ${Object.keys(datos).length} claves de "${secretId}": ${Object.keys(datos).join(', ')}`,
    );
  } catch {
    console.error(
      '[con-secretos] No se pudo cargar el secreto. Revisa el acceso al gestor y el formato JSON de las claves. No se ejecutó el comando.',
    );
    process.exit(1);
  }
} else {
  console.error('[con-secretos] Sin AWS_SECRET_ID: se usa el .env tal cual.');
}

const hijo = spawn(comando[0], comando.slice(1), {
  env: entorno,
  stdio: 'inherit',
  shell: process.platform === 'win32',
});
hijo.on('exit', (codigo, senal) => process.exit(senal ? 1 : (codigo ?? 1)));
