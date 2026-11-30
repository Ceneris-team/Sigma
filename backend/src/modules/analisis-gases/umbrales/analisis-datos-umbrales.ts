import {
  BadRequestException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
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

/** Cambios que devuelve el historial de Configuración: suficiente para meses de ajustes. */
const LIMITE_HISTORIAL_CONFIGURACION = 200;

/** Un registro de auditoría de `gas_umbral.actualizar` como cambio legible. */
function cambioUmbralDesde(f: {
  fecha: string | Date;
  antes: unknown;
  despues: unknown;
  nombres: string | null;
  apellidos: string | null;
  usuarioId?: string | null;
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
    usuarioId: f.usuarioId ?? null,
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

export {
  NORMAS_GASES,
  REFERENCIA_SSO,
  SIN_REFERENCIA,
  referenciaDeNorma,
} from './normas-gases.catalogo';
import {
  FUENTE_O2,
  NORMAS_GASES,
  REFERENCIA_SSO,
} from './normas-gases.catalogo';

/**
 * Los límites tienen que ser coherentes entre sí (HU-16, criterio 2): el
 * inferior va por debajo del superior y la acción (límite superior) por debajo
 * de la evacuación. Devuelve el mensaje para el usuario, o null si están bien.
 */
export function incoherenciaDeLimites(
  v: Pick<
    GuardarUmbralInput,
    'limiteInferior' | 'limiteSuperior' | 'evacuacion'
  > &
    Partial<
      Pick<
        GuardarUmbralInput,
        'stel' | 'twa' | 'holgura' | 'umbralCambio' | 'toleranciaDeriva'
      >
    >,
): string | null {
  for (const campo of CAMPOS_UMBRAL_EDITABLES) {
    const valor = v[campo];
    if (
      valor != null &&
      (typeof valor !== 'number' || !Number.isFinite(valor) || valor < 0)
    ) {
      return 'Los límites, STEL, TWA, evacuación y márgenes deben ser números mayores o iguales a cero.';
    }
  }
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
  const ref = NORMAS_GASES[REFERENCIA_SSO].valores[gas];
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
  const ref = NORMAS_GASES[REFERENCIA_SSO].valores[gas];
  if (!ref?.fuenteNorma || fuenteNorma !== ref.fuenteNorma) return null;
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
    fuenteNorma:
      u.gas === 'O2' && u.fuenteNorma === REFERENCIA_SSO
        ? FUENTE_O2
        : u.fuenteNorma,
    equipo: traeAlgo ? equipo : null,
    norma: normaDe(
      u.gas,
      u.gas === 'O2' && u.fuenteNorma === REFERENCIA_SSO
        ? FUENTE_O2
        : u.fuenteNorma,
    ),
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
    // SS-12: una edición manual nunca debe dejar un cambio sin autor.
    // Se valida antes de resolver el programa o abrir la transacción.
    if (typeof usuarioId !== 'string' || !usuarioId.trim()) {
      throw new UnauthorizedException(
        'Identifica al usuario antes de modificar los umbrales.',
      );
    }
    const actorUsuarioId = usuarioId.trim();
    const programaId = await this.programaId();
    const gasLimpio = gas.trim().toUpperCase();
    if (!/^[A-Z0-9][A-Z0-9_+().%-]{0,19}$/.test(gasLimpio)) {
      throw new BadRequestException(
        'Indica un código de gas válido de hasta 20 caracteres.',
      );
    }
    let fuenteDeclarada = input.fuenteNorma?.trim() || null;
    // Un cliente anterior puede reenviar la cita antigua del O2. Solo se
    // corrige automáticamente cuando conserva los valores de la plantilla.
    if (
      gasLimpio === 'O2' &&
      fuenteDeclarada === REFERENCIA_SSO &&
      sigueSiendoNorma(gasLimpio, input)
    ) {
      fuenteDeclarada = FUENTE_O2;
    }
    if (
      (fuenteDeclarada === REFERENCIA_SSO || fuenteDeclarada === FUENTE_O2) &&
      (NORMAS_GASES[REFERENCIA_SSO].valores[gasLimpio]?.fuenteNorma !==
        fuenteDeclarada ||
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
      let [existente] = await tx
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
      let creado = false;
      if (!existente) {
        const unidad = input.unidad?.trim();
        if (!unidad || unidad.length > 20) {
          throw new BadRequestException(
            'Indica la unidad del gas para registrarlo en el catálogo.',
          );
        }
        const insertados = await tx
          .insert(gasUmbrales)
          .values({
            programaId,
            gas: gasLimpio,
            unidad,
          })
          .onConflictDoNothing({
            target: [gasUmbrales.programaId, gasUmbrales.gas],
          })
          .returning();
        creado = insertados.length > 0;
        [existente] = await tx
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
      }
      if (
        input.unidad !== undefined &&
        input.unidad.trim() !== existente.unidad
      ) {
        throw new BadRequestException(
          'La unidad debe coincidir con la del gas registrado; convierte las lecturas antes de cambiarla.',
        );
      }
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
      if (
        !creado &&
        !valoresCambiaron &&
        fuenteNueva === existente.fuenteNorma
      ) {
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
      if (creado || valoresCambiaron || fuenteNueva !== existente.fuenteNorma) {
        await tx.insert(auditoriaAcciones).values({
          usuarioId: actorUsuarioId,
          accion: ACCION_UMBRAL,
          tablaAfectada: 'gas_umbrales',
          registroId: existente.id,
          datosAntes: creado
            ? null
            : {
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
        usuarioId: auditoriaAcciones.usuarioId,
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
        usuarioId: auditoriaAcciones.usuarioId,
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
