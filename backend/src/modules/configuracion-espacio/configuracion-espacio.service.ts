import { IdentidadService } from '../identidad/identidad.service';
import type { Identidad } from '../identidad/identidad.dto';
import {
  BadRequestException,
  ForbiddenException,
  Inject,
  Injectable,
  Logger,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { unlink } from 'fs/promises';
import { basename, join } from 'path';
import { and, asc, desc, eq, inArray, or, sql } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';

import * as schema from '../../db/schema';
import {
  agentesMonitoreo,
  presetsFicha,
  programas,
  proyectos,
} from '../../db/schema/proyectos';
import { fichasMonitoreo } from '../../db/schema/monitoreo';
import { auditoriaAcciones, roles, usuarios } from '../../db/schema/auth';
import {
  moduloDependencias,
  notificacionesEspacio,
  modulos,
  programaAgentes,
  programaModulos,
  programaRolModulos,
} from '../../db/schema/configuracion';
import { organizaciones } from '../../db/schema/organizaciones';
import { planesConfigurados } from '../usuarios/cupo-usuarios';
import { permitidosDelPlan } from './politica-modulos';
import { DB } from '../../db/tokens';
import { archivoProtegidoSql } from '../retencion/archivo-protegido';
import {
  esMiembroDelPrograma,
  exigirAdministrarPrograma,
  type Actor,
} from '../../common/acceso-programa';
import { rolComplementario, rolesEfectivos } from '../../common/roles-hibridos';
import {
  formatoExportPermitido,
  formatoPrimarioDeMotor,
  modulosCompatiblesConPreset,
  validarModulosActivos,
  type FormatoExport,
} from './reglas-configuracion';
import type { MotorExport } from '../../common/preset-programa';
import { ModulosActivosService } from './modulos-activos.service';
import { ActualizarEspacioDto } from './dto/actualizar-espacio.dto';
import { NORMAS_GASES } from '../analisis-gases/umbrales/analisis-datos-umbrales';
import { AsignacionRolModuloDto } from './dto/roles-modulos.dto';
import { AgenteProgramaDto } from './dto/agentes-programa.dto';
import { ROL_MONITORISTA } from '../../db/rbac-catalogo';

type Db = PostgresJsDatabase<typeof schema>;
/** La conexión o una transacción abierta: la siembra corre dentro de la de POST /programas. */
type Ejecutor = Db | Parameters<Parameters<Db['transaction']>[0]>[0];

const ROL_OWNER = 'owner';

/** Prefijo de las portadas que sube POST /uploads/portada-espacio. */
const PREFIJO_PORTADAS = '/uploads/portadas/';

/** El panel muestra las últimas; el resto sigue en la tabla. */
const LIMITE_NOTIFICACIONES = 50;

export interface MarcaEspacioResponse {
  identidadVisual?: Identidad | null;
  codigo: string;
  nombre: string;
  icono: string;
  colorRgb: string;
}

export interface ModuloNavegacion {
  clave: string;
  etiqueta: string;
  icono: string | null;
  rutaBase: string | null;
  orden: number;
}

/** Lo que el frontend necesita del preset: decide pantallas y exportación. */
export interface PresetEspacio {
  /** presets_ficha.clave: un dato, no algo que el código compare. */
  presetFicha: string | null;
  motorExport: MotorExport | null;
  /** El programa tiene firma final del aprobador (presets_ficha.firma_final). */
  firmaFinal: boolean;
}

export interface PresetFichaResponse {
  clave: string;
  etiqueta: string;
  motorExport: MotorExport;
  firmaFinal: boolean;
  /** Código del programa del que se copian los catálogos; null = nace sin ellos. */
  programaBase: string | null;
  activo: boolean;
}

export interface NavegacionResponse
  extends MarcaEspacioResponse, PresetEspacio {
  /** Encendidos en el programa, para todos los roles (gating de rutas). */
  modulosActivos: string[];
  /** Encendidos Y visibles para el rol de quien pregunta, en orden de menú. */
  modulos: ModuloNavegacion[];
}

export interface NotificacionResponse {
  id: string;
  titulo: string;
  mensaje: string;
  fecha: string;
  leida: boolean;
  fichaId: string | null;
}

export interface ModuloCatalogoResponse {
  clave: string;
  etiqueta: string;
  descripcion: string | null;
  icono: string | null;
  rutaBase: string | null;
  orden: number;
  esCore: boolean;
  requiere: string[];
}

export interface EspacioResponse extends PresetEspacio {
  id: string;
  iaHabilitada: boolean;
  /** Norma con que nacen los límites de gases (HU-34); null = sin siembra. */
  normaGases: string | null;
  codigo: string;
  nombre: string;
  ubicacion: string | null;
  esDemo: boolean;
  plantillaCodigo: string | null;
  presetEtiqueta: string | null;
  formatoCodigoProyecto: string;
  icono: string;
  colorRgb: string;
  imagenUrl: string | null;
  estado: 'activo' | 'completado' | 'inactivo' | 'en_construccion';
  createdAt: string;
  /** Email del responsable del programa (programas.responsable_usuario_id). */
  responsable: string | null;
  modulosActivos: string[];
}

export interface AgenteProgramaResponse {
  agenteId: string;
  clave: string;
  nombre: string;
  /** Activo en el catálogo del programa (agentes_monitoreo.activo). */
  activoEnCatalogo: boolean;
  /** Elegido para el programa (programa_agentes.activo). */
  activo: boolean;
  orden: number;
}

/** Lo que recibe la siembra de un programa nuevo (real o demo). */
export interface OpcionesSiembra {
  /**
   * Programa del que se copian la visibilidad por rol y, si no se indica
   * `modulos`, los módulos. null: el programa nace solo con los módulos base
   * y sin matriz de visibilidad (la arma el owner desde el panel).
   */
  baseProgramaId: string | null;
  /** Módulos encendidos. Sin indicar: los del programa base. */
  modulos?: string[];
  /** Claves de agente elegidas. Sin indicar: todos los activos del catálogo copiado. */
  agentes?: string[];
  /** El programa nace con preset de ficha. Sin él no puede encender Fichas de campo. */
  conPreset: boolean;
}

const SELECT_ESPACIO = {
  id: programas.id,
  iaHabilitada: programas.iaHabilitada,
  normaGases: programas.normaGases,
  codigo: programas.codigo,
  nombre: programas.nombre,
  ubicacion: programas.ubicacion,
  esDemo: programas.esDemo,
  plantillaCodigo: programas.plantillaCodigo,
  presetFicha: presetsFicha.clave,
  presetEtiqueta: presetsFicha.etiqueta,
  motorExport: presetsFicha.motorExport,
  firmaFinalPreset: presetsFicha.firmaFinal,
  formatoCodigoProyecto: programas.formatoCodigoProyecto,
  icono: programas.icono,
  colorRgb: programas.colorRgb,
  imagenUrl: programas.imagenUrl,
  estado: programas.estado,
  createdAt: programas.createdAt,
  responsable: usuarios.email,
};

/**
 * Configuración de espacios (Fase 2): qué módulos tiene encendidos cada
 * programa, qué ve cada rol, qué agentes usa, su preset y sus datos visuales.
 *
 * Los programas se identifican por `codigo` en la URL, no por el contexto
 * X-Programa: quien configura es el owner, que no pertenece a ningún programa
 * y edita cualquiera de ellos. Por eso aquí no se usa `filtroPrograma`.
 */
@Injectable()
export class ConfiguracionEspacioService {
  private readonly logger = new Logger(ConfiguracionEspacioService.name);

  constructor(
    private readonly identidad: IdentidadService,
    @Inject(DB) private readonly db: Db,
    private readonly modulosActivos: ModulosActivosService,
  ) {}

  // ── Catálogo ────────────────────────────────────────────────────────────

  async catalogoModulos(): Promise<ModuloCatalogoResponse[]> {
    const [filas, deps] = await Promise.all([
      this.db.select().from(modulos).orderBy(asc(modulos.orden)),
      this.db.select().from(moduloDependencias),
    ]);
    return filas.map((m) => ({
      clave: m.clave,
      etiqueta: m.etiqueta,
      descripcion: m.descripcion,
      icono: m.icono,
      rutaBase: m.rutaBase,
      orden: m.orden,
      esCore: m.esCore,
      requiere: deps
        .filter((d) => d.moduloClave === m.clave)
        .map((d) => d.requiereClave)
        .sort(),
    }));
  }

  // ── Espacios ────────────────────────────────────────────────────────────

  /** Todos los programas activos con su configuración, para el selector de espacios. */
  async listarEspacios(): Promise<EspacioResponse[]> {
    const filas = await this.db
      .select(SELECT_ESPACIO)
      .from(programas)
      .leftJoin(usuarios, eq(programas.responsableUsuarioId, usuarios.id))
      .leftJoin(presetsFicha, eq(presetsFicha.id, programas.presetFichaId))
      .where(eq(programas.activo, true))
      .orderBy(asc(programas.esDemo), asc(programas.createdAt));
    if (!filas.length) return [];

    const encendidos = await this.db
      .select({
        programaId: programaModulos.programaId,
        clave: programaModulos.moduloClave,
      })
      .from(programaModulos)
      .where(
        and(
          inArray(
            programaModulos.programaId,
            filas.map((f) => f.id),
          ),
          eq(programaModulos.activo, true),
        ),
      );

    return filas.map((f) => ({
      ...aEspacio(f),
      modulosActivos: encendidos
        .filter((e) => e.programaId === f.id)
        .map((e) => e.clave)
        .sort(),
    }));
  }

  async obtenerEspacio(codigo: string): Promise<EspacioResponse> {
    const fila = await this._programa(codigo);
    return {
      ...aEspacio(fila),
      modulosActivos: await this._modulosActivos(this.db, fila.id),
    };
  }

  // ── Presets de ficha ────────────────────────────────────────────────────

  /**
   * Presets de la tabla `presets_ficha` (0098), en su orden. Es la única
   * lista de presets: insertar una fila activa basta para que el panel la
   * ofrezca, sin desplegar.
   */
  async listarPresets(soloActivos = true): Promise<PresetFichaResponse[]> {
    return this.db
      .select({
        clave: presetsFicha.clave,
        etiqueta: presetsFicha.etiqueta,
        motorExport: presetsFicha.motorExport,
        firmaFinal: presetsFicha.firmaFinal,
        programaBase: programas.codigo,
        activo: presetsFicha.activo,
      })
      .from(presetsFicha)
      .leftJoin(programas, eq(programas.id, presetsFicha.programaBaseId))
      .where(soloActivos ? eq(presetsFicha.activo, true) : undefined)
      .orderBy(asc(presetsFicha.orden), asc(presetsFicha.etiqueta));
  }

  /** Normas elegibles en `programas.norma_gases` (HU-34), con los gases que cubren. */
  listarNormasGases(): { clave: string; etiqueta: string; gases: string[] }[] {
    return Object.values(NORMAS_GASES).map((n) => ({
      clave: n.clave,
      etiqueta: n.etiqueta,
      gases: Object.keys(n.valores).sort(),
    }));
  }

  /** Fila del preset por su clave; 422 si no existe o está inactivo. */
  async presetPorClave(clave: string, ejecutor: Ejecutor = this.db) {
    const [preset] = await ejecutor
      .select()
      .from(presetsFicha)
      .where(
        and(
          eq(presetsFicha.clave, clave.trim().toLowerCase()),
          eq(presetsFicha.activo, true),
        ),
      )
      .limit(1);
    if (!preset) {
      const disponibles = (await this.listarPresets())
        .map((p) => p.clave)
        .join(', ');
      throw new UnprocessableEntityException(
        `El preset de ficha "${clave}" no existe o está inactivo. Disponibles: ${disponibles || 'ninguno'}.`,
      );
    }
    return preset;
  }

  async actualizarEspacio(
    codigo: string,
    dto: ActualizarEspacioDto,
  ): Promise<EspacioResponse> {
    const programa = await this._programa(codigo);
    const cambios: Partial<typeof programas.$inferInsert> = {};
    if (dto.icono !== undefined) cambios.icono = dto.icono;
    if (dto.colorRgb !== undefined)
      cambios.colorRgb = dto.colorRgb.replace(/\s+/g, '').split(',').join(', ');
    if (dto.imagenUrl !== undefined) cambios.imagenUrl = dto.imagenUrl;
    if (dto.estado !== undefined) cambios.estado = dto.estado;
    if (dto.iaHabilitada !== undefined) cambios.iaHabilitada = dto.iaHabilitada;
    if (dto.normaGases !== undefined) cambios.normaGases = dto.normaGases;
    const cambiaPreset =
      dto.presetFicha !== undefined && dto.presetFicha !== programa.presetFicha;

    if (Object.keys(cambios).length || cambiaPreset) {
      // El preset y el catálogo de agentes van juntos: o cambian los dos o ninguno.
      await this.db.transaction(async (tx) => {
        if (cambiaPreset) {
          const preset = await this._presetCambiable(
            tx,
            programa,
            dto.presetFicha!,
          );
          cambios.presetFichaId = preset.id;
          await this._reemplazarCatalogoAgentes(
            tx,
            programa.id,
            preset.programaBaseId,
          );
        }
        await tx
          .update(programas)
          .set({ ...cambios, updatedAt: new Date().toISOString() })
          .where(eq(programas.id, programa.id));
      });
    }
    if (
      cambios.imagenUrl !== undefined &&
      programa.imagenUrl &&
      programa.imagenUrl !== cambios.imagenUrl
    ) {
      await this._borrarPortadaSiHuerfana(programa.imagenUrl);
    }
    return this.obtenerEspacio(programa.codigo);
  }

  /**
   * El preset decide el formato de las fichas ya guardadas: cambiarlo con
   * fichas dentro dejaría archivos de un motor bajo un programa del otro. Solo
   * se permite mientras el programa no tenga ninguna ficha.
   */
  private async _presetCambiable(
    ejecutor: Ejecutor,
    programa: { id: string; nombre: string },
    clave: string,
  ) {
    const preset = await this.presetPorClave(clave, ejecutor);
    const [ficha] = await ejecutor
      .select({ id: fichasMonitoreo.id })
      .from(fichasMonitoreo)
      .innerJoin(proyectos, eq(proyectos.id, fichasMonitoreo.proyectoId))
      .where(eq(proyectos.programaId, programa.id))
      .limit(1);
    if (ficha) {
      throw new UnprocessableEntityException(
        `${programa.nombre} ya tiene fichas: su preset no se puede cambiar.`,
      );
    }
    return preset;
  }

  /**
   * Al cambiar de preset, el catálogo de agentes pasa a ser el del programa
   * base del preset nuevo, igual que si el programa se hubiera creado con él.
   * Antes se quedaba el del preset anterior: un programa pasado a plantilla
   * Excel seguía ofreciendo agentes de San Martín que no tienen formulario
   * Excel, y no ofrecía los de Cerro Verde (arsénico, neblina ácida…).
   *
   * - Un agente con la misma clave en los dos catálogos se conserva (mismo
   *   id) y toma los datos del nuevo: lo que apunte a él sigue valiendo.
   * - Uno que el preset nuevo no tiene se borra. Si un subproyecto ya lo usa
   *   (metas, cadenas, evaluaciones, alcance), el cambio se rechaza entero en
   *   vez de borrar esa planificación sin avisar.
   * - Uno que solo tiene el preset nuevo se copia.
   *
   * La elección de agentes se rehace: todos los del catálogo nuevo, activos,
   * en orden alfabético, como en la siembra de un programa nuevo.
   */
  private async _reemplazarCatalogoAgentes(
    ejecutor: Ejecutor,
    programaId: string,
    baseId: string | null,
  ) {
    const actuales = await ejecutor
      .select({
        id: agentesMonitoreo.id,
        clave: agentesMonitoreo.clave,
        nombre: agentesMonitoreo.nombre,
      })
      .from(agentesMonitoreo)
      .where(eq(agentesMonitoreo.programaId, programaId));
    const nuevos = !baseId
      ? []
      : await ejecutor
          .select({
            nombre: agentesMonitoreo.nombre,
            clave: agentesMonitoreo.clave,
            descripcion: agentesMonitoreo.descripcion,
            metaPuntosPorDia: agentesMonitoreo.metaPuntosPorDia,
            tipoReferencia: agentesMonitoreo.tipoReferencia,
          })
          .from(agentesMonitoreo)
          .where(
            and(
              eq(agentesMonitoreo.programaId, baseId),
              eq(agentesMonitoreo.activo, true),
            ),
          );

    const clavesNuevas = new Set(nuevos.map((a) => a.clave));
    const sobran = actuales.filter((a) => !clavesNuevas.has(a.clave));
    if (sobran.length) {
      const enUso = await ejecutor.execute<{
        nombre: string;
        usos: string;
      }>(sql`
        SELECT a.nombre, string_agg(DISTINCT r.uso, ', ') AS usos
        FROM agentes_monitoreo a
        JOIN (
          SELECT agente_id, 'metas de monitoreo' AS uso FROM proyecto_metas_monitoreo
          UNION ALL SELECT agente_id, 'cadenas de custodia' FROM cadenas_custodia
          UNION ALL SELECT agente_id, 'evaluaciones programadas' FROM evaluaciones_programadas
          UNION ALL SELECT agente_id, 'alcance de subproyectos' FROM proyecto_alcance_agentes
        ) r ON r.agente_id = a.id
        WHERE a.id IN (${sql.join(
          sobran.map((a) => sql`${a.id}::uuid`),
          sql`, `,
        )})
        GROUP BY a.nombre ORDER BY a.nombre
      `);
      if (enUso.length) {
        throw new UnprocessableEntityException(
          'El preset nuevo no tiene estos agentes, y los subproyectos del programa ya los usan: ' +
            enUso.map((u) => `${u.nombre} (${u.usos})`).join('; ') +
            '. Quítalos de los subproyectos antes de cambiar el preset.',
        );
      }
      await ejecutor.delete(agentesMonitoreo).where(
        inArray(
          agentesMonitoreo.id,
          sobran.map((a) => a.id),
        ),
      );
    }

    const idPorClave = new Map(actuales.map((a) => [a.clave, a.id]));
    const conservados = nuevos.filter((a) => idPorClave.has(a.clave));
    // Nombre provisional primero: dos conservados que intercambien nombre
    // chocarían con el UNIQUE (programa_id, nombre) a mitad de camino.
    for (const a of conservados) {
      await ejecutor
        .update(agentesMonitoreo)
        .set({ nombre: `~${idPorClave.get(a.clave)}` })
        .where(eq(agentesMonitoreo.id, idPorClave.get(a.clave)!));
    }
    for (const a of conservados) {
      await ejecutor
        .update(agentesMonitoreo)
        .set({ ...a, activo: true })
        .where(eq(agentesMonitoreo.id, idPorClave.get(a.clave)!));
    }
    const faltan = nuevos.filter((a) => !idPorClave.has(a.clave));
    if (faltan.length) {
      await ejecutor
        .insert(agentesMonitoreo)
        .values(faltan.map((a) => ({ ...a, activo: true, programaId })));
    }

    await ejecutor
      .delete(programaAgentes)
      .where(eq(programaAgentes.programaId, programaId));
    const catalogo = await ejecutor
      .select({ id: agentesMonitoreo.id })
      .from(agentesMonitoreo)
      .where(eq(agentesMonitoreo.programaId, programaId))
      .orderBy(asc(agentesMonitoreo.nombre));
    if (catalogo.length) {
      await ejecutor.insert(programaAgentes).values(
        catalogo.map((a, i) => ({
          programaId,
          agenteId: a.id,
          activo: true,
          orden: i + 1,
        })),
      );
    }
  }

  /**
   * Al cambiar o quitar la portada, el archivo anterior se borra del disco si
   * era una subida nuestra y ya ningún programa la usa. Es limpieza: si falla,
   * se registra y el cambio de portada sigue hecho.
   */
  private async _borrarPortadaSiHuerfana(url: string) {
    if (!url.startsWith(PREFIJO_PORTADAS)) return; // URL externa: no es nuestra
    const archivo = basename(url);
    if (archivo !== url.slice(PREFIJO_PORTADAS.length)) return; // nada de ../
    try {
      await this.db.transaction(async (tx) => {
        await tx.execute(sql`SELECT pg_advisory_xact_lock(69365023)`);
        const [enUso] = await tx.execute(archivoProtegidoSql(url));
        if (!enUso.protegido) {
          await unlink(
            join(process.cwd(), 'uploads', 'portadas', archivo),
          ).catch((e: NodeJS.ErrnoException) => {
            if (e.code !== 'ENOENT') throw e;
          });
          await tx.execute(
            sql`DELETE FROM almacenamiento_subidas WHERE url=${url} AND estado='limpio'`,
          );
        }
      });
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== 'ENOENT') {
        this.logger.warn(
          `No se pudo borrar la portada ${archivo}: ${(e as Error).message}`,
        );
      }
    }
  }

  // ── Módulos por programa ────────────────────────────────────────────────

  /**
   * Fija el conjunto completo de módulos encendidos. Se valida contra las
   * dependencias ANTES de escribir: un 422 no deja nada a medias.
   */
  async fijarModulos(
    codigo: string,
    activos: string[],
  ): Promise<EspacioResponse> {
    return this._cambiarModulosConBloqueo(codigo, () => activos);
  }

  /** Enciende o apaga un solo módulo, con la misma validación que `fijarModulos`. */
  async cambiarModulo(
    codigo: string,
    clave: string,
    activo: boolean,
  ): Promise<EspacioResponse> {
    return this._cambiarModulosConBloqueo(codigo, (anteriores) => {
      const nuevos = new Set(anteriores);
      if (activo) nuevos.add(clave);
      else nuevos.delete(clave);
      return [...nuevos];
    });
  }

  /**
   * Leer, validar y escribir en una transacción con la fila del programa
   * bloqueada (FOR UPDATE): dos cambios a la vez sobre el mismo programa se
   * encolan en vez de pisarse (p. ej. dos PATCH de módulos distintos que
   * partían de la misma lista anterior y el segundo deshacía el primero).
   */
  private async _cambiarModulosConBloqueo(
    codigo: string,
    calcular: (anteriores: string[]) => string[],
  ): Promise<EspacioResponse> {
    const programa = await this._programa(codigo);
    await this.db.transaction(async (tx) => {
      await tx
        .select({ id: programas.id })
        .from(programas)
        .where(eq(programas.id, programa.id))
        .for('update');
      const anteriores = await this._modulosActivos(tx, programa.id);
      const activos = calcular(anteriores);
      this._exigirPresetSiHayFichas(activos, programa.presetFicha !== null);
      await this._validarModulos(activos, anteriores, tx);
      await this._escribirModulos(tx, programa.id, activos);
    });
    // El API y la navegación dejan de ofrecer lo apagado desde la siguiente petición.
    this.modulosActivos.invalidar(programa.id);
    return this.obtenerEspacio(programa.codigo);
  }

  /** Contrato de módulos de la organización del espacio. No modifica el plan contratado. */
  async politicaModulos(codigo: string) {
    const programa = await this._programa(codigo);
    const [org] = await this.db
      .select({
        id: organizaciones.id,
        plan: organizaciones.plan,
        configuracion: organizaciones.configuracion,
      })
      .from(programas)
      .innerJoin(organizaciones, eq(organizaciones.id, programas.tenantId))
      .where(eq(programas.id, programa.id))
      .limit(1);
    if (!org) throw new NotFoundException('Organización no encontrada.');
    const planes = [...new Set([org.plan, ...planesConfigurados()])];
    return {
      tenantId: org.id,
      planActual: org.plan,
      planes: planes.map((plan) => ({
        plan,
        permitidos: permitidosDelPlan(org.configuracion, plan),
      })),
      efectivos: [...(await this.modulosActivos.activos(programa.id))].sort(),
    };
  }

  async guardarPoliticaModulos(
    codigo: string,
    plan: string,
    permitidos: string[],
    actor: Actor,
  ) {
    if (actor.rolNombre !== ROL_OWNER)
      throw new ForbiddenException(
        'Solo el owner cambia el contrato de módulos del tenant.',
      );
    const programa = await this._programa(codigo);
    const [p] = await this.db
      .select({ tenantId: programas.tenantId })
      .from(programas)
      .where(eq(programas.id, programa.id))
      .limit(1);
    if (!p) throw new NotFoundException('Organización no encontrada.');
    await this.db.transaction(async (tx) => {
      const [org] = await tx
        .select()
        .from(organizaciones)
        .where(eq(organizaciones.id, p.tenantId))
        .for('update');
      if (!org) throw new NotFoundException('Organización no encontrada.');
      if (![org.plan, ...planesConfigurados()].includes(plan)) {
        throw new UnprocessableEntityException(
          'El plan no está configurado en la plataforma.',
        );
      }
      await this._validarModulos(permitidos, [], tx);
      const anterior = org.configuracion.modulosPorPlan;
      const reglas =
        anterior && typeof anterior === 'object' && !Array.isArray(anterior)
          ? (anterior as Record<string, unknown>)
          : {};
      const nueva = { ...reglas, [plan]: [...new Set(permitidos)].sort() };
      await tx
        .update(organizaciones)
        .set({
          configuracion: { ...org.configuracion, modulosPorPlan: nueva },
          updatedAt: sql`now()`,
        })
        .where(eq(organizaciones.id, org.id));
      await tx.insert(auditoriaAcciones).values({
        usuarioId: actor.sub,
        accion: 'organizacion.modulos_plan.actualizar',
        tablaAfectada: 'organizaciones',
        registroId: org.id,
        datosAntes: {
          plan,
          permitidos: permitidosDelPlan(org.configuracion, plan),
        },
        datosDespues: { plan, permitidos: nueva[plan] },
      });
    });
    this.modulosActivos.invalidar();
    return this.politicaModulos(codigo);
  }

  // ── Visibilidad por rol ─────────────────────────────────────────────────

  async rolesModulos(codigo: string) {
    const programa = await this._programa(codigo);
    const filas = await this.db
      .select({
        rol: roles.nombre,
        rolEtiqueta: roles.etiqueta,
        modulo: programaRolModulos.moduloClave,
        visible: programaRolModulos.visible,
      })
      .from(programaRolModulos)
      .innerJoin(roles, eq(roles.id, programaRolModulos.rolId))
      .where(eq(programaRolModulos.programaId, programa.id))
      .orderBy(asc(roles.nombre), asc(programaRolModulos.moduloClave));
    return filas;
  }

  async fijarRolesModulos(
    codigo: string,
    asignaciones: AsignacionRolModuloDto[],
  ) {
    const programa = await this._programa(codigo);
    if (asignaciones.some((a) => a.rol === ROL_OWNER && !a.visible)) {
      throw new UnprocessableEntityException(
        'El owner ve todos los módulos de todos los programas.',
      );
    }

    if (!asignaciones.length) return this.rolesModulos(programa.codigo);

    const nombresRol = [...new Set(asignaciones.map((a) => a.rol))];
    const clavesModulo = [...new Set(asignaciones.map((a) => a.modulo))];
    const [rolesBd, modulosBd] = await Promise.all([
      this.db
        .select({ id: roles.id, nombre: roles.nombre })
        .from(roles)
        .where(inArray(roles.nombre, nombresRol)),
      this.db
        .select({ clave: modulos.clave })
        .from(modulos)
        .where(inArray(modulos.clave, clavesModulo)),
    ]);
    const rolId = new Map(rolesBd.map((r) => [r.nombre, r.id]));
    const rolesDesconocidos = nombresRol.filter((n) => !rolId.has(n));
    const modulosDesconocidos = clavesModulo.filter(
      (c) => !modulosBd.some((m) => m.clave === c),
    );
    if (rolesDesconocidos.length || modulosDesconocidos.length) {
      throw new BadRequestException(
        [
          rolesDesconocidos.length
            ? `Roles que no existen: ${rolesDesconocidos.join(', ')}.`
            : '',
          modulosDesconocidos.length
            ? `Módulos que no existen: ${modulosDesconocidos.join(', ')}.`
            : '',
        ]
          .filter(Boolean)
          .join(' '),
      );
    }

    const ahora = new Date().toISOString();
    await this.db
      .insert(programaRolModulos)
      .values(
        asignaciones.map((a) => ({
          programaId: programa.id,
          rolId: rolId.get(a.rol)!,
          moduloClave: a.modulo,
          visible: a.visible,
          updatedAt: ahora,
        })),
      )
      .onConflictDoUpdate({
        target: [
          programaRolModulos.programaId,
          programaRolModulos.rolId,
          programaRolModulos.moduloClave,
        ],
        set: { visible: sqlExcluded('visible'), updatedAt: ahora },
      });
    // El ModuloActivoGuard restringe por esta visibilidad (HT-03): que se note ya.
    this.modulosActivos.invalidar(programa.id);
    return this.rolesModulos(programa.codigo);
  }

  // ── Agentes por programa ────────────────────────────────────────────────

  /**
   * El catálogo de agentes del programa con la elección del owner encima. Un
   * agente sin fila en `programa_agentes` (p. ej. sembrado por db:seed:agentes
   * después de 0095) se muestra con su estado de catálogo y al final.
   */
  async agentes(codigo: string): Promise<AgenteProgramaResponse[]> {
    const programa = await this._programa(codigo);
    const filas = await this.db
      .select({
        agenteId: agentesMonitoreo.id,
        clave: agentesMonitoreo.clave,
        nombre: agentesMonitoreo.nombre,
        activoEnCatalogo: agentesMonitoreo.activo,
        activo: programaAgentes.activo,
        orden: programaAgentes.orden,
      })
      .from(agentesMonitoreo)
      .leftJoin(
        programaAgentes,
        and(
          eq(programaAgentes.agenteId, agentesMonitoreo.id),
          eq(programaAgentes.programaId, programa.id),
        ),
      )
      .where(eq(agentesMonitoreo.programaId, programa.id));

    return filas
      .map((f) => ({
        agenteId: f.agenteId,
        clave: f.clave,
        nombre: f.nombre,
        activoEnCatalogo: f.activoEnCatalogo,
        activo: f.activo ?? f.activoEnCatalogo,
        orden: f.orden ?? Number.MAX_SAFE_INTEGER,
      }))
      .sort(
        (a, b) => a.orden - b.orden || a.nombre.localeCompare(b.nombre, 'es'),
      )
      .map((f, i) => ({
        ...f,
        orden: f.orden === Number.MAX_SAFE_INTEGER ? i + 1 : f.orden,
      }));
  }

  /** Elige agentes por `clave`. Solo del catálogo del propio programa: los de otro son 422. */
  async fijarAgentes(
    codigo: string,
    elegidos: AgenteProgramaDto[],
  ): Promise<AgenteProgramaResponse[]> {
    const programa = await this._programa(codigo);
    const catalogo = await this.db
      .select({
        id: agentesMonitoreo.id,
        clave: agentesMonitoreo.clave,
        nombre: agentesMonitoreo.nombre,
        disenado: sql<boolean>`${agentesMonitoreo.formularioEsquema} IS NOT NULL`,
      })
      .from(agentesMonitoreo)
      .where(eq(agentesMonitoreo.programaId, programa.id));
    const idPorClave = new Map(catalogo.map((a) => [a.clave, a.id]));

    const ajenos = elegidos
      .map((e) => e.clave)
      .filter((c) => !idPorClave.has(c));
    if (ajenos.length) {
      throw new UnprocessableEntityException(
        `Estos agentes no están en el catálogo de ${programa.nombre}: ${ajenos.join(', ')}.`,
      );
    }

    // HT-43 (SIG-342): los agentes del editor visual ya se capturan en la ficha
    // única (/campo/ficha). Nacen inactivos en el catálogo (HU-28), así que al
    // elegirlos aquí se sincroniza también `agentes_monitoreo.activo`, que es
    // lo que filtra el selector de campo. Los de código no se tocan.
    const disenados = new Set(
      catalogo.filter((a) => a.disenado).map((a) => a.clave),
    );

    if (elegidos.length) {
      for (const e of elegidos.filter((x) => disenados.has(x.clave))) {
        await this.db
          .update(agentesMonitoreo)
          .set({ activo: e.activo })
          .where(eq(agentesMonitoreo.id, idPorClave.get(e.clave)!));
      }
      const ahora = new Date().toISOString();
      await this.db
        .insert(programaAgentes)
        .values(
          elegidos.map((e, i) => ({
            programaId: programa.id,
            agenteId: idPorClave.get(e.clave)!,
            activo: e.activo,
            orden: e.orden ?? i + 1,
            updatedAt: ahora,
          })),
        )
        .onConflictDoUpdate({
          target: [programaAgentes.programaId, programaAgentes.agenteId],
          set: {
            activo: sqlExcluded('activo'),
            orden: sqlExcluded('orden'),
            updatedAt: ahora,
          },
        });
    }
    return this.agentes(programa.codigo);
  }

  // ── Preset ──────────────────────────────────────────────────────────────

  /**
   * Comprueba que el programa pueda exportar en `formato`. 422 si es el
   * formato del otro preset o si el programa no tiene preset.
   */
  async validarFormatoExport(
    codigo: string,
    formato: FormatoExport,
  ): Promise<void> {
    this._exigirFormato(await this._programa(codigo), formato);
  }

  /**
   * Lo mismo, partiendo de una ficha: ficha → proyecto → programa. Es lo que
   * usa `PresetExportGuard` en los endpoints `fichas/:id/export/*`.
   *
   * Una ficha que no existe pasa: el handler responde su propio 404. Un
   * proyecto sin programa no tiene preset y no exporta (422).
   */
  async validarFormatoExportDeFicha(
    fichaId: string,
    formato: FormatoExport,
  ): Promise<void> {
    const [fila] = await this.db
      .select({
        nombre: programas.nombre,
        presetFicha: presetsFicha.clave,
        motorExport: presetsFicha.motorExport,
      })
      .from(fichasMonitoreo)
      .innerJoin(proyectos, eq(proyectos.id, fichasMonitoreo.proyectoId))
      .leftJoin(programas, eq(programas.id, proyectos.programaId))
      .leftJoin(presetsFicha, eq(presetsFicha.id, programas.presetFichaId))
      .where(eq(fichasMonitoreo.id, fichaId))
      .limit(1);
    if (!fila) return;
    this._exigirFormato(
      { ...fila, nombre: fila.nombre ?? 'El proyecto de esta ficha' },
      formato,
    );
  }

  private _exigirFormato(
    programa: {
      nombre: string;
      presetFicha: string | null;
      motorExport: MotorExport | null;
    },
    formato: FormatoExport,
  ): void {
    if (!programa.presetFicha || !programa.motorExport) {
      throw new UnprocessableEntityException(
        `${programa.nombre} no tiene preset de ficha: no se puede exportar hasta asignárselo.`,
      );
    }
    if (!formatoExportPermitido(programa.motorExport, formato)) {
      const propio =
        formatoPrimarioDeMotor(programa.motorExport) === 'pdf'
          ? 'PDF'
          : 'Excel';
      throw new UnprocessableEntityException(
        `${programa.nombre} usa el preset ${programa.presetFicha}, que exporta ${propio}. ` +
          `La exportación en ${formato === 'pdf' ? 'PDF' : 'Excel'} no está disponible para este programa.`,
      );
    }
  }

  // ── Siembra de un programa nuevo ────────────────────────────────────────

  /**
   * Deja un programa recién creado con su configuración completa: una fila por
   * módulo del catálogo, la matriz de visibilidad copiada del programa base y
   * la elección de agentes sobre el catálogo que se le acaba de copiar.
   *
   * Corre dentro de la transacción de quien crea el programa (`ejecutor`), así
   * que un 422 aquí deshace también el programa. La validación de módulos va
   * primero, antes de escribir nada.
   */
  async sembrarPrograma(
    ejecutor: Ejecutor,
    programaId: string,
    opciones: OpcionesSiembra,
  ): Promise<void> {
    const activos =
      opciones.modulos ??
      (opciones.baseProgramaId
        ? await this._modulosActivos(ejecutor, opciones.baseProgramaId)
        : (
            await ejecutor
              .select({ clave: modulos.clave })
              .from(modulos)
              .where(eq(modulos.esCore, true))
          ).map((m) => m.clave));
    this._exigirPresetSiHayFichas(activos, opciones.conPreset);
    await this._validarModulos(activos, [], ejecutor);
    await this._escribirModulos(ejecutor, programaId, activos);

    const matriz = !opciones.baseProgramaId
      ? []
      : await ejecutor
          .select({
            rolId: programaRolModulos.rolId,
            moduloClave: programaRolModulos.moduloClave,
            visible: programaRolModulos.visible,
          })
          .from(programaRolModulos)
          .where(eq(programaRolModulos.programaId, opciones.baseProgramaId));
    if (matriz.length) {
      await ejecutor
        .insert(programaRolModulos)
        .values(matriz.map((m) => ({ ...m, programaId })))
        .onConflictDoNothing();
    }

    const agentes = await ejecutor
      .select({
        id: agentesMonitoreo.id,
        clave: agentesMonitoreo.clave,
        nombre: agentesMonitoreo.nombre,
        activo: agentesMonitoreo.activo,
      })
      .from(agentesMonitoreo)
      .where(eq(agentesMonitoreo.programaId, programaId))
      .orderBy(asc(agentesMonitoreo.nombre));
    if (opciones.agentes) {
      const claves = new Set(agentes.map((a) => a.clave));
      const desconocidos = opciones.agentes.filter((c) => !claves.has(c));
      if (desconocidos.length) {
        throw new UnprocessableEntityException(
          `Estos agentes no existen en el catálogo del preset: ${desconocidos.join(', ')}.`,
        );
      }
    }
    if (agentes.length) {
      const elegidos = opciones.agentes ? new Set(opciones.agentes) : null;
      await ejecutor
        .insert(programaAgentes)
        .values(
          agentes.map((a, i) => ({
            programaId,
            agenteId: a.id,
            activo: elegidos ? elegidos.has(a.clave) : a.activo,
            orden: i + 1,
          })),
        )
        .onConflictDoNothing();
    }
  }

  // ── Notificaciones del panel ────────────────────────────────────────────

  /** Las últimas del programa, más recientes primero. Las crea el trigger de 0096. */
  async notificaciones(
    codigo: string,
    limite = LIMITE_NOTIFICACIONES,
  ): Promise<NotificacionResponse[]> {
    const programa = await this._programa(codigo);
    const filas = await this.db
      .select({
        id: notificacionesEspacio.id,
        titulo: notificacionesEspacio.titulo,
        mensaje: notificacionesEspacio.mensaje,
        fecha: notificacionesEspacio.createdAt,
        leida: notificacionesEspacio.leida,
        fichaId: notificacionesEspacio.fichaId,
      })
      .from(notificacionesEspacio)
      .where(eq(notificacionesEspacio.programaId, programa.id))
      .orderBy(desc(notificacionesEspacio.createdAt))
      .limit(limite);
    return filas;
  }

  /** Marca una como leída para todo el espacio. 404 si no es de este programa. */
  async marcarNotificacionLeida(
    codigo: string,
    id: string,
    usuarioId: string,
  ): Promise<void> {
    const programa = await this._programa(codigo);
    const actualizadas = await this.db
      .update(notificacionesEspacio)
      .set({
        leida: true,
        leidaPor: usuarioId,
        leidaEn: new Date().toISOString(),
      })
      .where(
        and(
          eq(notificacionesEspacio.id, id),
          eq(notificacionesEspacio.programaId, programa.id),
        ),
      )
      .returning({ id: notificacionesEspacio.id });
    if (!actualizadas.length)
      throw new NotFoundException(
        'Notificación no encontrada en este espacio.',
      );
  }

  // ── Acceso ──────────────────────────────────────────────────────────────

  /**
   * Nombre, icono y color del espacio, para pintar su shell. La lee cualquier
   * miembro del programa (la configuración completa, solo quien lo administra).
   */
  async marca(codigo: string, actor: Actor): Promise<MarcaEspacioResponse> {
    const programa = await this._programa(codigo);
    if (!esMiembroDelPrograma(actor, programa.id)) {
      throw new ForbiddenException(`No perteneces a ${programa.nombre}.`);
    }
    return {
      codigo: programa.codigo,
      nombre: programa.nombre,
      icono: programa.icono,
      colorRgb: programa.colorRgb,
      identidadVisual: await this.identidad.obtener(programa.id),
    };
  }

  /**
   * Lo que el shell necesita para pintarse (Fase 3): la marca y los módulos
   * encendidos del programa y, de ellos, los que ve el rol de quien llama
   * (`programa_rol_modulos`). El owner ve todos los encendidos. Un monitorista
   * en modo híbrido vigente ve los del rol al que está prestado (gabinete),
   * no los suyos: ver common/roles-hibridos.
   *
   * `modulosActivos` va aparte, sin filtrar por rol: es lo que usa el proxy
   * del frontend para dar 404 en la ruta de un módulo apagado.
   */
  async navegacion(codigo: string, actor: Actor): Promise<NavegacionResponse> {
    const programa = await this._programa(codigo);
    if (!esMiembroDelPrograma(actor, programa.id)) {
      throw new ForbiddenException(`No perteneces a ${programa.nombre}.`);
    }

    const configurados = await this.db
      .select({
        clave: modulos.clave,
        etiqueta: modulos.etiqueta,
        icono: modulos.icono,
        rutaBase: modulos.rutaBase,
        orden: modulos.orden,
      })
      .from(programaModulos)
      .innerJoin(modulos, eq(modulos.clave, programaModulos.moduloClave))
      .where(
        and(
          eq(programaModulos.programaId, programa.id),
          eq(programaModulos.activo, true),
        ),
      )
      .orderBy(asc(modulos.orden));

    const efectivos = await this.modulosActivos.activos(programa.id);
    const encendidos = configurados.filter((m) => efectivos.has(m.clave));

    let visibles = encendidos;
    if (actor.rolNombre !== ROL_OWNER) {
      const rolesUsuario = await this._rolesEfectivos(actor);
      const consultaMonitorista = rolesUsuario.includes(ROL_MONITORISTA);
      const permitidos = await this.db
        .select({
          clave: programaRolModulos.moduloClave,
          visible: programaRolModulos.visible,
        })
        .from(programaRolModulos)
        .innerJoin(roles, eq(roles.id, programaRolModulos.rolId))
        .where(
          and(
            eq(programaRolModulos.programaId, programa.id),
            inArray(roles.nombre, rolesUsuario),
            consultaMonitorista
              ? or(
                  eq(programaRolModulos.visible, true),
                  eq(programaRolModulos.moduloClave, 'analisis_datos'),
                )
              : eq(programaRolModulos.visible, true),
          ),
        );
      const claves = new Set(
        permitidos.filter((p) => p.visible).map((p) => p.clave),
      );
      // El guard acepta el módulo activo si el espacio aún no fijó su visibilidad.
      if (
        consultaMonitorista &&
        !permitidos.some((p) => p.clave === 'analisis_datos')
      )
        claves.add('analisis_datos');
      visibles = encendidos.filter((m) => claves.has(m.clave));
    }

    return {
      identidadVisual: await this.identidad.obtener(programa.id),
      codigo: programa.codigo,
      nombre: programa.nombre,
      icono: programa.icono,
      colorRgb: programa.colorRgb,
      presetFicha: programa.presetFicha,
      motorExport: programa.motorExport,
      firmaFinal: programa.firmaFinalPreset ?? false,
      modulosActivos: encendidos.map((m) => m.clave),
      modulos: visibles,
    };
  }

  /** Rol del JWT, o el complementario si el usuario tiene un híbrido vigente (se lee de la BD, no del token). */
  private async _rolesEfectivos(actor: Actor): Promise<string[]> {
    if (!rolComplementario(actor.rolNombre)) return [actor.rolNombre];
    const [fila] = await this.db
      .select({ hibrido: usuarios.hibrido, expira: usuarios.hibridoExpiraEn })
      .from(usuarios)
      .where(eq(usuarios.id, actor.sub))
      .limit(1);
    const vigente =
      !!fila?.hibrido && !(fila.expira && new Date(fila.expira) <= new Date());
    return rolesEfectivos(actor.rolNombre, vigente);
  }

  /**
   * 404 si el programa no existe; 403 si quien llama no es el owner ni un
   * administrador de ESE programa (ver common/acceso-programa). Va antes de
   * leer o escribir nada de su configuración.
   */
  async programaAdministrable(codigo: string, actor: Actor) {
    const programa = await this._programa(codigo);
    exigirAdministrarPrograma(actor, programa);
    return programa;
  }

  // ── Internos ────────────────────────────────────────────────────────────

  private async _programa(codigo: string) {
    const [fila] = await this.db
      .select(SELECT_ESPACIO)
      .from(programas)
      .leftJoin(usuarios, eq(programas.responsableUsuarioId, usuarios.id))
      .leftJoin(presetsFicha, eq(presetsFicha.id, programas.presetFichaId))
      .where(eq(programas.codigo, codigo.toUpperCase()))
      .limit(1);
    if (!fila)
      throw new NotFoundException(
        `Programa con código ${codigo} no encontrado.`,
      );
    return fila;
  }

  private async _modulosActivos(
    ejecutor: Ejecutor,
    programaId: string,
  ): Promise<string[]> {
    const filas = await ejecutor
      .select({ clave: programaModulos.moduloClave })
      .from(programaModulos)
      .where(
        and(
          eq(programaModulos.programaId, programaId),
          eq(programaModulos.activo, true),
        ),
      );
    return filas.map((f) => f.clave).sort();
  }

  /** 422 si se enciende Fichas de campo en un programa sin preset: no sabría en qué formato exportar. */
  private _exigirPresetSiHayFichas(activos: string[], conPreset: boolean) {
    if (modulosCompatiblesConPreset(activos, conPreset)) return;
    throw new UnprocessableEntityException(
      'Fichas de campo necesita un preset de ficha (formato PDF o Excel). Elígelo antes de encender el módulo.',
    );
  }

  private async _validarModulos(
    activos: string[],
    anteriores: string[],
    ejecutor: Ejecutor = this.db,
  ) {
    const [catalogo, deps] = await Promise.all([
      ejecutor
        .select({
          clave: modulos.clave,
          etiqueta: modulos.etiqueta,
          esCore: modulos.esCore,
        })
        .from(modulos),
      ejecutor.select().from(moduloDependencias),
    ]);
    const r = validarModulosActivos(activos, catalogo, deps, anteriores);
    if (!r.ok) {
      throw new UnprocessableEntityException({
        statusCode: 422,
        error: 'Unprocessable Entity',
        message: r.errores.join(' '),
        bloqueos: r.bloqueos,
        faltantes: r.faltantes,
        desconocidos: r.desconocidos,
      });
    }
  }

  /** Una fila por módulo del catálogo: encendido si está en `activos`. */
  private async _escribirModulos(
    ejecutor: Ejecutor,
    programaId: string,
    activos: string[],
  ) {
    const catalogo = await ejecutor
      .select({ clave: modulos.clave })
      .from(modulos);
    const encendidos = new Set(activos);
    const ahora = new Date().toISOString();
    await ejecutor
      .insert(programaModulos)
      .values(
        catalogo.map((m) => ({
          programaId,
          moduloClave: m.clave,
          activo: encendidos.has(m.clave),
          updatedAt: ahora,
        })),
      )
      .onConflictDoUpdate({
        target: [programaModulos.programaId, programaModulos.moduloClave],
        set: { activo: sqlExcluded('activo'), updatedAt: ahora },
      });
  }
}

/** Fila de SELECT_ESPACIO → respuesta: la capacidad de firma final con su nombre público. */
function aEspacio<T extends { firmaFinalPreset: boolean | null }>({
  firmaFinalPreset,
  ...resto
}: T) {
  return { ...resto, firmaFinal: firmaFinalPreset ?? false };
}

/** `excluded.<columna>` de un ON CONFLICT DO UPDATE. */
function sqlExcluded(columna: string) {
  return sql.raw(`excluded.${columna}`);
}
