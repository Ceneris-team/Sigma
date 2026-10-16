import { Logger, Provider } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FetchIA, ProveedorIA } from './proveedor-ia';
import {
  MODELO_ANTHROPIC_POR_DEFECTO,
  ProveedorAnthropic,
} from './proveedor-anthropic';
import {
  MODELOS_GEMINI_RESPALDO_POR_DEFECTO,
  MODELO_GEMINI_POR_DEFECTO,
  ProveedorGemini,
} from './proveedor-gemini';

/** Token de Nest del proveedor de IA. Vale `null` cuando no hay ninguno configurado. */
export const PROVEEDOR_IA = Symbol('PROVEEDOR_IA');

type LeerVariable = (clave: string) => string | undefined;

/**
 * Elige el proveedor a partir del entorno del servidor. Las claves viven solo
 * en `backend/.env`: nunca en el repo ni en el frontend.
 *
 * - `IA_PROVEEDOR` = `gemini` | `anthropic` | `ninguno`. Sin ella, Gemini si
 *   hay `GEMINI_API_KEY`, si no Anthropic si hay `ANTHROPIC_API_KEY`.
 * - `GEMINI_NIVEL_PAGO=true` declara que la clave es de un proyecto con
 *   facturación. Sin eso se asume el nivel gratuito, en el que Google puede
 *   usar lo enviado para mejorar sus productos.
 * - En producción el nivel gratuito queda apagado salvo que se acepte a
 *   propósito con `GEMINI_PERMITIR_GRATUITO_EN_PRODUCCION=true`: es donde están
 *   los datos reales del cliente.
 */
export function crearProveedorIA(
  leer: LeerVariable,
  fetchImpl?: FetchIA,
  logger?: Logger,
): ProveedorIA | null {
  const v = (k: string) => leer(k)?.trim() || undefined;
  const geminiKey = v('GEMINI_API_KEY');
  const anthropicKey = v('ANTHROPIC_API_KEY');
  const elegido =
    v('IA_PROVEEDOR')?.toLowerCase() ??
    (geminiKey ? 'gemini' : anthropicKey ? 'anthropic' : 'ninguno');

  if (elegido === 'gemini') {
    if (!geminiKey) {
      logger?.warn(
        'IA_PROVEEDOR=gemini sin GEMINI_API_KEY: el asistente usa reglas locales.',
      );
      return null;
    }
    const pago = v('GEMINI_NIVEL_PAGO') === 'true';
    if (
      !pago &&
      v('NODE_ENV') === 'production' &&
      v('GEMINI_PERMITIR_GRATUITO_EN_PRODUCCION') !== 'true'
    ) {
      logger?.warn(
        'Gemini en nivel gratuito no se activa en producción (Google puede usar lo enviado). ' +
          'Usa una clave de pago con GEMINI_NIVEL_PAGO=true o acéptalo con GEMINI_PERMITIR_GRATUITO_EN_PRODUCCION=true.',
      );
      return null;
    }
    const respaldo = v('GEMINI_MODELOS_RESPALDO');
    return new ProveedorGemini(
      geminiKey,
      v('GEMINI_MODEL') ?? MODELO_GEMINI_POR_DEFECTO,
      !pago,
      fetchImpl,
      {
        // `ninguno` apaga el respaldo: solo se reintenta el modelo elegido.
        respaldo:
          respaldo === undefined
            ? MODELOS_GEMINI_RESPALDO_POR_DEFECTO
            : respaldo.toLowerCase() === 'ninguno'
              ? []
              : respaldo
                  .split(',')
                  .map((m) => m.trim())
                  .filter(Boolean),
        reintentos: 1,
      },
    );
  }
  if (elegido === 'anthropic') {
    if (!anthropicKey) {
      logger?.warn(
        'IA_PROVEEDOR=anthropic sin ANTHROPIC_API_KEY: el asistente usa reglas locales.',
      );
      return null;
    }
    return new ProveedorAnthropic(
      anthropicKey,
      v('ANTHROPIC_MODEL') ?? MODELO_ANTHROPIC_POR_DEFECTO,
      fetchImpl,
    );
  }
  if (elegido !== 'ninguno')
    logger?.warn(
      `IA_PROVEEDOR="${elegido}" no se reconoce: el asistente usa reglas locales.`,
    );
  return null;
}

export const proveedorIaProvider: Provider = {
  provide: PROVEEDOR_IA,
  inject: [ConfigService],
  useFactory: (config: ConfigService) => {
    const logger = new Logger('ProveedorIA');
    const p = crearProveedorIA((k) => config.get<string>(k), undefined, logger);
    if (p) logger.log(`Asistente de análisis con ${p.nombre} (${p.modelo}).`);
    return p;
  },
};
