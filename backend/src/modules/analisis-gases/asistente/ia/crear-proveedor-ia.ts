import { Logger, Provider } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { FetchIA, ProveedorIA } from './proveedor-ia';
import {
  MODELO_ANTHROPIC_POR_DEFECTO,
  ProveedorAnthropic,
} from './proveedor-anthropic';
import { ProveedorEnCadena } from './proveedor-en-cadena';
import {
  MODELOS_GEMINI_RESPALDO_POR_DEFECTO,
  MODELO_GEMINI_POR_DEFECTO,
  ProveedorGemini,
} from './proveedor-gemini';
import {
  MODELO_GROQ_POR_DEFECTO,
  ProveedorOpenAI,
  URL_GROQ,
} from './proveedor-openai';

/** Token de Nest del proveedor de IA. Vale `null` cuando no hay ninguno configurado. */
export const PROVEEDOR_IA = Symbol('PROVEEDOR_IA');

type LeerVariable = (clave: string) => string | undefined;

/** Orden en que entran como respaldo los que tienen clave, si no se dice otro. */
const ORDEN_RESPALDO = ['groq', 'gemini', 'anthropic'] as const;

/** Lista separada por comas; `ninguno` es la lista vacía. */
function lista(valor: string): string[] {
  return valor.toLowerCase() === 'ninguno'
    ? []
    : valor
        .split(',')
        .map((m) => m.trim())
        .filter(Boolean);
}

/** Entero positivo, o null si falta o no lo es. */
function entero(valor: string | undefined): number | null {
  const n = Number(valor);
  return valor !== undefined && Number.isInteger(n) && n > 0 ? n : null;
}

/**
 * Elige el proveedor a partir del entorno del servidor. Las claves viven solo
 * en `backend/.env`: nunca en el repo ni en el frontend.
 *
 * - `IA_PROVEEDOR` = `gemini` | `groq` | `anthropic` | `ninguno`: el
 *   principal. Sin ella, Gemini si hay `GEMINI_API_KEY`, si no Anthropic,
 *   si no Groq. Si el principal no tiene clave, no hay asistente con IA.
 * - `IA_RESPALDO` = lista separada por comas, o `ninguno`. Responden en ese
 *   orden cuando el principal falla (límite, saturación, red, clave). Sin
 *   ella, entran todos los demás que tengan clave (Groq, Gemini, Anthropic).
 * - `GEMINI_LIMITE_DIARIO` = peticiones por día del plan. Gemini no lo
 *   informa: sin él la pantalla dice cuántas se usaron, no cuántas quedan.
 * - `GEMINI_NIVEL_PAGO=true` / `GROQ_NIVEL_PAGO=true` declaran que la clave
 *   es de pago. Sin eso se asume el plan gratuito, que puede usar o guardar
 *   lo enviado.
 * - En producción los planes gratuitos quedan apagados salvo que se acepten
 *   a propósito con `GEMINI_PERMITIR_GRATUITO_EN_PRODUCCION=true` o
 *   `GROQ_PERMITIR_GRATUITO_EN_PRODUCCION=true`: es donde están los datos
 *   reales del cliente.
 */
export function crearProveedorIA(
  leer: LeerVariable,
  fetchImpl?: FetchIA,
  logger?: Logger,
): ProveedorIA | null {
  const v = (k: string) => leer(k)?.trim() || undefined;
  const claves: Record<string, string | undefined> = {
    gemini: v('GEMINI_API_KEY'),
    anthropic: v('ANTHROPIC_API_KEY'),
    groq: v('GROQ_API_KEY'),
  };
  const elegido =
    v('IA_PROVEEDOR')?.toLowerCase() ??
    (claves.gemini
      ? 'gemini'
      : claves.anthropic
        ? 'anthropic'
        : claves.groq
          ? 'groq'
          : 'ninguno');
  if (elegido === 'ninguno') return null;

  /** El plan gratuito no se activa en producción sin aceptarlo a propósito. */
  const gratuitoPermitido = (
    prefijo: string,
    nombre: string,
    pago: boolean,
  ) => {
    if (
      pago ||
      v('NODE_ENV') !== 'production' ||
      v(`${prefijo}_PERMITIR_GRATUITO_EN_PRODUCCION`) === 'true'
    )
      return true;
    logger?.warn(
      `${nombre} en plan gratuito no se activa en producción (puede usar lo enviado). ` +
        `Usa una clave de pago con ${prefijo}_NIVEL_PAGO=true o acéptalo con ${prefijo}_PERMITIR_GRATUITO_EN_PRODUCCION=true.`,
    );
    return false;
  };

  const crear = (nombre: string): ProveedorIA | null => {
    const clave = claves[nombre];
    if (!(nombre in claves)) {
      logger?.warn(`Proveedor de IA "${nombre}" no se reconoce: se ignora.`);
      return null;
    }
    if (!clave) {
      logger?.warn(`${nombre} sin ${nombre.toUpperCase()}_API_KEY: no se usa.`);
      return null;
    }
    if (nombre === 'gemini') {
      const pago = v('GEMINI_NIVEL_PAGO') === 'true';
      if (!gratuitoPermitido('GEMINI', 'Gemini', pago)) return null;
      const respaldo = v('GEMINI_MODELOS_RESPALDO');
      return new ProveedorGemini(
        clave,
        v('GEMINI_MODEL') ?? MODELO_GEMINI_POR_DEFECTO,
        !pago,
        fetchImpl,
        {
          // `ninguno` apaga el respaldo: solo se reintenta el modelo elegido.
          respaldo:
            respaldo === undefined
              ? MODELOS_GEMINI_RESPALDO_POR_DEFECTO
              : lista(respaldo),
          reintentos: 1,
          limiteDiario: entero(v('GEMINI_LIMITE_DIARIO')),
        },
      );
    }
    if (nombre === 'groq') {
      const pago = v('GROQ_NIVEL_PAGO') === 'true';
      if (!gratuitoPermitido('GROQ', 'Groq', pago)) return null;
      return new ProveedorOpenAI(
        'groq',
        URL_GROQ,
        clave,
        v('GROQ_MODEL') ?? MODELO_GROQ_POR_DEFECTO,
        !pago,
        fetchImpl,
      );
    }
    return new ProveedorAnthropic(
      clave,
      v('ANTHROPIC_MODEL') ?? MODELO_ANTHROPIC_POR_DEFECTO,
      fetchImpl,
    );
  };

  const principal = crear(elegido);
  if (!principal) {
    logger?.warn(
      'Sin proveedor principal de IA: el asistente usa reglas locales.',
    );
    return null;
  }
  const pedidos = v('IA_RESPALDO');
  const respaldo = (
    pedidos === undefined
      ? ORDEN_RESPALDO.filter((n) => claves[n])
      : lista(pedidos)
  )
    .filter((n) => n !== elegido)
    .map(crear)
    .filter((p): p is ProveedorIA => p !== null);
  return respaldo.length
    ? new ProveedorEnCadena([principal, ...respaldo])
    : principal;
}

export const proveedorIaProvider: Provider = {
  provide: PROVEEDOR_IA,
  inject: [ConfigService],
  useFactory: (config: ConfigService) => {
    const logger = new Logger('ProveedorIA');
    const p = crearProveedorIA((k) => config.get<string>(k), undefined, logger);
    if (p)
      logger.log(
        `Asistente de análisis con ${p instanceof ProveedorEnCadena ? p.describir() : `${p.nombre} (${p.modelo})`}.`,
      );
    return p;
  },
};
