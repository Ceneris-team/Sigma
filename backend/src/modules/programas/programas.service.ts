import {
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { eq, and, asc, isNull, inArray } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';

import * as schema from '../../db/schema';
import { agentesMonitoreo, programas, proyectos } from '../../db/schema/proyectos';
import { usuarios } from '../../db/schema/auth';
import { fichaFotos } from '../../db/schema/monitoreo';
import { tiposEquipo } from '../../db/schema/equipos';
import { catalogoOpciones } from '../../db/schema/catalogos';
import { DB } from '../../db/tokens';
import { exigirAdministrarPrograma, type Actor } from '../../common/acceso-programa';
import { UpdateProgramaDto } from './dto/update-programa.dto';
import { CrearDemoDto } from './dto/crear-demo.dto';
import { CrearProgramaDto } from './dto/crear-programa.dto';
import { ProgramaContextoService } from './programa-contexto.service';
import { ConfiguracionEspacioService } from '../configuracion-espacio/configuracion-espacio.service';

/** Único rol autorizado a eliminar un programa (ver `eliminarDemo`). */
const ROL_OWNER = 'owner';

type Db = PostgresJsDatabase<typeof schema>;
type Ejecutor = Parameters<Parameters<Db['transaction']>[0]>[0];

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
  /** Familia de fichas y exportación (0093): SM ⇒ PDF, CV ⇒ Excel. */
  presetFicha: 'SM' | 'CV' | null;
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
  presetFicha: programas.presetFicha,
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
    private readonly configuracion: ConfiguracionEspacioService,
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
          // Un demo replica la estructura de su plantilla, preset incluido.
          presetFicha: plantilla as 'SM' | 'CV',
          icono: dto.icono ?? (plantilla === 'CV' ? 'park' : 'location_city'),
          estado: 'en_construccion',
        })
        .returning({ id: programas.id });

      const resumen = await this._copiarCatalogos(tx, plantillaFila.id, demo.id);
      // Visibilidad y agentes de la plantilla (0094/0095); módulos, los
      // elegidos o, si no se eligió nada, los de la plantilla.
      await this.configuracion.sembrarPrograma(tx, demo.id, {
        baseProgramaId: plantillaFila.id,
        modulos: dto.modulos,
      });
      return resumen;
    });

    this.contexto.invalidar();
    const programa = await this.obtenerPorCodigo(codigo);
    return { ...programa, copiado };
  }

  /**
   * POST /programas — crea un programa REAL (no demo), p. ej. MINSUR, sin
   * tocar código ni SQL.
   *
   * El preset dice de qué programa base se copia el catálogo: SM o CV. Se
   * copian solo los catálogos de referencia (agentes, tipos de equipo,
   * opciones de desplegables), igual que un demo; ningún dato operativo.
   * Después se siembran módulos, visibilidad por rol y agentes elegidos.
   *
   * Todo en una transacción: si la elección de módulos rompe una dependencia
   * (422) o se pide un agente que el preset no tiene, no queda programa a
   * medias. Un programa real no se puede borrar por el API (`eliminarDemo`
   * solo acepta demos): uno creado por error se marca `estado = inactivo`.
   */
  async crearPrograma(dto: CrearProgramaDto): Promise<DemoCreadoResponse> {
    const codigo = dto.codigo.toUpperCase();
    const preset = dto.presetFicha;

    const [existente] = await this.db
      .select({ id: programas.id })
      .from(programas)
      .where(eq(programas.codigo, codigo))
      .limit(1);
    if (existente) {
      throw new ConflictException(`Ya existe un programa con el código ${codigo}.`);
    }

    // El programa base de un preset es el que lleva su código (SM o CV). El
    // código ya no cambia (ver `actualizar`), pero se comprueba también el
    // preset: copiar el catálogo de la otra familia daría fichas SM con
    // agentes de CV, o al revés.
    const [base] = await this.db
      .select({ id: programas.id, esDemo: programas.esDemo, presetFicha: programas.presetFicha })
      .from(programas)
      .where(eq(programas.codigo, preset))
      .limit(1);
    if (!base || base.esDemo || base.presetFicha !== preset) {
      throw new NotFoundException(`El programa base ${preset} no está registrado.`);
    }

    const copiado = await this.db.transaction(async (tx) => {
      const [nuevo] = await tx
        .insert(programas)
        .values({
          nombre: dto.nombre.trim(),
          codigo,
          ubicacion: dto.ubicacion?.trim() || null,
          esDemo: false,
          presetFicha: preset,
          ...(dto.icono ? { icono: dto.icono } : {}),
          ...(dto.colorRgb ? { colorRgb: dto.colorRgb.replace(/\s+/g, '').split(',').join(', ') } : {}),
        })
        .returning({ id: programas.id });

      const resumen = await this._copiarCatalogos(tx, base.id, nuevo.id);
      await this.configuracion.sembrarPrograma(tx, nuevo.id, {
        baseProgramaId: base.id,
        modulos: dto.modulos,
        agentes: dto.agentes,
      });
      return resumen;
    });

    this.contexto.invalidar();
    const programa = await this.obtenerPorCodigo(codigo);
    return { ...programa, copiado };
  }

  /**
   * Copia a `destinoId` los catálogos de referencia ACTIVOS de `origenId`:
   * agentes de higiene, tipos de equipo y opciones de catálogo, como filas
   * propias del destino. Nada operativo.
   */
  private async _copiarCatalogos(tx: Ejecutor, origenId: string, destinoId: string) {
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
          eq(agentesMonitoreo.programaId, origenId),
          eq(agentesMonitoreo.activo, true),
        ),
      );
    if (agentesOrigen.length) {
      await tx
        .insert(agentesMonitoreo)
        .values(agentesOrigen.map((a) => ({ ...a, activo: true, programaId: destinoId })));
    }

    const tiposOrigen = await tx
      .select({ nombre: tiposEquipo.nombre, descripcion: tiposEquipo.descripcion })
      .from(tiposEquipo)
      .where(and(eq(tiposEquipo.programaId, origenId), eq(tiposEquipo.activo, true)));
    if (tiposOrigen.length) {
      await tx
        .insert(tiposEquipo)
        .values(tiposOrigen.map((t) => ({ ...t, activo: true, programaId: destinoId })));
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
          eq(catalogoOpciones.programaId, origenId),
          eq(catalogoOpciones.activo, true),
        ),
      );
    if (opcionesOrigen.length) {
      await tx
        .insert(catalogoOpciones)
        .values(opcionesOrigen.map((o) => ({ ...o, activo: true, programaId: destinoId })));
    }

    return {
      agentes: agentesOrigen.length,
      tiposEquipo: tiposOrigen.length,
      catalogoOpciones: opcionesOrigen.length,
    };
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
    actor: Actor,
  ): Promise<ProgramaResponse> {
    const [programa] = await this.db
      .select()
      .from(programas)
      .where(eq(programas.codigo, codigo.toUpperCase()))
      .limit(1);

    if (!programa) {
      throw new NotFoundException(`Programa con código ${codigo} no encontrado.`);
    }
    // Una administradora de CV renombra CV; SM o MINSUR, no.
    exigirAdministrarPrograma(actor, { id: programa.id as string, nombre: programa.nombre as string });

    // El código es el identificador estable del programa: lo usan las URLs
    // del API, el `plantilla_codigo` de los demos y `crearPrograma` para
    // encontrar el programa base de un preset. Renombrar SM dejaba sin base a
    // todo programa nuevo con preset SM. Se fija al crear y no cambia.
    if (dto.codigo !== undefined && dto.codigo.toUpperCase() !== programa.codigo) {
      throw new UnprocessableEntityException(
        `El código de un programa no se puede cambiar (${programa.codigo}). Solo el nombre es editable.`,
      );
    }

    await this.db
      .update(programas)
      .set({
        nombre: dto.nombre ?? programa.nombre,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(programas.id, programa.id));

    this.contexto.invalidar();
    return this.obtenerPorCodigo(programa.codigo);
  }

  private _mapear(row: {
    id: string;
    nombre: string;
    codigo: string;
    ubicacion: string | null;
    esDemo: boolean;
    plantillaCodigo: string | null;
    presetFicha: 'SM' | 'CV' | null;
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
      presetFicha: row.presetFicha,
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
