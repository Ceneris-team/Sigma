import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, eq, ilike, isNotNull, or, sql } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as ExcelJS from 'exceljs';
import * as schema from '../../db/schema';
import { personal } from '../../db/schema/auth';
import { personalSap } from '../../db/schema/personal';
import { programaActual, filtroPrograma, programaIdParaNuevo } from '../../common/programa-contexto';
import { DB } from '../../db/tokens';
import { ENCABEZADOS_PLANTILLA_SAP, parsearExcelPersonalSap } from './personal-sap-excel.parser';
import { parseNombresCompletos } from '../../common/excel/excel-parsing.util';

/** Filas por lote al insertar: 5403 filas en un solo INSERT es más de lo prudente. */
const TAMANO_LOTE = 500;

export interface ResultadoImportacionSap {
  total: number;
  creados: number;
  actualizados: number;
  personalCreados: number;
  personalActualizados: number;
}

export interface PersonalSapDto {
  codSap: string;
  nombreCompletoSap: string;
  nombreColaborador: string | null;
  puesto: string | null;
  gerenciaGeneral: string | null;
  gerencia: string | null;
  superintendencia: string | null;
}

export interface ListarPersonalSapParams {
  buscar?: string;
  page?: number;
  pageSize?: number;
}

export interface ListarPersonalSapResultado {
  items: PersonalSapDto[];
  total: number;
}

/**
 * Valores distintos del listado SAP, para alimentar los desplegables de la
 * ficha de campo. Son ~531 puestos y ~111 superintendencias: caben de sobra en
 * una sola respuesta, así que el formulario los pide una vez al montarse en vez
 * de consultar el servidor en cada tecla.
 */
export interface CatalogosSapDto {
  puestos: string[];
  superintendencias: string[];
}

export interface ActualizarPersonalSapDatos {
  nombreCompletoSap?: string;
  puesto?: string | null;
  gerenciaGeneral?: string | null;
  gerencia?: string | null;
  superintendencia?: string | null;
}

const COLUMNAS_SAP = {
  codSap: personalSap.codSap,
  nombreCompletoSap: personalSap.nombreCompletoSap,
  nombreColaborador: personalSap.nombreColaborador,
  puesto: personalSap.puesto,
  gerenciaGeneral: personalSap.gerenciaGeneral,
  gerencia: personalSap.gerencia,
  superintendencia: personalSap.superintendencia,
};

@Injectable()
export class PersonalSapService {
  constructor(@Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>) {}

  /** Programa de la petición: el listado SAP alimenta el personal de ESE espacio. */
  private programaDeLaPeticion(): { id: string } {
    const ctx = programaActual();
    if (!ctx) throw new NotFoundException('No se pudo resolver el espacio de la petición: entra desde un espacio.');
    return { id: ctx.id };
  }

  /**
   * Importa (upsert por código SAP) el listado que RRHH le entrega al monitorista.
   *
   * Hace DOS cosas, no una:
   * 1. Actualiza `personal_sap`, la tabla de referencia usada para VALIDAR (nunca
   *    autocompletar) la superintendencia que el monitorista escribe a mano en la
   *    cadena — ver 0057_personal_sap.sql.
   * 2. Crea/actualiza el registro real en `personal` (del programa de la petición) para cada fila,
   *    para que el colaborador quede disponible de inmediato en el buscador de
   *    cualquier cadena con solo su código SAP. Decisión del cliente (confirmada
   *    por la ingeniera Jenny tras ver el avance): **sin paso de asignación a un
   *    proyecto puntual** — en los programas con motor excel_plantilla cualquier
   *    colaborador importado sirve para cualquier proyecto/cadena.
   *
   * Como esta fuente no trae DNI, se usa el propio código SAP como identificador
   * en `personal.dni` (columna que ya acepta cualquier numérico de hasta 15
   * dígitos — ver `CrearPersonalSimpleDto`). Si el colaborador ya estaba
   * registrado a mano con su DNI real y también tiene el código SAP cargado, el
   * emparejamiento es por `codSap` (no por DNI), así que se actualiza ESE registro
   * sin tocar su DNI real. Solo se crea un registro nuevo (con el código SAP como
   * DNI provisional) cuando no existía ninguno con ese código SAP.
   */
  async importarExcel(buffer: Buffer): Promise<ResultadoImportacionSap> {
    const filas = await parsearExcelPersonalSap(buffer);

    const existentes = await this.db.select({ codSap: personalSap.codSap }).from(personalSap).where(filtroPrograma(personalSap.tenantId));
    const existentesSet = new Set(existentes.map((e) => e.codSap));

    let creados = 0;
    let actualizados = 0;

    for (let i = 0; i < filas.length; i += TAMANO_LOTE) {
      const lote = filas.slice(i, i + TAMANO_LOTE);
      await this.db
        .insert(personalSap)
        .values(
          lote.map((f) => ({
            tenantId: programaIdParaNuevo(),
            codSap: f.codSap,
            nombreCompletoSap: f.nombreCompletoSap,
            nombreColaborador: f.nombreColaborador || null,
            puesto: f.puesto || null,
            gerenciaGeneral: f.gerenciaGeneral || null,
            gerencia: f.gerencia || null,
            superintendencia: f.superintendencia || null,
          })),
        )
        .onConflictDoUpdate({
          target: [personalSap.tenantId, personalSap.codSap],
          set: {
            nombreCompletoSap: sql`excluded.nombre_completo_sap`,
            nombreColaborador: sql`excluded.nombre_colaborador`,
            puesto: sql`excluded.puesto`,
            gerenciaGeneral: sql`excluded.gerencia_general`,
            gerencia: sql`excluded.gerencia`,
            superintendencia: sql`excluded.superintendencia`,
            updatedAt: sql`now()`,
          },
        });

      for (const f of lote) {
        if (existentesSet.has(f.codSap)) actualizados++;
        else creados++;
      }
    }

    const { creados: personalCreados, actualizados: personalActualizados } = await this.sincronizarPersonal(filas);

    return { total: filas.length, creados, actualizados, personalCreados, personalActualizados };
  }

  /** Crea/actualiza los registros reales de `personal` a partir de las filas ya parseadas. */
  private async sincronizarPersonal(
    filas: { codSap: string; nombreCompletoSap: string; puesto: string; gerencia: string; gerenciaGeneral: string }[],
  ): Promise<{ creados: number; actualizados: number }> {
    const programaDestino = this.programaDeLaPeticion();

    const existentes = await this.db
      .select({ id: personal.id, codSap: personal.codSap })
      .from(personal)
      .where(and(isNotNull(personal.codSap), filtroPrograma(personal.tenantId)));
    const porCodSap = new Map(existentes.filter((p) => p.codSap).map((p) => [p.codSap as string, p.id]));

    let creados = 0;
    let actualizados = 0;

    for (let i = 0; i < filas.length; i += TAMANO_LOTE) {
      const lote = filas.slice(i, i + TAMANO_LOTE);

      for (const f of lote) {
        const { nombres, apellidos } = parseNombresCompletos(f.nombreCompletoSap);
        const areaNombre = f.gerencia || f.gerenciaGeneral || null;
        const idExistente = porCodSap.get(f.codSap);

        if (idExistente) {
          await this.db
            .update(personal)
            .set({
              nombres: nombres || f.nombreCompletoSap,
              apellidos: apellidos || '',
              cargo: f.puesto || null,
              areaNombre,
              activo: true,
              updatedAt: sql`now()`,
            })
            .where(eq(personal.id, idExistente));
          actualizados++;
        } else {
          // dni: no hay uno real en esta fuente; se usa el código SAP como
          // identificador provisional. Si por coincidencia ya existiera un
          // `personal` con ese DNI (otra persona registrada a mano), se omite
          // esta fila en vez de fallar todo el lote — no debería pasar en la
          // práctica (los DNI reales son de 8 dígitos; los códigos SAP vistos,
          // de 5-6), pero es más seguro que un error masivo de importación.
          await this.db
            .insert(personal)
            .values({
              dni: f.codSap,
              nombres: nombres || f.nombreCompletoSap,
              apellidos: apellidos || '',
              cargo: f.puesto || null,
              areaNombre,
              codSap: f.codSap,
              programaOrigenId: programaDestino.id,
              activo: true,
            })
            .onConflictDoNothing({ target: [personal.tenantId, personal.dni] });
          creados++;
        }
      }
    }

    return { creados, actualizados };
  }

  /** Para la validación en la cadena: null si el código no está en el listado importado. */
  async buscarPorCodSap(codSap: string): Promise<PersonalSapDto | null> {
    const cod = codSap.trim();
    if (!cod) return null;

    const [row] = await this.db.select(COLUMNAS_SAP).from(personalSap).where(and(eq(personalSap.codSap, cod), filtroPrograma(personalSap.tenantId))).limit(1);

    return row ?? null;
  }

  /**
   * Puestos (posición SAP) y superintendencias distintos del listado importado.
   *
   * El puesto es el punto de entrada de "Datos del Puesto y Personal Evaluado":
   * el monitorista lo elige primero y con él se filtra el buscador de
   * colaboradores. La superintendencia se sirve aparte porque su desplegable
   * debe ofrecer TODAS las del listado, no solo las del puesto elegido (el
   * colaborador puede haber apoyado otra área ese día).
   */
  async listarCatalogos(): Promise<CatalogosSapDto> {
    const [puestos, superintendencias] = await Promise.all([
      this.db
        .selectDistinct({ valor: personalSap.puesto })
        .from(personalSap)
        .where(and(isNotNull(personalSap.puesto), filtroPrograma(personalSap.tenantId)))
        .orderBy(personalSap.puesto),
      this.db
        .selectDistinct({ valor: personalSap.superintendencia })
        .from(personalSap)
        .where(and(isNotNull(personalSap.superintendencia), filtroPrograma(personalSap.tenantId)))
        .orderBy(personalSap.superintendencia),
    ]);

    return {
      puestos: puestos.map((p) => p.valor as string).filter(Boolean),
      superintendencias: superintendencias.map((s) => s.valor as string).filter(Boolean),
    };
  }

  /** Listado paginado y buscable, para la tabla de administración en Personal. */
  async listar(params: ListarPersonalSapParams): Promise<ListarPersonalSapResultado> {
    const pageSize = Math.min(Math.max(params.pageSize ?? 20, 1), 100);
    const page = Math.max(params.page ?? 1, 1);
    const buscar = params.buscar?.trim();

    const condicion = buscar
      ? or(
          ilike(personalSap.codSap, `%${buscar}%`),
          ilike(personalSap.nombreCompletoSap, `%${buscar}%`),
          ilike(personalSap.puesto, `%${buscar}%`),
          ilike(personalSap.superintendencia, `%${buscar}%`),
        )
      : undefined;

    const [{ total }] = await this.db
      .select({ total: sql<number>`count(*)::int` })
      .from(personalSap)
      .where(and(condicion, filtroPrograma(personalSap.tenantId)));

    const items = await this.db
      .select(COLUMNAS_SAP)
      .from(personalSap)
      .where(and(condicion, filtroPrograma(personalSap.tenantId)))
      .orderBy(personalSap.nombreCompletoSap)
      .limit(pageSize)
      .offset((page - 1) * pageSize);

    return { items, total };
  }

  /**
   * Plantilla .xlsx para "Descargar formato": el mismo archivo que el importador
   * espera de vuelta, con los encabezados que busca el parser.
   *
   * Va PRECARGADA con el listado que ya está cargado, no en blanco. La ingeniera
   * Jenny confirmó que entre una entrega y otra las personas son las mismas y lo
   * que cambia son sus áreas / cargos / superintendencias: bajar el listado
   * actual, corregir esas columnas y volver a subirlo es el flujo real. La
   * importación es un upsert por código SAP (ver `importarExcel`), así que
   * volver a subir filas sin cambios no duplica nada.
   *
   * Si todavía no hay nada importado, sale solo con los encabezados y una fila
   * de ejemplo, para que se vea qué forma tiene cada columna.
   */
  async generarPlantillaExcel(): Promise<Buffer> {
    const filas = await this.db
      .select(COLUMNAS_SAP)
      .from(personalSap)
      .where(filtroPrograma(personalSap.tenantId))
      .orderBy(personalSap.nombreCompletoSap);

    const workbook = new ExcelJS.Workbook();
    const hoja = workbook.addWorksheet('Personal SAP');

    const encabezado = hoja.addRow([...ENCABEZADOS_PLANTILLA_SAP]);
    encabezado.font = { bold: true };
    encabezado.eachCell((celda) => {
      celda.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFD9D9D9' } };
      celda.border = { bottom: { style: 'thin' } };
    });

    if (filas.length === 0) {
      hoja.addRow([
        23981,
        'RODRIGUEZ ACOSTA, MARIA LOURDES',
        'Tecnico III Mto Mecanico Procesos',
        'Gerencia General de Operaciones',
        'Gerencia de Mantenimiento',
        'Pta Confiable Chancado Sec/Terc. C2',
      ]);
    } else {
      for (const f of filas) {
        hoja.addRow([
          // El código SAP se escribe como NÚMERO: el parser lo lee con
          // `parseCodSapCelda`, que trunca numéricos y así evita la heurística
          // de fecha-serial que arruinaría códigos como 34541.
          Number.isFinite(Number(f.codSap)) ? Number(f.codSap) : f.codSap,
          f.nombreCompletoSap,
          f.puesto ?? '',
          f.gerenciaGeneral ?? '',
          f.gerencia ?? '',
          f.superintendencia ?? '',
        ]);
      }
    }

    // Anchos generosos: son textos largos ("Gerencia General de Operaciones")
    // y si salen cortados el usuario no ve qué está editando.
    hoja.columns = [
      { width: 12 },
      { width: 42 },
      { width: 38 },
      { width: 34 },
      { width: 34 },
      { width: 38 },
    ].map((c, i) => ({ ...c, key: String(i) }));
    hoja.views = [{ state: 'frozen', ySplit: 1 }];

    const buffer = await workbook.xlsx.writeBuffer();
    return Buffer.from(buffer);
  }

  /** Corrige una fila ya importada (el código SAP no se edita: es la clave). */
  async actualizar(codSap: string, datos: ActualizarPersonalSapDatos): Promise<PersonalSapDto> {
    const cod = codSap.trim();
    const set: Record<string, unknown> = { updatedAt: sql`now()` };
    if (datos.nombreCompletoSap !== undefined) set.nombreCompletoSap = datos.nombreCompletoSap.trim();
    if (datos.puesto !== undefined) set.puesto = datos.puesto?.trim() || null;
    if (datos.gerenciaGeneral !== undefined) set.gerenciaGeneral = datos.gerenciaGeneral?.trim() || null;
    if (datos.gerencia !== undefined) set.gerencia = datos.gerencia?.trim() || null;
    if (datos.superintendencia !== undefined) set.superintendencia = datos.superintendencia?.trim() || null;

    const [row] = await this.db
      .update(personalSap)
      .set(set)
      .where(and(eq(personalSap.codSap, cod), filtroPrograma(personalSap.tenantId)))
      .returning(COLUMNAS_SAP);

    if (!row) throw new NotFoundException(`No existe un registro SAP con código ${cod}.`);

    // Mantiene sincronizado el registro real usado en las cadenas (mismo código
    // SAP): si se corrige el nombre o el puesto aquí, debe reflejarse allá.
    if (datos.nombreCompletoSap !== undefined || datos.puesto !== undefined || datos.gerencia !== undefined || datos.gerenciaGeneral !== undefined) {
      const { nombres, apellidos } = parseNombresCompletos(row.nombreCompletoSap);
      const setPersonal: Record<string, unknown> = { updatedAt: sql`now()` };
      if (datos.nombreCompletoSap !== undefined) {
        setPersonal.nombres = nombres || row.nombreCompletoSap;
        setPersonal.apellidos = apellidos || '';
      }
      if (datos.puesto !== undefined) setPersonal.cargo = row.puesto;
      if (datos.gerencia !== undefined || datos.gerenciaGeneral !== undefined) {
        setPersonal.areaNombre = row.gerencia || row.gerenciaGeneral || null;
      }
      await this.db.update(personal).set(setPersonal).where(and(eq(personal.codSap, cod), filtroPrograma(personal.tenantId)));
    }

    return row;
  }

  /**
   * Elimina la fila de referencia y desactiva (soft-delete, mismo patrón que el
   * resto del módulo) al colaborador correspondiente en `personal`, para que deje
   * de aparecer en el buscador de las cadenas.
   */
  async eliminar(codSap: string): Promise<void> {
    const cod = codSap.trim();
    await this.db.delete(personalSap).where(and(eq(personalSap.codSap, cod), filtroPrograma(personalSap.tenantId)));
    await this.db.update(personal).set({ activo: false, updatedAt: sql`now()` }).where(and(eq(personal.codSap, cod), filtroPrograma(personal.tenantId)));
  }
}
