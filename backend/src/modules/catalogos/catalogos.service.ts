import { BadRequestException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { and, asc, eq, sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { isUUID } from 'class-validator';
import * as schema from '../../db/schema';
import { DB } from '../../db/tokens';
import { filtroPrograma, programaIdParaNuevo } from '../../common/programa-contexto';
import type { CrearOpcionCatalogoDto } from './dto/crear-opcion-catalogo.dto';
import type { ActualizarOpcionCatalogoDto } from './dto/actualizar-opcion-catalogo.dto';
import { exportarFilas, leerEstadoExcel, leerFilas } from './libro-catalogos';

const { catalogoOpciones, auditoriaAcciones } = schema;
type Bd = PostgresJsDatabase<typeof schema>;
type Tx = Parameters<Parameters<Bd['transaction']>[0]>[0];
type Opcion = typeof catalogoOpciones.$inferSelect;
const COLUMNAS = ['id', 'campo', 'valor', 'orden', 'activo'];

@Injectable()
export class CatalogosService {
  constructor(@Inject(DB) private readonly db: Bd) {}

  listarPorCampo(campo: string, incluirInactivas = false) {
    return this.db.select().from(catalogoOpciones).where(and(
      filtroPrograma(catalogoOpciones.programaId),
      eq(catalogoOpciones.campo, campo),
      incluirInactivas ? undefined : eq(catalogoOpciones.activo, true),
    )).orderBy(asc(catalogoOpciones.orden), asc(catalogoOpciones.valor));
  }

  listarTodos() {
    return this.db.select().from(catalogoOpciones).where(filtroPrograma(catalogoOpciones.programaId))
      .orderBy(asc(catalogoOpciones.campo), asc(catalogoOpciones.orden), asc(catalogoOpciones.valor));
  }

  crear(campo: string, dto: CrearOpcionCatalogoDto, usuarioId: string | null) {
    return this.db.transaction((tx) => this.crearEn(tx, campo, dto, usuarioId));
  }

  actualizar(id: string, dto: ActualizarOpcionCatalogoDto, usuarioId: string | null = null) {
    return this.db.transaction(async (tx) => {
      const previo = await this.obtenerEn(tx, id);
      return this.actualizarEn(tx, previo, dto, usuarioId);
    });
  }

  async eliminar(id: string, usuarioId: string | null = null) {
    await this.actualizar(id, { activo: false }, usuarioId);
    return { eliminado: true, id };
  }

  async exportar(usuarioId: string | null) {
    const filas = await this.listarTodos();
    const buffer = await exportarFilas('Catálogos', ['ID', 'Campo', 'Valor', 'Orden', 'Activo'],
      filas.map((o) => [o.id, o.campo, o.valor, o.orden, o.activo ? 'Sí' : 'No']));
    await this.auditar(this.db, 'exportar', usuarioId, null, null, { cantidad: filas.length });
    return buffer;
  }

  async importar(buffer: Buffer, usuarioId: string | null) {
    const filas = await leerFilas(buffer, 'Catálogos', ['campo', 'valor'], COLUMNAS, 500);
    if (!filas.length) throw new BadRequestException('El Excel no contiene registros.');
    return this.db.transaction(async (tx) => {
      // Serializa dos importaciones del mismo espacio, incluso cuando insertan opciones nuevas.
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('catalogos.maestros'), hashtext(${programaIdParaNuevo()}))`);
      let creadas = 0;
      let actualizadas = 0;
      const ids = new Set<string>();
      for (const { numero, datos } of filas) {
        try {
          this.validar(datos.campo, datos.valor);
          const orden = datos.orden ? Number(datos.orden) : undefined;
          if (orden !== undefined && (!/^-?\d+$/.test(datos.orden) || orden < -2147483648 || orden > 2147483647)) {
            throw new BadRequestException('El orden debe ser un número entero válido.');
          }
          const activo = leerEstadoExcel(datos.activo);
          if (datos.id && !isUUID(datos.id)) throw new BadRequestException('El ID no es válido.');
          const identificador = datos.id || JSON.stringify([datos.campo, datos.valor]);
          if (ids.has(identificador)) throw new BadRequestException('El registro está repetido.');
          ids.add(identificador);
          const previo = datos.id
            ? await this.obtenerEn(tx, datos.id)
            : await this.buscarValor(tx, datos.campo, datos.valor);
          if (previo) {
            if (previo.campo !== datos.campo) throw new BadRequestException('El ID pertenece a otro campo de catálogo.');
            await this.actualizarEn(tx, previo, { valor: datos.valor, orden, activo }, usuarioId);
            actualizadas++;
          } else {
            await this.crearEn(tx, datos.campo, { valor: datos.valor, orden, activo }, usuarioId);
            creadas++;
          }
        } catch (e) {
          if (e instanceof BadRequestException || e instanceof NotFoundException) {
            throw new BadRequestException(`Fila ${numero}. ${e.message}`);
          }
          throw e;
        }
      }
      const resultado = { creadas, actualizadas };
      await this.auditar(tx, 'importar', usuarioId, null, null, resultado);
      return resultado;
    });
  }

  private validar(campo: string, valor: string) {
    if (!/^[a-zA-Z0-9_][a-zA-Z0-9_-]{0,99}$/.test(campo) ||
        ['__proto__', 'prototype', 'constructor'].includes(campo) || !valor || valor.length > 300) {
      throw new BadRequestException('El campo o el valor de catálogo no es válido.');
    }
    if (campo === 'cv_nrr' && !/^\d+(?:[.,]\d+)?$/.test(valor)) {
      throw new BadRequestException('El NRR debe ser un número en dB. Escribe el valor sin unidades.');
    }
  }

  private async crearEn(tx: Tx, campo: string, dto: CrearOpcionCatalogoDto & { activo?: boolean }, usuarioId: string | null) {
    const valor = dto.valor.trim();
    this.validar(campo, valor);
    const [nueva] = await tx.insert(catalogoOpciones).values({
      campo, valor, orden: dto.orden ?? 0, activo: dto.activo ?? true,
      creadoPor: usuarioId, programaId: programaIdParaNuevo(),
    }).onConflictDoNothing().returning();
    if (!nueva) throw new BadRequestException('Ya existe esa opción en este catálogo.');
    await this.auditar(tx, 'crear', usuarioId, nueva.id, null, nueva);
    return nueva;
  }

  private async actualizarEn(tx: Tx, previo: Opcion, dto: ActualizarOpcionCatalogoDto, usuarioId: string | null) {
    const valor = dto.valor?.trim() ?? previo.valor;
    this.validar(previo.campo, valor);
    const datos = { valor, activo: dto.activo ?? previo.activo, orden: dto.orden ?? previo.orden };
    if (datos.valor === previo.valor && datos.activo === previo.activo && datos.orden === previo.orden) return previo;
    let actualizado: Opcion;
    try {
      [actualizado] = await tx.update(catalogoOpciones).set({ ...datos, updatedAt: new Date().toISOString() })
        .where(and(eq(catalogoOpciones.id, previo.id), filtroPrograma(catalogoOpciones.programaId))).returning();
    } catch (e) {
      const pg = e as { code?: string; cause?: { code?: string } };
      if (pg.code === '23505' || pg.cause?.code === '23505') throw new BadRequestException('Ya existe esa opción en este catálogo.');
      throw e;
    }
    await this.auditar(tx, datos.activo === previo.activo ? 'modificar' : datos.activo ? 'reactivar' : 'desactivar',
      usuarioId, previo.id, previo, actualizado);
    return actualizado;
  }

  private async obtenerEn(tx: Tx, id: string) {
    const [row] = await tx.select().from(catalogoOpciones)
      .where(and(eq(catalogoOpciones.id, id), filtroPrograma(catalogoOpciones.programaId))).for('update');
    if (!row) throw new NotFoundException('Opción de catálogo no encontrada.');
    return row;
  }

  private async buscarValor(tx: Tx, campo: string, valor: string) {
    const [row] = await tx.select().from(catalogoOpciones).where(and(
      eq(catalogoOpciones.campo, campo), eq(catalogoOpciones.valor, valor), filtroPrograma(catalogoOpciones.programaId),
    )).for('update');
    return row;
  }

  private async auditar(db: Bd | Tx, accion: string, usuarioId: string | null, id: string | null, antes: unknown, despues: object) {
    await db.insert(auditoriaAcciones).values({
      usuarioId, accion: `catalogos.${accion}`, tablaAfectada: 'catalogo_opciones', registroId: id,
      datosAntes: antes, datosDespues: { ...despues, programaId: programaIdParaNuevo() },
    });
  }
}
