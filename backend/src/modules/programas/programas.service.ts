import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { eq, ne, and, asc, isNull, inArray } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';

import * as schema from '../../db/schema';
import { agentesMonitoreo, programas, proyectos } from '../../db/schema/proyectos';
import { usuarios } from '../../db/schema/auth';
import { fichaFotos } from '../../db/schema/monitoreo';
import { tiposEquipo } from '../../db/schema/equipos';
import { catalogoOpciones } from '../../db/schema/catalogos';
import { DB } from '../../db/tokens';
import { UpdateProgramaDto } from './dto/update-programa.dto';
import { CrearDemoDto } from './dto/crear-demo.dto';
import { ProgramaContextoService } from './programa-contexto.service';

/** Único rol autorizado a eliminar un programa (ver `eliminarDemo`). */
const ROL_OWNER = 'owner';

export interface ProgramaResponse {
  id: string;
  nombre: string;
  codigo: string;
  ubicacion: string | null;
  responsable: {
    nombres: string;
    apellidos: string;
    email: string;
  } | null;
  /** Entorno de prueba aislado (ver 0073_programas_demo_tenancy.sql). */
  esDemo: boolean;
  /** Programa cuya estructura replica el demo ('SM' | 'CV'); null si no es demo. */
  plantillaCodigo: string | null;
}

/** Resumen de lo que se copió al crear un demo. */
export interface DemoCreadoResponse extends ProgramaResponse {
  copiado: {
    agentes: number;
    tiposEquipo: number;
    catalogoOpciones: number;
  };
}

const SELECT_PROGRAMA = {
  id: programas.id,
  nombre: programas.nombre,
  codigo: programas.codigo,
  ubicacion: programas.ubicacion,
  esDemo: programas.esDemo,
  plantillaCodigo: programas.plantillaCodigo,
  responsableNombres: usuarios.nombres,
  responsableApellidos: usuarios.apellidos,
  responsableEmail: usuarios.email,
};

@Injectable()
export class ProgramasService {
  constructor(
    @Inject(DB)
    private readonly db: PostgresJsDatabase<typeof schema>,
    private readonly contexto: ProgramaContextoService,
  ) {}

  /** Todos los programas activos (SM, CV y los demos), para el selector de espacios. */
  async listar(): Promise<ProgramaResponse[]> {
    const filas = await this.db
      .select(SELECT_PROGRAMA)
      .from(programas)
      .leftJoin(usuarios, eq(programas.responsableUsuarioId, usuarios.id))
      .where(eq(programas.activo, true))
      .orderBy(asc(programas.esDemo), asc(programas.createdAt));
    return filas.map((f) => this._mapear(f));
  }

  /**
   * Crea un entorno DEMO: un programa nuevo, marcado `es_demo`, que replica la
   * ESTRUCTURA de la plantilla (SM o CV) sin traer sus datos operativos.
   *
   * Se copian solo catálogos de referencia, como filas propias del demo
   * (`programa_id = demo`): agentes de higiene, tipos de equipo y opciones de
   * catálogo. NO se copian subproyectos, fichas, equipos, clientes, sedes,
   * personal ni usuarios. Los formularios de las fichas son código del
   * frontend, así que el demo los tiene por el solo hecho de usar la misma
   * plantilla.
   */
  async crearDemo(dto: CrearDemoDto): Promise<DemoCreadoResponse> {
    const codigo = dto.codigo.toUpperCase();
    const plantilla = dto.plantilla.toUpperCase();

    const [existente] = await this.db
      .select({ id: programas.id })
      .from(programas)
      .where(eq(programas.codigo, codigo))
      .limit(1);
    if (existente) {
      throw new ConflictException(`Ya existe un programa con el código ${codigo}.`);
    }

    const [plantillaFila] = await this.db
      .select({ id: programas.id, esDemo: programas.esDemo })
      .from(programas)
      .where(eq(programas.codigo, plantilla))
      .limit(1);
    if (!plantillaFila || plantillaFila.esDemo) {
      throw new NotFoundException(`La plantilla ${plantilla} no está registrada como programa.`);
    }

    const copiado = await this.db.transaction(async (tx) => {
      const [demo] = await tx
        .insert(programas)
        .values({
          nombre: dto.nombre.trim(),
          codigo,
          ubicacion: dto.ubicacion?.trim() || null,
          esDemo: true,
          plantillaCodigo: plantilla,
        })
        .returning({ id: programas.id });

      // Los tres catálogos se copian DEL PROGRAMA PLANTILLA, no de las filas
      // con `programa_id IS NULL`.
      //
      // Antes de la Fase 1 el catálogo compartido eran precisamente esas filas
      // NULL, y había que distinguir a mano: SM copiaba solo lo marcado con
      // `catalogo_san_martin` y CV copiaba todo lo activo, porque resolvía sus
      // agentes por nombre contra el catálogo completo. El backfill de 0087
      // repartió esas filas entre SM y CV y no dejó ninguna en NULL, así que
      // leer de NULL ahora no devolvería nada y un demo nuevo nacería SIN
      // agentes, sin tipos de equipo y sin catálogos.
      //
      // Leer de la plantilla es además lo que un demo significa: una réplica de
      // la estructura de SM o de CV. Y hace innecesario el caso especial de
      // `catalogo_san_martin`, porque las filas del programa plantilla YA son
      // su catálogo.
      const agentesOrigen = await tx
        .select({
          nombre: agentesMonitoreo.nombre,
          clave: agentesMonitoreo.clave,
          descripcion: agentesMonitoreo.descripcion,
          metaPuntosPorDia: agentesMonitoreo.metaPuntosPorDia,
          tipoReferencia: agentesMonitoreo.tipoReferencia,
          catalogoSanMartin: agentesMonitoreo.catalogoSanMartin,
        })
        .from(agentesMonitoreo)
        .where(
          and(
            eq(agentesMonitoreo.programaId, plantillaFila.id),
            eq(agentesMonitoreo.activo, true),
          ),
        );
      if (agentesOrigen.length) {
        await tx
          .insert(agentesMonitoreo)
          .values(agentesOrigen.map((a) => ({ ...a, activo: true, programaId: demo.id })));
      }

      const tiposOrigen = await tx
        .select({ nombre: tiposEquipo.nombre, descripcion: tiposEquipo.descripcion })
        .from(tiposEquipo)
        .where(and(eq(tiposEquipo.programaId, plantillaFila.id), eq(tiposEquipo.activo, true)));
      if (tiposOrigen.length) {
        await tx
          .insert(tiposEquipo)
          .values(tiposOrigen.map((t) => ({ ...t, activo: true, programaId: demo.id })));
      }

      const opcionesOrigen = await tx
        .select({
          campo: catalogoOpciones.campo,
          valor: catalogoOpciones.valor,
          orden: catalogoOpciones.orden,
        })
        .from(catalogoOpciones)
        .where(
          and(
            eq(catalogoOpciones.programaId, plantillaFila.id),
            eq(catalogoOpciones.activo, true),
          ),
        );
      if (opcionesOrigen.length) {
        await tx
          .insert(catalogoOpciones)
          .values(opcionesOrigen.map((o) => ({ ...o, activo: true, programaId: demo.id })));
      }

      return {
        agentes: agentesOrigen.length,
        tiposEquipo: tiposOrigen.length,
        catalogoOpciones: opcionesOrigen.length,
      };
    });

    this.contexto.invalidar();
    const programa = await this.obtenerPorCodigo(codigo);
    return { ...programa, copiado };
  }

  /**
   * Elimina un entorno DEMO y toda su isla de datos. Los catálogos, equipos,
   * clientes y sedes del demo caen por `ON DELETE CASCADE` (0073); proyectos
   * y usuarios tienen `ON DELETE SET NULL`, así que se borran explícitamente
   * para que no queden huérfanos visibles desde la plataforma compartida.
   * SM y CV nunca se borran por esta vía.
   */
  /**
   * Borra un programa demo con toda su isla de datos.
   *
   * `rolNombre` llega del JWT y se vuelve a comprobar aquí aunque el
   * controlador ya use RolesGuard: el borrado es irreversible y arrastra
   * proyectos, fichas, equipos y usuarios por CASCADE, así que no depende de
   * que quien llame haya puesto el guard.
   */
  async eliminarDemo(codigo: string, rolNombre: string | null): Promise<void> {
    if (rolNombre !== ROL_OWNER) {
      throw new ForbiddenException(
        'Solo el dueño de la plataforma puede eliminar un programa.',
      );
    }

    const [programa] = await this.db
      .select({ id: programas.id, esDemo: programas.esDemo, nombre: programas.nombre })
      .from(programas)
      .where(eq(programas.codigo, codigo.toUpperCase()))
      .limit(1);

    if (!programa) {
      throw new NotFoundException(`Programa con código ${codigo} no encontrado.`);
    }
    if (!programa.esDemo) {
      throw new ForbiddenException(
        `${programa.nombre} es un programa permanente y no puede eliminarse.`,
      );
    }

    await this.db.transaction(async (tx) => {
      const proyectosDemo = tx
        .select({ id: proyectos.id })
        .from(proyectos)
        .where(eq(proyectos.programaId, programa.id));
      // ficha_fotos referencia proyectos sin cascade: se limpia antes.
      await tx.delete(fichaFotos).where(inArray(fichaFotos.proyectoId, proyectosDemo));
      await tx.delete(proyectos).where(eq(proyectos.programaId, programa.id));
      await tx.delete(usuarios).where(eq(usuarios.programaId, programa.id));
      await tx.delete(programas).where(eq(programas.id, programa.id));
    });

    this.contexto.invalidar();
  }

  async obtenerPorCodigo(codigo: string): Promise<ProgramaResponse> {
    const [resultado] = await this.db
      .select(SELECT_PROGRAMA)
      .from(programas)
      .leftJoin(usuarios, eq(programas.responsableUsuarioId, usuarios.id))
      .where(eq(programas.codigo, codigo.toUpperCase()))
      .limit(1);

    if (!resultado) {
      throw new NotFoundException(`Programa con código ${codigo} no encontrado.`);
    }

    return this._mapear(resultado);
  }

  async actualizar(
    codigo: string,
    dto: UpdateProgramaDto,
  ): Promise<ProgramaResponse> {
    const [programa] = await this.db
      .select()
      .from(programas)
      .where(eq(programas.codigo, codigo.toUpperCase()))
      .limit(1);

    if (!programa) {
      throw new NotFoundException(`Programa con código ${codigo} no encontrado.`);
    }

    if (dto.codigo && dto.codigo.toUpperCase() !== programa.codigo) {
      const nuevoCodigo = dto.codigo.toUpperCase();
      const [existente] = await this.db
        .select({ id: programas.id })
        .from(programas)
        .where(and(eq(programas.codigo, nuevoCodigo), ne(programas.id, programa.id)))
        .limit(1);

      if (existente) {
        throw new ConflictException(`Ya existe un programa con el código ${nuevoCodigo}.`);
      }
    }

    await this.db
      .update(programas)
      .set({
        nombre: dto.nombre ?? programa.nombre,
        codigo: dto.codigo ? dto.codigo.toUpperCase() : programa.codigo,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(programas.id, programa.id));

    this.contexto.invalidar();
    return this.obtenerPorCodigo(dto.codigo ? dto.codigo.toUpperCase() : programa.codigo);
  }

  private _mapear(row: {
    id: string;
    nombre: string;
    codigo: string;
    ubicacion: string | null;
    esDemo: boolean;
    plantillaCodigo: string | null;
    responsableNombres: string | null;
    responsableApellidos: string | null;
    responsableEmail: string | null;
  }): ProgramaResponse {
    return {
      id: row.id,
      nombre: row.nombre,
      codigo: row.codigo,
      ubicacion: row.ubicacion,
      esDemo: row.esDemo,
      plantillaCodigo: row.plantillaCodigo,
      responsable: row.responsableEmail
        ? {
            nombres: row.responsableNombres ?? '',
            apellidos: row.responsableApellidos ?? '',
            email: row.responsableEmail,
          }
        : null,
    };
  }
}
