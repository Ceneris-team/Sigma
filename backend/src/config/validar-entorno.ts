/**
 * Validación de la configuración al arrancar (HT-16-T02).
 *
 * Se engancha en `ConfigModule.forRoot({ validate })`: si en producción falta
 * una credencial imprescindible, el API no arranca en vez de levantar a medias
 * (sin `JWT_SECRET`, passport-jwt firma y verifica con `undefined`; sin
 * `DATABASE_URL`, cada consulta falla). En desarrollo no exige nada para no
 * estorbar a quien levanta el proyecto con un `.env` mínimo.
 */

import { esRedisUrlValida } from '../modules/cola-trabajos/cola-trabajos.config';

/** Largo mínimo del secreto de firma: 32 caracteres (256 bits en base64url ≈ 43). */
export const LARGO_MINIMO_JWT_SECRET = 32;

export function validarEntorno(
  config: Record<string, unknown>,
): Record<string, unknown> {
  if (config.NODE_ENV !== 'production') return config;

  const errores: string[] = [];
  const texto = (clave: string) => {
    const valor = config[clave];
    return typeof valor === 'string' ? valor.trim() : '';
  };

  if (!texto('DATABASE_URL')) errores.push('falta DATABASE_URL');

  const jwt = texto('JWT_SECRET');
  if (!jwt) {
    errores.push('falta JWT_SECRET');
  } else if (jwt.length < LARGO_MINIMO_JWT_SECRET) {
    errores.push(
      `JWT_SECRET tiene ${jwt.length} caracteres; el mínimo es ${LARGO_MINIMO_JWT_SECRET}`,
    );
  }

  // HT-34-T01: REDIS_URL es opcional (sin ella la cola corre en línea), pero
  // si viene mal escrita el API no arranca: no se sabría que los trabajos no
  // son durables. No se imprime el valor, puede traer la contraseña.
  const redis = texto('REDIS_URL');
  if (redis && !esRedisUrlValida(redis)) {
    errores.push('REDIS_URL no es una URL redis:// o rediss:// válida');
  }

  if (errores.length) {
    throw new Error(
      `Configuración inválida para producción: ${errores.join('; ')}. ` +
        'Revisa el secreto de AWS Secrets Manager (docs/runbooks/secretos-aws.md).',
    );
  }
  return config;
}
