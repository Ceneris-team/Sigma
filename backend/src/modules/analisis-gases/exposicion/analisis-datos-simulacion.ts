import { BadRequestException } from '@nestjs/common';
import { incoherenciaDeLimites } from '../umbrales/analisis-datos-umbrales';
import type {
  CambioSimulado,
  EscenarioSimulado,
  Umbral,
  VariableSimulable,
} from '../analisis-datos.contrato';

/**
 * Simulación «¿qué pasaría si?» (HU-18, SIG-746): las variables que se pueden
 * probar y las reglas que tiene que cumplir un escenario (SIG-811).
 *
 * Todo aquí es puro: no hay acceso a la base. Un escenario nunca se guarda;
 * se aplica en memoria sobre una copia del umbral vigente, y la copia solo
 * vive lo que dura la respuesta. Por eso el Ing. Cervetto no tiene de qué
 * preocuparse: la configuración vigente y las lecturas no pasan por aquí.
 */

/** Rótulo de `fuenteNorma` en un umbral simulado: nadie puede tomarlo por vigente. */
export const FUENTE_SIMULACION = 'Escenario simulado';

/** Jornada simulable, en horas: un día del detector no pasa de 24. */
export const JORNADA_SIMULADA_MIN_H = 1;
export const JORNADA_SIMULADA_MAX_H = 24;

/** Qué es cada variable, para mensajes y para la interfaz. */
export const VARIABLES_SIMULABLES: Record<
  VariableSimulable,
  { nombre: string; soloExposicion: boolean }
> = {
  limiteInferior: { nombre: 'Límite inferior', soloExposicion: false },
  limiteSuperior: {
    nombre: 'Alarma baja (punto de ajuste)',
    soloExposicion: false,
  },
  evacuacion: { nombre: 'Alarma alta (evacuación)', soloExposicion: false },
  stel: { nombre: 'STEL', soloExposicion: true },
  twa: { nombre: 'TWA (8 h)', soloExposicion: true },
  jornadaHoras: { nombre: 'Jornada', soloExposicion: true },
};

const VARIABLES = Object.keys(VARIABLES_SIMULABLES) as VariableSimulable[];
const LIMITES = [
  'limiteInferior',
  'limiteSuperior',
  'evacuacion',
  'stel',
  'twa',
] as const satisfies readonly VariableSimulable[];

/**
 * Revisa un escenario frente al umbral vigente del gas. Devuelve el mensaje
 * para el usuario o `null` si se puede calcular. Reglas:
 *
 * 1. Solo las variables de `VARIABLES_SIMULABLES`; cualquier otro campo se
 *    rechaza para que no parezca que se simuló algo que no se aplicó.
 * 2. Cada valor es un número finito o `null`. Ningún límite es negativo.
 * 3. STEL, TWA y jornada solo en los gases que se evalúan por exposición: el
 *    O₂ y el LEL se evalúan por instantáneo y esos campos no cambiarían nada.
 * 4. La jornada va de 1 a 24 h; `null` deja las horas del Excel.
 * 5. Ya mezclado con lo vigente, el escenario cumple las mismas reglas de
 *    coherencia que se exigen al guardar (`incoherenciaDeLimites`): inferior
 *    bajo el superior y la alarma baja bajo la de evacuación.
 */
export function validarEscenario(
  escenario: unknown,
  vigente: Umbral,
  aplicaExposicion: boolean,
): string | null {
  if (
    typeof escenario !== 'object' ||
    escenario === null ||
    Array.isArray(escenario)
  )
    return 'El escenario debe ser un objeto con los valores a simular.';
  const campos = Object.entries(escenario);
  for (const [campo, valor] of campos) {
    if (!VARIABLES.includes(campo as VariableSimulable))
      return `«${campo}» no es una variable simulable. Se pueden simular: ${VARIABLES.join(', ')}.`;
    if (valor === undefined || valor === null) continue;
    const def = VARIABLES_SIMULABLES[campo as VariableSimulable];
    if (typeof valor !== 'number' || !Number.isFinite(valor))
      return `${def.nombre}: el valor debe ser un número.`;
    if (def.soloExposicion && !aplicaExposicion)
      return `${def.nombre} no aplica a ${vigente.gas}: se evalúa por valores instantáneos.`;
    if (campo === 'jornadaHoras') {
      if (valor < JORNADA_SIMULADA_MIN_H || valor > JORNADA_SIMULADA_MAX_H)
        return `La jornada debe estar entre ${JORNADA_SIMULADA_MIN_H} y ${JORNADA_SIMULADA_MAX_H} h.`;
    } else if (valor < 0) {
      return `${def.nombre}: el límite no puede ser negativo.`;
    }
  }
  return incoherenciaDeLimites(limitesMezclados(vigente, escenario));
}

/** El valor que queda: el del escenario si lo trae, si no el vigente. */
function valor<K extends (typeof LIMITES)[number]>(
  vigente: Umbral,
  e: EscenarioSimulado,
  campo: K,
): number | null {
  return e[campo] !== undefined ? e[campo] : vigente[campo];
}

function limitesMezclados(vigente: Umbral, e: EscenarioSimulado) {
  return {
    limiteInferior: valor(vigente, e, 'limiteInferior'),
    limiteSuperior: valor(vigente, e, 'limiteSuperior'),
    evacuacion: valor(vigente, e, 'evacuacion'),
  };
}

/**
 * El umbral con el escenario aplicado. Devuelve una copia: el vigente no se
 * toca. La holgura se anula si el escenario mueve el punto de ajuste, porque
 * es un aviso relativo a él y ya no se sabría a qué se refiere.
 *
 * `twa` es el límite de 8 h: el ajuste a la jornada lo hace después quien
 * calcula la serie, igual que con lo vigente.
 */
export function aplicarEscenario(
  vigente: Umbral,
  escenario: EscenarioSimulado,
): Umbral {
  const mueveAjuste =
    escenario.limiteSuperior !== undefined &&
    escenario.limiteSuperior !== vigente.limiteSuperior;
  return {
    ...vigente,
    ...limitesMezclados(vigente, escenario),
    stel: valor(vigente, escenario, 'stel'),
    twa: valor(vigente, escenario, 'twa'),
    holgura: mueveAjuste ? null : vigente.holgura,
    fuenteNorma: FUENTE_SIMULACION,
  };
}

/**
 * Lo que el escenario cambió de verdad, variable a variable. Un campo que
 * repite el valor vigente no cuenta como cambio. `jornadaVigente` son las
 * horas del Excel de la jornada de referencia.
 */
export function cambiosEscenario(
  vigente: Umbral,
  escenario: EscenarioSimulado,
  jornadaVigente: number | null,
): CambioSimulado[] {
  const cambios: CambioSimulado[] = [];
  for (const campo of LIMITES) {
    const simulado = escenario[campo];
    if (simulado !== undefined && simulado !== vigente[campo])
      cambios.push({ variable: campo, vigente: vigente[campo], simulado });
  }
  const jornada = escenario.jornadaHoras;
  if (jornada !== undefined && jornada !== null && jornada !== jornadaVigente)
    cambios.push({
      variable: 'jornadaHoras',
      vigente: jornadaVigente,
      simulado: jornada,
    });
  return cambios;
}

/** Copia limpia del escenario: sin campos `undefined`, para devolverlo tal cual. */
export function normalizarEscenario(e: EscenarioSimulado): EscenarioSimulado {
  return Object.fromEntries(
    Object.entries(e).filter(([, v]) => v !== undefined),
  );
}

/** Tope del parámetro `escenario`: seis números caben de sobra. */
const MAX_ESCENARIO_CHARS = 500;

/**
 * El escenario tal como llega en la query (`?escenario={"twa":0.5}`). Vacío o
 * ausente = sin simulación. Un JSON roto o enorme se rechaza aquí; si es un
 * objeto, lo que contiene lo revisa `validarEscenario` con el umbral del gas.
 */
export function leerEscenario(
  crudo: string | undefined,
): EscenarioSimulado | undefined {
  const texto = crudo?.trim();
  if (!texto) return undefined;
  if (texto.length > MAX_ESCENARIO_CHARS)
    throw new BadRequestException('El escenario es demasiado largo.');
  let valor: unknown;
  try {
    valor = JSON.parse(texto);
  } catch {
    throw new BadRequestException('El escenario no es un JSON válido.');
  }
  if (typeof valor !== 'object' || valor === null || Array.isArray(valor))
    throw new BadRequestException(
      'El escenario debe ser un objeto con los valores a simular.',
    );
  return valor;
}
