/**
 * Carga de secretos desde AWS Secrets Manager (HT-16-T02).
 *
 * En el servidor las credenciales (JWT, BD, SMTP, llaves de API) ya no viven
 * en un `.env` copiado a mano: están en UN secreto JSON de Secrets Manager
 * (`sigma/prod/backend`), cuyas claves son los mismos nombres de variable de
 * siempre. Lo que no es secreto (PORT, NODE_ENV, TENANCY_ESTRICTA…) sigue en
 * el `.env` o en el entorno de pm2. El inventario está en
 * docs/seguridad/inventario-secretos.md y la operación en
 * docs/runbooks/secretos-aws.md.
 *
 * Reglas:
 *   · Sin `AWS_SECRET_ID` no hace nada: en local manda el `.env`, como antes.
 *   · Con `AWS_SECRET_ID`, el secreto GANA sobre lo que haya en el `.env`
 *     (dotenv y ConfigModule no pisan una variable ya definida).
 *   · Si no se puede leer, el arranque FALLA. Nunca se cae a un `.env` viejo:
 *     sería arrancar en silencio con credenciales que quizá ya se rotaron.
 *
 * Tiene que correr ANTES de importar AppModule: `db/client.ts` abre el pool de
 * Postgres al importarse y lee `DATABASE_URL` en ese momento. Por eso main.ts
 * llama a esto y recién después importa el arranque. Las credenciales de AWS
 * salen de la cadena estándar del SDK (en el servidor, el perfil de
 * `~/.aws/credentials` que indica `AWS_PROFILE`).
 */
import {
  GetSecretValueCommand,
  SecretsManagerClient,
} from '@aws-sdk/client-secrets-manager';

/** Lo único que se necesita de Secrets Manager; los tests lo reemplazan. */
export type LeerSecreto = (secretId: string) => Promise<string | undefined>;

const REGION_POR_DEFECTO = 'us-east-1';

function lectorAws(region: string): LeerSecreto {
  const cliente = new SecretsManagerClient({ region });
  return async (secretId) => {
    const respuesta = await cliente.send(
      new GetSecretValueCommand({ SecretId: secretId }),
    );
    return respuesta.SecretString;
  };
}

/**
 * Vuelca en `entorno` las claves del secreto `AWS_SECRET_ID`. Devuelve los
 * NOMBRES cargados (nunca los valores) para poder registrarlos.
 */
export async function cargarSecretos(
  entorno: NodeJS.ProcessEnv = process.env,
  leer?: LeerSecreto,
): Promise<string[]> {
  const secretId = entorno.AWS_SECRET_ID?.trim();
  if (!secretId) return [];

  const lector =
    leer ?? lectorAws(entorno.AWS_REGION?.trim() || REGION_POR_DEFECTO);

  let texto: string | undefined;
  try {
    texto = await lector(secretId);
  } catch {
    throw new Error(
      `No se pudo leer el secreto "${secretId}" de AWS Secrets Manager. Comprueba los permisos y la configuración del gestor.`,
    );
  }
  if (!texto) {
    throw new Error(
      `El secreto "${secretId}" no tiene valor de texto (SecretString).`,
    );
  }

  let datos: unknown;
  try {
    datos = JSON.parse(texto);
  } catch {
    throw new Error(
      `El secreto "${secretId}" no es un JSON de pares clave/valor.`,
    );
  }
  if (!datos || typeof datos !== 'object' || Array.isArray(datos)) {
    throw new Error(
      `El secreto "${secretId}" no es un JSON de pares clave/valor.`,
    );
  }

  const entradas = Object.entries(datos as Record<string, unknown>);
  // HT-10: validar todo antes de reemplazar credenciales, para evitar mezclas
  // parciales si una versión recién publicada tiene un valor inválido.
  for (const [clave, valor] of entradas) {
    // Texto, número o booleano, como en un .env; nada anidado.
    if (
      typeof valor !== 'string' &&
      typeof valor !== 'number' &&
      typeof valor !== 'boolean'
    ) {
      throw new Error(
        `La clave "${clave}" del secreto "${secretId}" no es un texto.`,
      );
    }
  }
  for (const [clave, valor] of entradas) entorno[clave] = String(valor);
  return entradas.map(([clave]) => clave);
}
