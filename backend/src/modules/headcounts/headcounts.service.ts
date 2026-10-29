import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import { randomBytes } from 'crypto';
import { and, count, desc, eq, ilike, inArray, or, sql } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '../../db/schema';
import { proyectoHeadcounts, proyectoHeadcountImportaciones } from '../../db/schema/headcounts';
import { proyectos, proyectoPersonal } from '../../db/schema/proyectos';
import { personal, usuarios } from '../../db/schema/auth';
import { DB } from '../../db/tokens';
import { parseNombresCompletos, parseFechaIngresoDb } from '../../common/excel/excel-parsing.util';
import { parsearExcelHeadcounts, leerVistaPreviaExcel } from './headcounts-excel.parser';
import type { FilaHeadcountExcel, VistaPreviaExcel } from './headcounts-excel.parser';
import type { QueryHeadcountsDto } from './dto/query-headcounts.dto';

export interface ImportarHeadcountsResultado {
  total: number;
  creados: number;
  actualizados: number;
  omitidos: number;
  importacionId: string;
}

export interface SincronizarPersonalResultado {
  total: number;
  personalCreados: number;
  personalAsignados: number;
  yaAsignados: number;
  sinDni: number;
}

const UPLOAD_DIR = path.join(process.cwd(), 'uploads', 'headcounts');

@Injectable()
export class HeadcountsService {
  constructor(
    @Inject(DB)
    private readonly db: PostgresJsDatabase<typeof schema>,
  ) {}

  private async verificarProyecto(proyectoId: string): Promise<void> {
    const [proyecto] = await this.db
      .select({ id: proyectos.id })
      .from(proyectos)
      .where(eq(proyectos.id, proyectoId));
    if (!proyecto) {
      throw new NotFoundException('Proyecto no encontrado.');
    }
  }

  private _datosDesdeFila(fila: FilaHeadcountExcel) {
    const { nombres, apellidos } = parseNombresCompletos(fila.nombresCompletos);
    return {
      nombres: nombres.slice(0, 100) || null,
      apellidos: apellidos.slice(0, 100) || null,
      nombresCompletos: fila.nombresCompletos.trim().slice(0, 200),
      cargo: (fila.cargo || '').slice(0, 150) || null,
      areaNombre: (fila.area || '').slice(0, 150) || null,
      subAreaNombre: (fila.subArea || '').slice(0, 150) || null,
      contrato: (fila.contrato || '').slice(0, 200) || null,
      frente: (fila.frente || '').slice(0, 100) || null,
      guardiaSap: (fila.guardiaSap || '').slice(0, 100) || null,
      turno: (fila.turno || '').slice(0, 100) || null,
      grupo: (fila.grupo || '').slice(0, 100) || null,
      grupo2: (fila.grupo2 || '').slice(0, 100) || null,
      fechaIngreso: parseFechaIngresoDb(fila.fechaIngreso),
      procedencia: (fila.procedencia || '').slice(0, 150) || null,
      distrito: (fila.distrito || '').slice(0, 150) || null,
    };
  }

  async importarExcel(
    proyectoId: string,
    buffer: Buffer,
    nombreArchivo: string,
    usuarioId: string | null,
  ): Promise<ImportarHeadcountsResultado> {
    await this.verificarProyecto(proyectoId);

    const filas = await parsearExcelHeadcounts(buffer);

    const existentes = await this.db
      .select({
        id: proyectoHeadcounts.id,
        dni: proyectoHeadcounts.dni,
        codSap: proyectoHeadcounts.codSap,
      })
      .from(proyectoHeadcounts)
      .where(eq(proyectoHeadcounts.proyectoId, proyectoId));

    const porDni = new Map<string, string>();
    const porSap = new Map<string, string>();
    for (const e of existentes) {
      if (e.dni) porDni.set(e.dni, e.id);
      else if (e.codSap) porSap.set(e.codSap, e.id);
    }

    let creados = 0;
    let actualizados = 0;
    let omitidos = 0;
    const idsAfectados: string[] = [];

    for (const fila of filas) {
      if (!fila.nombresCompletos || (!fila.dni && !fila.codSap)) {
        omitidos++;
        continue;
      }

      const datos = this._datosDesdeFila(fila);
      const idExistente = fila.dni ? porDni.get(fila.dni) : porSap.get(fila.codSap);

      if (idExistente) {
        await this.db
          .update(proyectoHeadcounts)
          .set({
            ...datos,
            dni: fila.dni || null,
            codSap: fila.codSap || null,
            activo: true,
            updatedAt: sql`now()`,
          })
          .where(eq(proyectoHeadcounts.id, idExistente));
        idsAfectados.push(idExistente);
        actualizados++;
      } else {
        const [insertado] = await this.db
          .insert(proyectoHeadcounts)
          .values({
            proyectoId,
            dni: fila.dni || null,
            codSap: fila.codSap || null,
            ...datos,
            activo: true,
          })
          .returning({ id: proyectoHeadcounts.id });
        if (insertado) {
          if (fila.dni) porDni.set(fila.dni, insertado.id);
          else if (fila.codSap) porSap.set(fila.codSap, insertado.id);
          idsAfectados.push(insertado.id);
          creados++;
        } else {
          omitidos++;
        }
      }
    }

    const archivoUrl = this._guardarArchivoExcel(proyectoId, buffer);

    const [importacion] = await this.db
      .insert(proyectoHeadcountImportaciones)
      .values({
        proyectoId,
        archivoUrl,
        nombreOriginal: nombreArchivo.slice(0, 255),
        usuarioId,
        totalFilas: filas.length,
        creados,
        actualizados,
        omitidos,
      })
      .returning({ id: proyectoHeadcountImportaciones.id });

    if (idsAfectados.length > 0) {
      await this.db
        .update(proyectoHeadcounts)
        .set({ importacionId: importacion.id })
        .where(
          and(
            eq(proyectoHeadcounts.proyectoId, proyectoId),
            inArray(proyectoHeadcounts.id, idsAfectados),
          ),
        );
    }

    return { total: filas.length, creados, actualizados, omitidos, importacionId: importacion.id };
  }

  private _guardarArchivoExcel(proyectoId: string, buffer: Buffer): string {
    const dir = path.join(UPLOAD_DIR, proyectoId);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true });
    }
    const nombreArchivo = `${Date.now()}-${randomBytes(8).toString('hex')}.xlsx`;
    fs.writeFileSync(path.join(dir, nombreArchivo), buffer);
    return `/uploads/headcounts/${proyectoId}/${nombreArchivo}`;
  }

  async listarImportaciones(proyectoId: string) {
    await this.verificarProyecto(proyectoId);

    return this.db
      .select({
        id: proyectoHeadcountImportaciones.id,
        nombreOriginal: proyectoHeadcountImportaciones.nombreOriginal,
        totalFilas: proyectoHeadcountImportaciones.totalFilas,
        creados: proyectoHeadcountImportaciones.creados,
        actualizados: proyectoHeadcountImportaciones.actualizados,
        omitidos: proyectoHeadcountImportaciones.omitidos,
        createdAt: proyectoHeadcountImportaciones.createdAt,
        usuarioNombres: usuarios.nombres,
        usuarioApellidos: usuarios.apellidos,
      })
      .from(proyectoHeadcountImportaciones)
      .leftJoin(usuarios, eq(proyectoHeadcountImportaciones.usuarioId, usuarios.id))
      .where(eq(proyectoHeadcountImportaciones.proyectoId, proyectoId))
      .orderBy(desc(proyectoHeadcountImportaciones.createdAt));
  }

  private async obtenerImportacion(proyectoId: string, importacionId: string) {
    await this.verificarProyecto(proyectoId);

    const [importacion] = await this.db
      .select()
      .from(proyectoHeadcountImportaciones)
      .where(
        and(
          eq(proyectoHeadcountImportaciones.id, importacionId),
          eq(proyectoHeadcountImportaciones.proyectoId, proyectoId),
        ),
      );

    if (!importacion) {
      throw new NotFoundException('Importación no encontrada.');
    }
    return importacion;
  }

  async obtenerArchivoImportacion(
    proyectoId: string,
    importacionId: string,
  ): Promise<{ buffer: Buffer; nombreOriginal: string }> {
    const importacion = await this.obtenerImportacion(proyectoId, importacionId);

    const ruta = path.join(process.cwd(), importacion.archivoUrl.replace(/^\//, ''));
    if (!fs.existsSync(ruta)) {
      throw new NotFoundException('El archivo original no se encuentra disponible.');
    }

    return { buffer: fs.readFileSync(ruta), nombreOriginal: importacion.nombreOriginal };
  }

  async previsualizarImportacion(proyectoId: string, importacionId: string): Promise<VistaPreviaExcel> {
    const importacion = await this.obtenerImportacion(proyectoId, importacionId);

    const ruta = path.join(process.cwd(), importacion.archivoUrl.replace(/^\//, ''));
    if (!fs.existsSync(ruta)) {
      throw new NotFoundException('El archivo original no se encuentra disponible.');
    }

    const buffer = fs.readFileSync(ruta);
    return leerVistaPreviaExcel(buffer);
  }

  async listar(proyectoId: string, filtros: QueryHeadcountsDto) {
    await this.verificarProyecto(proyectoId);

    const condiciones = [eq(proyectoHeadcounts.proyectoId, proyectoId)];

    if (filtros.area) condiciones.push(eq(proyectoHeadcounts.areaNombre, filtros.area));
    if (filtros.subArea) condiciones.push(eq(proyectoHeadcounts.subAreaNombre, filtros.subArea));
    if (filtros.frente) condiciones.push(eq(proyectoHeadcounts.frente, filtros.frente));
    if (filtros.guardiaSap) condiciones.push(eq(proyectoHeadcounts.guardiaSap, filtros.guardiaSap));
    if (filtros.turno) condiciones.push(eq(proyectoHeadcounts.turno, filtros.turno));
    if (filtros.grupo) condiciones.push(eq(proyectoHeadcounts.grupo, filtros.grupo));
    if (filtros.contrato) condiciones.push(eq(proyectoHeadcounts.contrato, filtros.contrato));

    if (filtros.activo === 'true') condiciones.push(eq(proyectoHeadcounts.activo, true));
    else if (filtros.activo === 'false') condiciones.push(eq(proyectoHeadcounts.activo, false));

    if (filtros.busqueda) {
      const termino = `%${filtros.busqueda}%`;
      condiciones.push(
        or(
          ilike(proyectoHeadcounts.nombresCompletos, termino),
          ilike(proyectoHeadcounts.dni, termino),
          ilike(proyectoHeadcounts.codSap, termino),
        )!,
      );
    }

    return this.db
      .select()
      .from(proyectoHeadcounts)
      .where(and(...condiciones))
      .orderBy(proyectoHeadcounts.apellidos, proyectoHeadcounts.nombres);
  }

  async resumen(proyectoId: string) {
    await this.verificarProyecto(proyectoId);

    const [{ total }] = await this.db
      .select({ total: count(proyectoHeadcounts.id) })
      .from(proyectoHeadcounts)
      .where(eq(proyectoHeadcounts.proyectoId, proyectoId));

    const [{ activos }] = await this.db
      .select({ activos: count(proyectoHeadcounts.id) })
      .from(proyectoHeadcounts)
      .where(and(eq(proyectoHeadcounts.proyectoId, proyectoId), eq(proyectoHeadcounts.activo, true)));

    const porArea = await this.db
      .select({ area: proyectoHeadcounts.areaNombre, cantidad: count(proyectoHeadcounts.id) })
      .from(proyectoHeadcounts)
      .where(and(eq(proyectoHeadcounts.proyectoId, proyectoId), eq(proyectoHeadcounts.activo, true)))
      .groupBy(proyectoHeadcounts.areaNombre);

    const porContrato = await this.db
      .select({ contrato: proyectoHeadcounts.contrato, cantidad: count(proyectoHeadcounts.id) })
      .from(proyectoHeadcounts)
      .where(and(eq(proyectoHeadcounts.proyectoId, proyectoId), eq(proyectoHeadcounts.activo, true)))
      .groupBy(proyectoHeadcounts.contrato);

    return {
      total,
      activos,
      porArea: porArea.map((r) => ({ area: r.area ?? 'Sin área', cantidad: r.cantidad })),
      porContrato: porContrato.map((r) => ({ contrato: r.contrato ?? 'Sin contrato', cantidad: r.cantidad })),
    };
  }

  async eliminar(proyectoId: string, headcountId: string): Promise<void> {
    await this.verificarProyecto(proyectoId);

    const [registro] = await this.db
      .select({ id: proyectoHeadcounts.id })
      .from(proyectoHeadcounts)
      .where(and(eq(proyectoHeadcounts.id, headcountId), eq(proyectoHeadcounts.proyectoId, proyectoId)));

    if (!registro) {
      throw new NotFoundException('Registro de headcount no encontrado.');
    }

    await this.db.delete(proyectoHeadcounts).where(eq(proyectoHeadcounts.id, headcountId));
  }

  /**
   * Crea/reutiliza registros en `personal` para el padrón importado (por DNI) y los
   * asigna al proyecto en `proyecto_personal`, para que aparezcan en "Personal asignado".
   * Las filas sin DNI no pueden vincularse (personal.dni es obligatorio y único).
   */
  async sincronizarConPersonal(proyectoId: string, usuarioId: string | null): Promise<SincronizarPersonalResultado> {
    const [proyecto] = await this.db
      .select({ id: proyectos.id, sedeMineraId: proyectos.sedeMineraId, tenantId: proyectos.tenantId })
      .from(proyectos)
      .where(eq(proyectos.id, proyectoId));
    if (!proyecto) {
      throw new NotFoundException('Proyecto no encontrado.');
    }

    const filas = await this.db
      .select()
      .from(proyectoHeadcounts)
      .where(and(eq(proyectoHeadcounts.proyectoId, proyectoId), eq(proyectoHeadcounts.activo, true)));

    let personalCreados = 0;
    let personalAsignados = 0;
    let yaAsignados = 0;
    let sinDni = 0;
    const hoy = new Date().toISOString().slice(0, 10);

    for (const fila of filas) {
      if (!fila.dni) {
        sinDni++;
        continue;
      }

      let personalId: string;
      const [existente] = await this.db
        .select({ id: personal.id })
        .from(personal)
        .where(and(eq(personal.dni, fila.dni), eq(personal.tenantId, proyecto.tenantId)));

      if (existente) {
        personalId = existente.id;
      } else {
        const [creado] = await this.db
          .insert(personal)
          .values({
            dni: fila.dni,
            nombres: fila.nombres || fila.nombresCompletos.slice(0, 100),
            apellidos: fila.apellidos || '',
            nombresCompletos: fila.nombresCompletos,
            cargo: fila.cargo,
            areaNombre: fila.areaNombre,
            subAreaNombre: fila.subAreaNombre,
            codSap: fila.codSap,
            frente: fila.frente,
            guardiaSap: fila.guardiaSap,
            turno: fila.turno,
            grupo: fila.grupo,
            grupo2: fila.grupo2,
            fechaIngreso: fila.fechaIngreso,
            sedeId: proyecto.sedeMineraId,
            disponibilidad: 'disponible',
            activo: true,
          })
          .returning({ id: personal.id });
        personalId = creado.id;
        personalCreados++;
      }

      const [asignacionActiva] = await this.db
        .select({ id: proyectoPersonal.id })
        .from(proyectoPersonal)
        .where(
          and(
            eq(proyectoPersonal.proyectoId, proyectoId),
            eq(proyectoPersonal.personalId, personalId),
            sql`${proyectoPersonal.fechaDesasignacion} IS NULL`,
          ),
        );

      if (asignacionActiva) {
        yaAsignados++;
        continue;
      }

      await this.db.insert(proyectoPersonal).values({
        proyectoId,
        personalId,
        rolEnProyecto: fila.cargo,
        fechaAsignacion: hoy,
        asignadoPor: usuarioId,
      });
      personalAsignados++;
    }

    return { total: filas.length, personalCreados, personalAsignados, yaAsignados, sinDni };
  }
}
