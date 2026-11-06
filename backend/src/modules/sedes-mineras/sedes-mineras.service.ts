// ─── sedes-mineras.service.ts ─────────────────────────────────────────────────
import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { and, desc, eq, getTableColumns, inArray, sql } from 'drizzle-orm';
import * as ExcelJS from 'exceljs';
import { db } from '../../db/client';
import { sedesConfigMensual, sedesMineras } from '../../db/schema/proyectos';
import { filtroPrograma, programaActual, programaIdParaNuevo } from '../../common/programa-contexto';
import { CreateSedeDto } from './dto/create-sede.dto';
import { UpdateSedeDto } from './dto/update-sede.dto';
import { GuardarConfigMensualDto } from './dto/config-mensual.dto';
import { parsearExcelSedeIndividual } from './sedes-excel.parser';
import {
  SEDES_CATALOGO_ORDEN,
  SEDES_HEADCOUNT_BASE,
  esSedeCatalogo,
  ordenCatalogo,
} from './sedes-catalogo.constants';

@Injectable()
export class SedesMinérasService {

  private mapSede(row: typeof sedesMineras.$inferSelect) {
    return {
      id: row.id,
      nombre: row.nombre,
      ubicacion: row.ubicacion,
      headcount: row.headcount,
      diasTraslado: row.diasTraslado,
      diasInduccion: row.diasInduccion,
      activa: row.activa,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  private async fetchCatalogoRows() {
    const rows = await db
      .select()
      .from(sedesMineras)
      .where(
        and(
          eq(sedesMineras.activa, true),
          inArray(sedesMineras.nombre, [...SEDES_CATALOGO_ORDEN]),
          filtroPrograma(sedesMineras.programaId),
        ),
      );

    return rows.sort((a, b) => ordenCatalogo(a.nombre) - ordenCatalogo(b.nombre));
  }

  private async fetchIslaDemo(programaId: string) {
    const rows = await db
      .select()
      .from(sedesMineras)
      .where(and(eq(sedesMineras.activa, true), eq(sedesMineras.programaId, programaId)));
    return rows.sort((a, b) => {
      const diff = ordenCatalogo(a.nombre) - ordenCatalogo(b.nombre);
      return diff !== 0 ? diff : a.nombre.localeCompare(b.nombre, 'es');
    });
  }

  /**
   * Lista sedes activas para los selects (cronograma, crear proyecto).
   * Plataforma compartida: solo el catálogo San Martín (las sedes de texto
   * libre de Cerro Verde no deben colarse en SM). Entorno demo: toda su isla,
   * incluidas las creadas a mano desde "Crear nuevo proyecto".
   */
  async listarActivas() {
    const demo = programaActual();
    const rows = demo?.esDemo ? await this.fetchIslaDemo(demo.id) : await this.fetchCatalogoRows();
    return rows.map((r) => ({
      id: r.id,
      nombre: r.nombre,
      ubicacion: r.ubicacion,
      headcount: r.headcount,
      diasTraslado: r.diasTraslado,
      diasInduccion: r.diasInduccion,
    }));
  }

  /** Administración: catálogo San Martín (8 sedes) */
  async listarCatalogo() {
    const rows = await this.fetchCatalogoRows();
    return rows.map((r) => this.mapSede(r));
  }

  /** Config efectiva para un mes: mensual si existe, si no valores base de la sede. */
  async resolverConfigParaMes(sedeId: string, anioMes: string) {
    if (!/^\d{4}-\d{2}$/.test(anioMes)) {
      throw new BadRequestException('anio_mes debe tener formato YYYY-MM.');
    }
    const sede = await this.obtenerPorId(sedeId);
    const [cfg] = await db
      .select()
      .from(sedesConfigMensual)
      .where(
        and(
          eq(sedesConfigMensual.sedeMineraId, sedeId),
          eq(sedesConfigMensual.anioMes, anioMes),
        ),
      )
      .limit(1);

    if (cfg) {
      return {
        anio_mes: anioMes,
        headcount: cfg.headcount,
        dias_traslado: cfg.diasTraslado,
        dias_induccion: cfg.diasInduccion,
        fuente: 'mensual' as const,
        sede_nombre: sede.nombre,
      };
    }

    return {
      anio_mes: anioMes,
      headcount: sede.headcount,
      dias_traslado: sede.diasTraslado,
      dias_induccion: sede.diasInduccion,
      fuente: 'base' as const,
      sede_nombre: sede.nombre,
    };
  }

  async obtenerPorId(id: string) {
    const [row] = await db
      .select()
      .from(sedesMineras)
      .where(eq(sedesMineras.id, id))
      .limit(1);

    if (!row || !row.activa) {
      throw new NotFoundException(`Sede con id ${id} no encontrada.`);
    }
    return this.mapSede(row);
  }

  async crear(dto: CreateSedeDto) {
    const nombre = dto.nombre.trim().toUpperCase();

    if (!esSedeCatalogo(nombre)) {
      throw new BadRequestException(
        `La sede debe pertenecer al catálogo San Martín: ${SEDES_CATALOGO_ORDEN.join(', ')}.`,
      );
    }

    const [existente] = await db
      .select({ id: sedesMineras.id })
      .from(sedesMineras)
      .where(and(sql`upper(${sedesMineras.nombre}) = ${nombre}`, filtroPrograma(sedesMineras.programaId)))
      .limit(1);

    if (existente) {
      throw new ConflictException(`Ya existe una sede con el nombre "${nombre}".`);
    }

    const [creada] = await db
      .insert(sedesMineras)
      .values({
        programaId: programaIdParaNuevo(),
        nombre,
        ubicacion: dto.ubicacion?.trim() || null,
        headcount: dto.headcount ?? SEDES_HEADCOUNT_BASE[nombre as keyof typeof SEDES_HEADCOUNT_BASE] ?? 0,
        diasTraslado: dto.dias_traslado ?? 0,
        diasInduccion: dto.dias_induccion ?? 0,
        activa: true,
      })
      .returning({ ...getTableColumns(sedesMineras) });

    return this.mapSede(creada);
  }

  async actualizar(id: string, dto: UpdateSedeDto) {
    const [actual] = await db
      .select()
      .from(sedesMineras)
      .where(eq(sedesMineras.id, id))
      .limit(1);

    if (!actual) {
      throw new NotFoundException(`Sede con id ${id} no encontrada.`);
    }

    const [actualizada] = await db
      .update(sedesMineras)
      .set({
        ...(dto.ubicacion !== undefined && { ubicacion: dto.ubicacion?.trim() || null }),
        ...(dto.headcount !== undefined && { headcount: dto.headcount }),
        ...(dto.dias_traslado !== undefined && { diasTraslado: dto.dias_traslado }),
        ...(dto.dias_induccion !== undefined && { diasInduccion: dto.dias_induccion }),
        ...(dto.activa !== undefined && { activa: dto.activa }),
        updatedAt: new Date().toISOString(),
      })
      .where(eq(sedesMineras.id, id))
      .returning();

    return this.mapSede(actualizada);
  }

  /**
   * Soft-delete: marca la sede como inactiva.
   * Las FK NOT NULL en proyectos.sede_minera_id impiden eliminar físicamente
   * una sede con proyectos activos, así que simplemente la desactivamos.
   */
  async eliminar(id: string) {
    const [actual] = await db
      .select()
      .from(sedesMineras)
      .where(eq(sedesMineras.id, id))
      .limit(1);

    if (!actual) {
      throw new NotFoundException(`Sede con id ${id} no encontrada.`);
    }

    if (!actual.activa) {
      return { id, eliminado: true, yaEstabaInactiva: true };
    }

    const [actualizada] = await db
      .update(sedesMineras)
      .set({ activa: false, updatedAt: new Date().toISOString() })
      .where(eq(sedesMineras.id, id))
      .returning();

    return { id, eliminado: true, sede: this.mapSede(actualizada) };
  }

  async listarHistorialMensualSede(sedeId: string) {
    await this.obtenerPorId(sedeId);

    const filas = await db
      .select()
      .from(sedesConfigMensual)
      .where(eq(sedesConfigMensual.sedeMineraId, sedeId))
      .orderBy(desc(sedesConfigMensual.anioMes));

    return {
      sede_id: sedeId,
      items: filas.map((f) => ({
        anio_mes: f.anioMes,
        headcount: f.headcount,
        dias_traslado: f.diasTraslado,
        dias_induccion: f.diasInduccion,
        updated_at: f.updatedAt,
      })),
    };
  }

  async guardarConfigSedeMes(
    sedeId: string,
    anioMes: string,
    data: { headcount: number; dias_traslado: number; dias_induccion: number },
  ) {
    if (!/^\d{4}-\d{2}$/.test(anioMes)) {
      throw new BadRequestException('anio_mes debe tener formato YYYY-MM.');
    }

    await this.guardarConfigMensual({
      anio_mes: anioMes,
      items: [{
        sede_id: sedeId,
        headcount: data.headcount,
        dias_traslado: data.dias_traslado,
        dias_induccion: data.dias_induccion,
      }],
    });

    return this.listarHistorialMensualSede(sedeId);
  }

  async guardarConfigMensual(dto: GuardarConfigMensualDto) {
    const ahora = new Date().toISOString();

    await db.transaction(async (tx) => {
      for (const item of dto.items) {
        const [sede] = await tx
          .select()
          .from(sedesMineras)
          .where(eq(sedesMineras.id, item.sede_id))
          .limit(1);

        if (!sede) {
          throw new NotFoundException(`Sede ${item.sede_id} no encontrada.`);
        }

        await tx
          .insert(sedesConfigMensual)
          .values({
            sedeMineraId: item.sede_id,
            anioMes: dto.anio_mes,
            headcount: item.headcount,
            diasTraslado: item.dias_traslado,
            diasInduccion: item.dias_induccion,
          })
          .onConflictDoUpdate({
            target: [sedesConfigMensual.sedeMineraId, sedesConfigMensual.anioMes],
            set: {
              headcount: item.headcount,
              diasTraslado: item.dias_traslado,
              diasInduccion: item.dias_induccion,
              updatedAt: ahora,
            },
          });

        await tx
          .update(sedesMineras)
          .set({
            headcount: item.headcount,
            diasTraslado: item.dias_traslado,
            diasInduccion: item.dias_induccion,
            updatedAt: ahora,
          })
          .where(eq(sedesMineras.id, item.sede_id));
      }
    });

    return { ok: true, anio_mes: dto.anio_mes };
  }

  async importarExcelSede(sedeId: string, buffer: Buffer, anioMesDefault?: string) {
    const sede = await this.obtenerPorId(sedeId);
    const filas = await parsearExcelSedeIndividual(buffer, anioMesDefault);

    let actualizadas = 0;
    for (const fila of filas) {
      await this.guardarConfigSedeMes(sedeId, fila.anioMes, {
        headcount: fila.headcount ?? sede.headcount,
        dias_traslado: fila.diasTraslado ?? sede.diasTraslado,
        dias_induccion: fila.diasInduccion ?? sede.diasInduccion,
      });
      actualizadas++;
    }

    return {
      sede: await this.obtenerPorId(sedeId),
      meses_importados: actualizadas,
      historial: await this.listarHistorialMensualSede(sedeId),
    };
  }

  async generarPlantillaExcelSede(sedeId: string) {
    const sede = await this.obtenerPorId(sedeId);
    const workbook = new ExcelJS.Workbook();
    const sheet = workbook.addWorksheet('historial');

    sheet.columns = [
      { header: 'Mes (YYYY-MM)', key: 'mes', width: 14 },
      { header: 'Headcount', key: 'headcount', width: 12 },
      { header: 'Días de inducción', key: 'induccion', width: 18 },
      { header: 'Días de traslado', key: 'traslado', width: 18 },
    ];
    sheet.getRow(1).font = { bold: true };

    const historial = await this.listarHistorialMensualSede(sedeId);
    if (historial.items.length > 0) {
      for (const h of historial.items) {
        sheet.addRow({
          mes: h.anio_mes,
          headcount: h.headcount,
          induccion: h.dias_induccion,
          traslado: h.dias_traslado,
        });
      }
    } else {
      const mes = new Date().toISOString().slice(0, 7);
      sheet.addRow({
        mes,
        headcount: sede.headcount,
        induccion: sede.diasInduccion,
        traslado: sede.diasTraslado,
      });
    }

    const buffer = await workbook.xlsx.writeBuffer();
    const slug = sede.nombre.toLowerCase().replace(/\s+/g, '-');
    return {
      buffer,
      filename: `sede-${slug}-meses.xlsx`,
    };
  }

  async sembrarCatalogo() {
    const creadas: string[] = [];
    for (const nombre of SEDES_CATALOGO_ORDEN) {
      const [existe] = await db
        .select()
        .from(sedesMineras)
        .where(and(sql`upper(${sedesMineras.nombre}) = ${nombre}`, filtroPrograma(sedesMineras.programaId)))
        .limit(1);

      if (!existe) {
        await db.insert(sedesMineras).values({
          programaId: programaIdParaNuevo(),
          nombre,
          headcount: SEDES_HEADCOUNT_BASE[nombre],
          diasTraslado: 0,
          diasInduccion: 0,
          activa: true,
        });
        creadas.push(nombre);
      } else if (!existe.activa) {
        await db
          .update(sedesMineras)
          .set({ activa: true, headcount: SEDES_HEADCOUNT_BASE[nombre], updatedAt: new Date().toISOString() })
          .where(eq(sedesMineras.id, existe.id));
      }
    }
    return { creadas, sedes: await this.listarCatalogo() };
  }
}
