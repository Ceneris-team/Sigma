/**
 * Preset de ficha de un programa (0098), visto desde el código.
 *
 * El código NUNCA compara la clave del preset ni el código del programa: lo
 * que decide un comportamiento es el MOTOR de exportación (`motor_export`) o
 * una capacidad del preset (`firma_final`). Un preset nuevo que use un motor
 * existente funciona sin tocar código.
 *
 *   pdf_descriptor  → fichas con PDF dibujado por código; código de ficha
 *                     con contador persistente.
 *   excel_plantilla → fichas que rellenan una plantilla Excel (+ PDF
 *                     derivado); código de cadena por día, flujo
 *                     campo → oficina y validación de trabajador por SAP.
 */
import { eq } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import type * as schema from '../db/schema';
import { programas, presetsFicha, proyectos } from '../db/schema/proyectos';

export const MOTORES_EXPORT = ['pdf_descriptor', 'excel_plantilla'] as const;
export type MotorExport = (typeof MOTORES_EXPORT)[number];

export const MOTOR_PDF_DESCRIPTOR: MotorExport = 'pdf_descriptor';
export const MOTOR_EXCEL_PLANTILLA: MotorExport = 'excel_plantilla';

export interface PresetDePrograma {
  clave: string;
  etiqueta: string;
  motorExport: MotorExport;
  firmaFinal: boolean;
}

type Lector = Pick<PostgresJsDatabase<typeof schema>, 'select'>;

const COLUMNAS_PRESET = {
  clave: presetsFicha.clave,
  etiqueta: presetsFicha.etiqueta,
  motorExport: presetsFicha.motorExport,
  firmaFinal: presetsFicha.firmaFinal,
};

/** Preset del programa, o null si no tiene (no exporta). */
export async function presetDePrograma(
  db: Lector,
  programaId: string | null | undefined,
): Promise<PresetDePrograma | null> {
  if (!programaId) return null;
  const [fila] = await db
    .select(COLUMNAS_PRESET)
    .from(programas)
    .innerJoin(presetsFicha, eq(presetsFicha.id, programas.presetFichaId))
    .where(eq(programas.id, programaId))
    .limit(1);
  return fila ?? null;
}

/** Preset del programa al que pertenece el proyecto, o null. */
export async function presetDeProyecto(
  db: Lector,
  proyectoId: string | null | undefined,
): Promise<PresetDePrograma | null> {
  if (!proyectoId) return null;
  const [fila] = await db
    .select(COLUMNAS_PRESET)
    .from(proyectos)
    .innerJoin(programas, eq(programas.id, proyectos.programaId))
    .innerJoin(presetsFicha, eq(presetsFicha.id, programas.presetFichaId))
    .where(eq(proyectos.id, proyectoId))
    .limit(1);
  return fila ?? null;
}

/**
 * ¿El proyecto sigue el flujo de plantilla Excel? Es la pregunta que antes se
 * hacía como `programaCodigo === <cliente>`: código de cadena por día, paso
 * campo → oficina, validación del trabajador.
 */
export async function proyectoUsaPlantillaExcel(
  db: Lector,
  proyectoId: string | null | undefined,
): Promise<boolean> {
  return (
    (await presetDeProyecto(db, proyectoId))?.motorExport ===
    MOTOR_EXCEL_PLANTILLA
  );
}
