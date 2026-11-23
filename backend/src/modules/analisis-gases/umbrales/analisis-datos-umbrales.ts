import { BadRequestException, NotFoundException } from '@nestjs/common';
import { and, desc, eq, sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type * as schema from '../../../db/schema';
import { auditoriaAcciones, usuarios } from '../../../db/schema/auth';
import { gasUmbrales } from '../../../db/schema/monitoreo';
import type {
  CampoUmbralEditable,
  CambioConfiguracionGas,
  CambioUmbral,
  GuardarUmbralInput,
  Umbral,
  UmbralEquipo,
  UmbralNorma,
} from '../analisis-datos.contrato';
import { num } from '../analisis-datos-valores';

/** Acción con la que se audita un cambio de los límites vigentes (HU-17). */
const ACCION_UMBRAL = 'gas_umbral.actualizar';

/** Los límites que se pueden editar. Los del equipo (`*_equipo`) salen del archivo y no se tocan. */
const CAMPOS_UMBRAL_EDITABLES = [
  'limiteInferior',
  'limiteSuperior',
  'evacuacion',
  'holgura',
  'stel',
  'twa',
  'umbralCambio',
  'toleranciaDeriva',
] as const satisfies readonly CampoUmbralEditable[];

// Y al revés: un campo nuevo en el contrato que no esté en la lista no compila.
type CampoSinListar = Exclude<
  CampoUmbralEditable,
  (typeof CAMPOS_UMBRAL_EDITABLES)[number]
>;
const camposCompletos: [CampoSinListar] extends [never]
  ? true
  : CampoSinListar = true;
void camposCompletos;

export type { CampoUmbralEditable } from '../analisis-datos.contrato';

type ValoresUmbral = Record<CampoUmbralEditable, number | null>;

// La tolerancia de deriva no se siembra: la base la inicia en 0 (migración 0121).
type UmbralSembrado = Omit<
  Umbral,
  'gas' | 'unidad' | 'equipo' | 'norma' | 'toleranciaDeriva'
>;

/** Cambios que devuelve el historial de Configuración: suficiente para meses de ajustes. */
const LIMITE_HISTORIAL_CONFIGURACION = 200;

/** Un registro de auditoría de `gas_umbral.actualizar` como cambio legible. */
function cambioUmbralDesde(f: {
  fecha: string | Date;
  antes: unknown;
  despues: unknown;
  nombres: string | null;
  apellidos: string | null;
}): CambioUmbral {
  const antes = (f.antes ?? {}) as Partial<ValoresUmbral> & {
    fuenteNorma?: string | null;
  };
  const despues = (f.despues ?? {}) as Partial<ValoresUmbral> & {
    fuenteNorma?: string | null;
  };
  return {
    fecha: new Date(f.fecha).toISOString(),
    usuario: f.nombres ? `${f.nombres} ${f.apellidos ?? ''}`.trim() : null,
    cambios: CAMPOS_UMBRAL_EDITABLES.filter(
      (c) => (antes[c] ?? null) !== (despues[c] ?? null),
    ).map((c) => ({
      campo: c,
      antes: antes[c] ?? null,
      despues: despues[c] ?? null,
    })),
    cambioFuente:
      (antes.fuenteNorma ?? null) === (despues.fuenteNorma ?? null)
        ? null
        : {
            antes: antes.fuenteNorma ?? null,
            despues: despues.fuenteNorma ?? null,
          },
  };
}

/** Cita de SSOst0026 §6.1.5.A; también es su clave en `NORMAS_GASES`. */
export const REFERENCIA_SSO = 'SSOst0026 6.1.5.A';

/**
 * Valores de referencia de **SSOst0026 "Gases Peligrosos" v.02 §6.1.5.A**.
 * Se aplican a los gases cubiertos al importarlos por primera vez en un
 * espacio cuya `programas.norma_gases` es `REFERENCIA_SSO` (HU-34).
 * El STEL y el TWA de H2S y SO2 vienen del D.S. 024-2016-EM.
 *
 * El LEL no está en el estándar: sus valores son los que tienen configurados
 * los detectores del turno C1 (`1: COMB_ALARMA_BAJA (>= 10 %LEL)`).
 *
 * La tabla vigente del programa manda. Esta copia sirve para comprobar una
 * cita SSOst0026 declarada en una fila existente.
 */
export const UMBRALES_REFERENCIA: Record<string, UmbralSembrado> = {
  O2: {
    limiteInferior: 19.5,
    limiteSuperior: 23.5,
    evacuacion: null,
    holgura: null,
    stel: null,
    twa: null,
    umbralCambio: 0.5,
    fuenteNorma: REFERENCIA_SSO,
  },
  H2S: {
    limiteInferior: null,
    limiteSuperior: 10,
    evacuacion: 15,
    holgura: null,
    stel: 15,
    twa: 10,
    umbralCambio: 1,
    fuenteNorma: REFERENCIA_SSO,
  },
  SO2: {
    limiteInferior: null,
    limiteSuperior: 2,
    evacuacion: 5,
    holgura: null,
    stel: 5,
    twa: 2,
    umbralCambio: 0.5,
    fuenteNorma: REFERENCIA_SSO,
  },
  CO: {
    limiteInferior: null,
    limiteSuperior: 25,
    evacuacion: 50,
    holgura: null,
    stel: null,
    twa: 25,
    umbralCambio: 5,
    fuenteNorma: REFERENCIA_SSO,
  },
  CO2: {
    limiteInferior: null,
    limiteSuperior: 5000,
    evacuacion: 30000,
    holgura: null,
    stel: null,
    twa: null,
    umbralCambio: 250,
    fuenteNorma: REFERENCIA_SSO,
  },
  CL2: {
    limiteInferior: null,
    limiteSuperior: 0.5,
    evacuacion: 1,
    holgura: null,
    stel: null,
    twa: null,
    umbralCambio: 0.1,
    fuenteNorma: REFERENCIA_SSO,
  },
  NH3: {
    limiteInferior: null,
    limiteSuperior: 25,
    evacuacion: 35,
    holgura: null,
    stel: null,
    twa: null,
    umbralCambio: 5,
    fuenteNorma: REFERENCIA_SSO,
  },
  NOX: {
    limiteInferior: null,
    limiteSuperior: 3,
    evacuacion: 5,
    holgura: null,
    stel: null,
    twa: null,
    umbralCambio: 0.5,
    fuenteNorma: REFERENCIA_SSO,
  },
  CS2: {
    limiteInferior: null,
    limiteSuperior: 10,
    evacuacion: 30,
    holgura: null,
    stel: null,
    twa: null,
    umbralCambio: 2,
    fuenteNorma: REFERENCIA_SSO,
  },
  LEL: {
    limiteInferior: null,
    limiteSuperior: 10,
    evacuacion: 20,
    holgura: null,
    stel: null,
    twa: null,
    umbralCambio: 2,
    fuenteNorma: 'Config. detectores C1',
  },
};

export const SIN_REFERENCIA: UmbralSembrado = {
  limiteInferior: null,
  limiteSuperior: null,
  evacuacion: null,
  holgura: null,
  stel: null,
  twa: null,
  umbralCambio: 1,
  fuenteNorma: null,
};

/** Una norma que un espacio puede elegir para sembrar sus límites de gases. */
export interface NormaGases {
  clave: string;
  etiqueta: string;
  /** Valores por gas; un gas ausente nace sin límites. */
  valores: Readonly<Record<string, UmbralSembrado>>;
}

/**
 * Normas elegibles en `programas.norma_gases` (HU-34 · SIG-298). Un espacio la
 * elige desde PATCH /configuracion-espacio/:codigo; la norma solo decide con
 * qué valores nace un gas en su primera importación y nunca pisa un límite ya
 * configurado en `gas_umbrales`.
 *
 * Solo entran los gases que el estándar cubre: el LEL de la tabla de arriba es
 * configuración de equipos y no se siembra.
 */
export const NORMAS_GASES: Readonly<Record<string, NormaGases>> = {
  [REFERENCIA_SSO]: {
    clave: REFERENCIA_SSO,
    etiqueta: 'SSOst0026 «Gases Peligrosos» v.02 §6.1.5.A',
    valores: Object.fromEntries(
      Object.entries(UMBRALES_REFERENCIA).filter(
        ([, r]) => r.fuenteNorma === REFERENCIA_SSO,
      ),
    ),
  },
};

/**
 * Límites con que nace `gas` en un espacio con la norma `norma`. Sin norma, o
 * si la norma no cubre el gas, `SIN_REFERENCIA`.
 */
export function referenciaDeNorma(
  norma: string | null | undefined,
  gas: string,
): UmbralSembrado {
  return (
    (norma ? NORMAS_GASES[norma]?.valores[gas] : undefined) ?? SIN_REFERENCIA
  );
}

/**
 * Los límites tienen que ser coherentes entre sí (HU-16, criterio 2): el
 * inferior va por debajo del superior y la acción (límite superior) por debajo
 * de la evacuación. Devuelve el mensaje para el usuario, o null si están bien.
 */
export function incoherenciaDeLimites(
  v: Pick<
    GuardarUmbralInput,
    'limiteInferior' | 'limiteSuperior' | 'evacuacion'
  >,
): string | null {
  const { limiteInferior: inf, limiteSuperior: sup, evacuacion: evac } = v;
  if (inf != null && sup != null && inf >= sup) {
    return `El límite inferior (${inf}) debe ser menor que el límite superior (${sup}).`;
  }
  if (sup != null && evac != null && sup >= evac) {
    return `La alarma baja o de acción (${sup}) debe ser menor que la alarma alta o de evacuación (${evac}).`;
  }
  return null;
}

/** Número → columna `numeric` de postgres (que drizzle recibe como texto). */
export function texto(v: number | null | undefined): string | null {
  return v === null || v === undefined ? null : String(v);
}

/**
 * ¿Los límites que se van a guardar siguen siendo los del estándar? Solo se
 * miran los valores normativos: la holgura y el umbral de cambio son ajustes
 * de la pantalla y no invalidan la cita.
 */
function sigueSiendoNorma(gas: string, input: GuardarUmbralInput): boolean {
  const ref = UMBRALES_REFERENCIA[gas];
  if (!ref) return false;
  const campos = [
    'limiteInferior',
    'limiteSuperior',
    'evacuacion',
    'stel',
    'twa',
  ] as const;
  return campos.every((c) => ref[c] === input[c]);
}

function normaDe(gas: string, fuenteNorma: string | null): UmbralNorma | null {
  const ref = UMBRALES_REFERENCIA[gas];
  if (ref?.fuenteNorma !== REFERENCIA_SSO || fuenteNorma !== REFERENCIA_SSO)
    return null;
  const { limiteInferior, limiteSuperior, evacuacion, stel, twa } = ref;
  return {
    limiteInferior,
    limiteSuperior,
    evacuacion,
    stel,
    twa,
    fuente: ref.fuenteNorma,
  };
}

/** Los límites editables de una fila, como números: lo que se guarda en la auditoría. */
function valoresUmbral(u: typeof gasUmbrales.$inferSelect): ValoresUmbral {
  return {
    limiteInferior: num(u.limiteInferior),
    limiteSuperior: num(u.limiteSuperior),
    evacuacion: num(u.evacuacion),
    holgura: num(u.holgura),
    stel: num(u.stel),
    twa: num(u.twa),
    umbralCambio: num(u.umbralCambio),
    toleranciaDeriva: num(u.toleranciaDeriva),
  };
}

export function mapUmbral(u: typeof gasUmbrales.$inferSelect): Umbral {
  const equipo: UmbralEquipo = {
    limiteInferior: num(u.limiteInferiorEquipo),
    limiteSuperior: num(u.limiteSuperiorEquipo),
    stel: num(u.stelEquipo),
    twa: num(u.twaEquipo),
    sobreLimite: num(u.sobreLimiteEquipo),
    fuente: u.fuenteEquipo,
    vistoEn: u.equipoVistoEn,
  };
  const traeAlgo =
    equipo.limiteInferior !== null ||
    equipo.limiteSuperior !== null ||
    equipo.stel !== null ||
    equipo.twa !== null ||
    equipo.sobreLimite !== null;
  return {
    gas: u.gas,
    unidad: u.unidad,
    limiteInferior: num(u.limiteInferior),
    limiteSuperior: num(u.limiteSuperior),
    evacuacion: num(u.evacuacion),
    holgura: num(u.holgura),
    stel: num(u.stel),
    twa: num(u.twa),
    umbralCambio: num(u.umbralCambio) ?? 1,
    toleranciaDeriva: num(u.toleranciaDeriva) ?? 0,
    fuenteNorma: u.fuenteNorma,
    equipo: traeAlgo ? equipo : null,
    norma: normaDe(u.gas, u.fuenteNorma),
  };
}

export class AnalisisDatosUmbrales {
  constructor(
    private readonly db: PostgresJsDatabase<typeof schema>,
    private readonly programaId: () => Promise<string>,
  ) {}

  // ── Umbrales ───────────────────────────────────────────────────────────────

  /**
   * Guarda los límites VIGENTES de un gas y deja constancia en
   * `auditoria_acciones` de quién, cuándo y qué valores cambió (HU-17). Los
   * que trae el equipo no pasan por aquí: solo los escribe la importación.
   * Guardar sin cambiar nada no deja registro.
   */
  async guardarUmbral(
    gas: string,
    input: GuardarUmbralInput,
    usuarioId: string | null = null,
    ip: string | null = null,
  ): Promise<Umbral> {
    const incoherencia = incoherenciaDeLimites(input);
    if (incoherencia) throw new BadRequestException(incoherencia);
    const programaId = await this.programaId();
    const gasLimpio = gas.trim().toUpperCase();
    const fuenteDeclarada = input.fuenteNorma?.trim() || null;
    if (
      fuenteDeclarada === REFERENCIA_SSO &&
      (UMBRALES_REFERENCIA[gasLimpio]?.fuenteNorma !== REFERENCIA_SSO ||
        !sigueSiendoNorma(gasLimpio, input))
    ) {
      throw new BadRequestException(
        'Los valores cambiaron; indica la fuente que respalda los límites configurados.',
      );
    }
    return this.db.transaction(async (tx) => {
      // Serializa las ediciones del mismo gas. El estado anterior debe leerse
      // dentro de la transacción y con bloqueo para que la auditoría refleje
      // el último valor confirmado, incluso con dos configuradores a la vez.
      const [existente] = await tx
        .select()
        .from(gasUmbrales)
        .where(
          and(
            eq(gasUmbrales.programaId, programaId),
            eq(gasUmbrales.gas, gasLimpio),
          ),
        )
        .limit(1)
        .for('update');
      if (!existente)
        throw new NotFoundException(
          `No hay umbral para el gas "${gasLimpio}" en este espacio.`,
        );
      const limitesCambiaron = !(
        [
          'limiteInferior',
          'limiteSuperior',
          'evacuacion',
          'stel',
          'twa',
        ] as const
      ).every((campo) => num(existente[campo]) === input[campo]);
      if (
        limitesCambiaron &&
        fuenteDeclarada !== null &&
        fuenteDeclarada === existente.fuenteNorma
      ) {
        throw new BadRequestException(
          'Los límites cambiaron; indica una fuente actualizada o deja la fuente vacía.',
        );
      }
      const antes = valoresUmbral(existente);
      const valores: ValoresUmbral = {
        limiteInferior: input.limiteInferior,
        limiteSuperior: input.limiteSuperior,
        evacuacion: input.evacuacion,
        holgura: input.holgura,
        stel: input.stel,
        twa: input.twa,
        umbralCambio: input.umbralCambio,
        toleranciaDeriva: input.toleranciaDeriva ?? antes.toleranciaDeriva ?? 0,
      };
      const fuenteNueva =
        input.fuenteNorma === undefined
          ? limitesCambiaron
            ? null
            : existente.fuenteNorma
          : fuenteDeclarada;
      const valoresCambiaron = CAMPOS_UMBRAL_EDITABLES.some(
        (campo) => antes[campo] !== valores[campo],
      );
      if (!valoresCambiaron && fuenteNueva === existente.fuenteNorma) {
        return mapUmbral(existente);
      }
      const [actualizado] = await tx
        .update(gasUmbrales)
        .set({
          limiteInferior: texto(input.limiteInferior),
          limiteSuperior: texto(input.limiteSuperior),
          evacuacion: texto(input.evacuacion),
          holgura: texto(input.holgura),
          stel: texto(input.stel),
          twa: texto(input.twa),
          umbralCambio: String(input.umbralCambio),
          toleranciaDeriva: String(valores.toleranciaDeriva),
          // Al cambiar un valor normativo sin indicar una nueva fuente, la
          // cita anterior deja de ser válida. Los ajustes de pantalla no
          // invalidan los límites configurados.
          fuenteNorma: fuenteNueva,
          updatedAt: sql`now()`,
        })
        .where(eq(gasUmbrales.id, existente.id))
        .returning();
      const despues = valoresUmbral(actualizado);
      if (valoresCambiaron || fuenteNueva !== existente.fuenteNorma) {
        await tx.insert(auditoriaAcciones).values({
          usuarioId,
          accion: ACCION_UMBRAL,
          tablaAfectada: 'gas_umbrales',
          registroId: existente.id,
          datosAntes: {
            programaId,
            gas: gasLimpio,
            ...antes,
            fuenteNorma: existente.fuenteNorma,
          },
          datosDespues: {
            programaId,
            gas: gasLimpio,
            ...despues,
            fuenteNorma: actualizado.fuenteNorma,
          },
          ipOrigen: ip?.slice(0, 45) ?? null,
        });
      }
      return mapUmbral(actualizado);
    });
  }

  /** Cambios de los límites vigentes de un gas en el espacio, del más reciente al más antiguo (HU-17). */
  async historialUmbral(gas: string): Promise<CambioUmbral[]> {
    const programaId = await this.programaId();
    const gasLimpio = gas.trim().toUpperCase();
    const [umbral] = await this.db
      .select({ id: gasUmbrales.id })
      .from(gasUmbrales)
      .where(
        and(
          eq(gasUmbrales.programaId, programaId),
          eq(gasUmbrales.gas, gasLimpio),
        ),
      )
      .limit(1);
    if (!umbral)
      throw new NotFoundException(
        `No hay umbral para el gas "${gasLimpio}" en este espacio.`,
      );
    const filas = await this.db
      .select({
        fecha: auditoriaAcciones.createdAt,
        antes: auditoriaAcciones.datosAntes,
        despues: auditoriaAcciones.datosDespues,
        nombres: sql<string | null>`usuarios.nombres`,
        apellidos: sql<string | null>`usuarios.apellidos`,
      })
      .from(auditoriaAcciones)
      .leftJoin(usuarios, sql`usuarios.id = ${auditoriaAcciones.usuarioId}`)
      .where(
        and(
          eq(auditoriaAcciones.accion, ACCION_UMBRAL),
          eq(auditoriaAcciones.registroId, umbral.id),
        ),
      )
      .orderBy(desc(auditoriaAcciones.createdAt));
    return filas.map(cambioUmbralDesde);
  }

  /**
   * HU-12: todos los cambios de configuración de gases del espacio, de todos
   * los gases, del más reciente al más antiguo. Es el historial de la pantalla
   * de Configuración; el de un solo gas sigue en `historialUmbral`.
   */
  async historialConfiguracion(): Promise<CambioConfiguracionGas[]> {
    const programaId = await this.programaId();
    const filas = await this.db
      .select({
        gas: gasUmbrales.gas,
        fecha: auditoriaAcciones.createdAt,
        antes: auditoriaAcciones.datosAntes,
        despues: auditoriaAcciones.datosDespues,
        nombres: sql<string | null>`usuarios.nombres`,
        apellidos: sql<string | null>`usuarios.apellidos`,
      })
      .from(auditoriaAcciones)
      .innerJoin(gasUmbrales, eq(gasUmbrales.id, auditoriaAcciones.registroId))
      .leftJoin(usuarios, sql`usuarios.id = ${auditoriaAcciones.usuarioId}`)
      .where(
        and(
          eq(auditoriaAcciones.accion, ACCION_UMBRAL),
          eq(gasUmbrales.programaId, programaId),
        ),
      )
      .orderBy(desc(auditoriaAcciones.createdAt))
      .limit(LIMITE_HISTORIAL_CONFIGURACION);
    return filas.map((f) => ({ gas: f.gas, ...cambioUmbralDesde(f) }));
  }
}
