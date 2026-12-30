import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { and, desc, eq, inArray, isNull, sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '../../db/schema';
import { DB } from '../../db/tokens';
import {
  fichaConflictosSync,
  fichasMonitoreo,
} from '../../db/schema/monitoreo';
import { agentesMonitoreo } from '../../db/schema/proyectos';
import { resolverEquipoCampo } from '../../common/equipos-campo';
import {
  filtroPrograma,
  programaActual,
  programaIdParaNuevo,
} from '../../common/programa-contexto';
import type { FormularioEsquema } from '../agentes/formulario-esquema';
import {
  validarDatosFicha,
  type ErrorDatoFicha,
} from '../agentes/datos-ficha-esquema';
import { proyectoUsaPlantillaExcel } from '../../common/preset-programa';
import { CodigosFichaService } from './codigos-ficha.service';
import {
  ESTADOS_RECALCULABLES,
  esEstadoRecalculable,
} from './ficha-completitud.util';
import { validarTrabajadorEvaluadoSiPresente } from './monitoreo-validacion-trabajador.util';
import type {
  GuardarFichaDinamicaDto,
  ResolverConflictoFichaDto,
} from './dto/guardar-ficha-dinamica.dto';

type Db = PostgresJsDatabase<typeof schema>;
type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];
type Guardado = {
  fichaId: string;
  codigoCadena: string;
  versionEdicion: number;
  siguientePaso: GuardarFichaDinamicaDto['accion'];
};
type ConflictoDetectado = { conflictoId: string; fichaId?: never };

const camposComparacion = [
  'proyectoId',
  'equipoId',
  'personalId',
  'fechaCampo',
  'horaInicio',
  'horaFin',
  'dniEvaluado',
  'nombreEvaluado',
  'puestoEvaluado',
  'areaEvaluado',
  'puntoMonitoreo',
  'notasCampo',
] as const;

type TipoReferencia = 'puesto' | 'area' | 'fuente';

export interface DefinicionFichaDinamica {
  agente: {
    id: string;
    nombre: string;
    clave: string;
    tipoReferencia: TipoReferencia;
  };
  /** Revisión publicada que usará una ficha NUEVA (HU-26 la fija al insertar). */
  version: number;
  versionId: string;
  formulario: FormularioEsquema;
}

/**
 * HT-43-T03: clave técnica de `datos_agente` que indica que la ficha no evalúa
 * a una persona (agente de área o fuente). La lee `colaboradorNoAplicaEnFicha`.
 */
export const CLAVE_SIN_COLABORADOR = 'colaboradorNoAplica';

/**
 * Prefijo de la cadena por día a partir de la clave del agente:
 * `ruido-impacto` → `RI`, `radon` → `RAD`. Máximo 4 caracteres.
 */
export function prefijoCadena(clave: string): string {
  const partes = clave.split(/[-_]+/).filter(Boolean);
  const p =
    partes.length > 1
      ? partes.map((x) => x[0]).join('')
      : (partes[0] ?? 'AG').slice(0, 3);
  return p.toUpperCase().slice(0, 4) || 'AG';
}

/**
 * HT-43-T04: claves de `datos_agente` que no pertenecen al formulario (las
 * guardan otros flujos, como el monitorista elegido en firmas). Una edición de
 * la ficha no debe borrarlas.
 */
export function datosFueraDelFormulario(
  formulario: FormularioEsquema,
  datos: unknown,
): Record<string, unknown> {
  if (!datos || typeof datos !== 'object' || Array.isArray(datos)) return {};
  const propias = new Set(
    formulario.secciones.flatMap((s) => s.campos.map((c) => c.clave)),
  );
  return Object.fromEntries(
    Object.entries(datos as Record<string, unknown>).filter(
      ([k]) => !propias.has(k),
    ),
  );
}

/** Cómo se vincula la ficha según el tipo de referencia del agente. */
export const VINCULACION_POR_REFERENCIA: Record<
  TipoReferencia,
  'trabajador' | 'area' | 'punto_fisico'
> = {
  puesto: 'trabajador',
  area: 'area',
  fuente: 'punto_fisico',
};

/**
 * HT-43-T02: datos de cabecera que exige pasar a firmas, según a quién o qué
 * evalúa el agente. Las claves llevan prefijo `cabecera.` para no chocar con
 * las del formulario (que solo usan `[a-z0-9_]`).
 */
export function erroresCabecera(
  tipo: TipoReferencia,
  d: Pick<
    GuardarFichaDinamicaDto,
    'dniEvaluado' | 'nombreEvaluado' | 'areaEvaluado' | 'puntoMonitoreo'
  >,
): ErrorDatoFicha[] {
  const falta = (v?: string) => !v?.trim();
  const e: ErrorDatoFicha[] = [];
  const obligatorio = 'Este campo es obligatorio.';
  if (tipo === 'puesto') {
    if (falta(d.dniEvaluado))
      e.push({ clave: 'cabecera.dniEvaluado', mensaje: obligatorio });
    if (falta(d.nombreEvaluado))
      e.push({ clave: 'cabecera.nombreEvaluado', mensaje: obligatorio });
  } else if (tipo === 'area') {
    if (falta(d.areaEvaluado))
      e.push({ clave: 'cabecera.areaEvaluado', mensaje: obligatorio });
  } else if (falta(d.puntoMonitoreo)) {
    e.push({ clave: 'cabecera.puntoMonitoreo', mensaje: obligatorio });
  }
  return e;
}

/**
 * HT-43 (SIG-342): ficha única para los agentes cuyo formulario se diseñó en
 * el editor (motor `formularios-editor-v1`).
 *
 * - La pantalla se arma con la definición publicada, no con código propio
 *   por agente: el mismo servicio sirve a cualquier agente y a cualquier
 *   espacio (San Martín, Cerro Verde u otro tenant).
 * - Una ficha ya creada se edita SIEMPRE con la definición que congeló al
 *   nacer (`fichas_monitoreo.agente_definicion`, HU-26), aunque luego se
 *   publique otra versión del agente.
 * - Los agentes con formulario en código siguen en sus pantallas actuales.
 */
@Injectable()
export class MonitoreoFichaDinamicaService {
  constructor(
    @Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>,
    private readonly codigosFichaService: CodigosFichaService,
  ) {}

  /** Agente del programa de la petición, con su formulario diseñado (o null). */
  private async agenteDelPrograma(agenteId: string, db: Db) {
    const ctx = programaActual();
    const [a] = await db
      .select({
        id: agentesMonitoreo.id,
        nombre: agentesMonitoreo.nombre,
        clave: agentesMonitoreo.clave,
        tipoReferencia: agentesMonitoreo.tipoReferencia,
        tieneFormulario: sql<boolean>`(${agentesMonitoreo.formularioEsquema} IS NOT NULL)`,
      })
      .from(agentesMonitoreo)
      .where(
        and(
          eq(agentesMonitoreo.id, agenteId),
          ctx
            ? eq(agentesMonitoreo.programaId, ctx.id)
            : filtroPrograma(agentesMonitoreo.programaId),
        ),
      )
      .limit(1);
    if (!a)
      throw new NotFoundException('Agente no encontrado en este espacio.');
    return a;
  }

  /** Definición vigente: la última versión publicada del agente. */
  async obtenerDefinicion(
    agenteId: string,
    db = this.db,
  ): Promise<DefinicionFichaDinamica> {
    const a = await this.agenteDelPrograma(agenteId, db);
    if (!a.tieneFormulario)
      throw new UnprocessableEntityException(
        `«${a.nombre}» usa un formulario en código; se llena desde su pantalla propia.`,
      );
    const [v] = await db.execute<{
      id: string;
      version: number;
      formulario: FormularioEsquema | null;
    }>(sql`
      SELECT id, version, definicion->'formulario' AS formulario
      FROM agente_definicion_versiones
      WHERE agente_id=${a.id} ORDER BY version DESC LIMIT 1`);
    if (!v?.formulario)
      throw new UnprocessableEntityException(
        `«${a.nombre}» no tiene un formulario publicado.`,
      );
    return {
      agente: {
        id: a.id,
        nombre: a.nombre,
        clave: a.clave,
        tipoReferencia: a.tipoReferencia,
      },
      version: Number(v.version),
      versionId: v.id,
      formulario: v.formulario,
    };
  }

  /**
   * Formulario con el que se valida un guardado: el congelado en la ficha si
   * ya existe, o el vigente si es nueva. Devuelve también la ficha existente.
   */
  async formularioParaGuardar(
    dto: Pick<GuardarFichaDinamicaDto, 'fichaId' | 'agenteId'>,
    db: Db | Tx = this.db,
  ) {
    const def = await this.obtenerDefinicion(dto.agenteId, db);
    if (!dto.fichaId)
      return { def, formulario: def.formulario, existente: null };

    const [f] = await db
      .select({
        id: fichasMonitoreo.id,
        agenteId: fichasMonitoreo.agenteId,
        estado: fichasMonitoreo.estado,
        versionEdicion: fichasMonitoreo.versionEdicion,
        codigoCadena: fichasMonitoreo.codigoCadena,
        agenteDefinicion: fichasMonitoreo.agenteDefinicion,
        datosAgente: fichasMonitoreo.datosAgente,
      })
      .from(fichasMonitoreo)
      .where(
        and(
          eq(fichasMonitoreo.id, dto.fichaId),
          filtroPrograma(fichasMonitoreo.tenantId),
        ),
      )
      .limit(1);
    if (!f) throw new NotFoundException('Ficha no encontrada');
    if (f.agenteId !== dto.agenteId)
      throw new BadRequestException('La ficha pertenece a otro agente.');
    const congelado = (f.agenteDefinicion as { formulario?: FormularioEsquema })
      ?.formulario;
    return { def, formulario: congelado ?? def.formulario, existente: f };
  }

  private async resolverEquipoId(
    proyectoId: string,
    equipoId?: string,
    db: Db | Tx = this.db,
  ): Promise<string | null> {
    return resolverEquipoCampo(db, proyectoId, equipoId);
  }

  /**
   * HT-43-T03 (multicadena): código de cadena con el formato del espacio.
   * - Programas con plantilla Excel (Cerro Verde): código por día
   *   `{DD.MM}_{PREFIJO}-{nn}_…`, igual que el resto de cadenas de CV.
   * - Resto (San Martín): correlativo `GLO.SM.…`.
   */
  private async generarCodigoCadena(
    def: DefinicionFichaDinamica,
    dto: GuardarFichaDinamicaDto,
    db: Db,
  ): Promise<string> {
    if (await proyectoUsaPlantillaExcel(db, dto.proyectoId)) {
      return this.codigosFichaService.generarCodigoCadenaPorDia(
        dto.proyectoId,
        def.agente.id,
        prefijoCadena(def.agente.clave),
        {
          personalId: dto.personalId ?? null,
          fechaCampo: dto.fechaCampo,
          puestoTrabajo:
            dto.puestoEvaluado ??
            dto.areaEvaluado ??
            dto.puntoMonitoreo ??
            null,
          admiteCadenaDeArea: def.agente.tipoReferencia !== 'puesto',
        },
        db,
      );
    }
    return this.codigosFichaService.generarCodigo(
      dto.proyectoId,
      def.agente.id,
      def.agente.nombre,
      '',
      db,
    );
  }

  async guardar(
    dto: GuardarFichaDinamicaDto,
    usuarioId?: string | null,
  ): Promise<Guardado | ConflictoDetectado> {
    if (!dto.fichaId) return this.guardarEn(this.db, dto, usuarioId);
    if (!dto.versionEdicion || !dto.intentoEdicionId) {
      throw new BadRequestException(
        'Vuelve a abrir la ficha para cargar su versión de edición.',
      );
    }
    return this.db.transaction(async (tx) => {
      const tenantId = programaIdParaNuevo();
      const [previo] = await tx
        .select({
          id: fichaConflictosSync.id,
          fichaId: fichaConflictosSync.fichaId,
        })
        .from(fichaConflictosSync)
        .where(
          and(
            eq(fichaConflictosSync.tenantId, tenantId),
            eq(fichaConflictosSync.intentoId, dto.intentoEdicionId!),
          ),
        );
      if (previo) {
        if (previo.fichaId !== dto.fichaId)
          throw new BadRequestException('El intento pertenece a otra ficha.');
        return { conflictoId: previo.id };
      }
      return this.guardarEn(tx, dto, usuarioId, tx);
    });
  }

  private async guardarEn(
    db: Db | Tx,
    dto: GuardarFichaDinamicaDto,
    usuarioId?: string | null,
    registrarConflictoEn?: Tx,
  ): Promise<Guardado | ConflictoDetectado> {
    const { def, formulario, existente } = await this.formularioParaGuardar(
      dto,
      db,
    );

    if (dto.horaFin <= dto.horaInicio)
      throw new BadRequestException(
        'La hora de fin debe ser posterior a la de inicio.',
      );
    await validarTrabajadorEvaluadoSiPresente(db, {
      proyectoId: dto.proyectoId,
      personalId: dto.personalId,
      dniEvaluado: dto.dniEvaluado,
      fechaCampo: dto.fechaCampo,
    });

    // HT-43-T02: los valores se validan contra el esquema de la ficha (el
    // congelado si ya existe). Borrador: solo forma; firmas: también lo
    // obligatorio. Se guarda la versión normalizada, nunca el cuerpo crudo.
    const modo = dto.accion === 'firmas' ? 'envio' : 'borrador';
    const r = validarDatosFicha(formulario, dto.datosAgente, modo);
    const errores = [
      ...(modo === 'envio'
        ? erroresCabecera(def.agente.tipoReferencia, dto)
        : []),
      ...r.errores,
    ];
    if (errores.length)
      throw new UnprocessableEntityException({
        message:
          errores.length === 1
            ? `Revisa la ficha: ${errores[0].mensaje}`
            : `Revisa la ficha: hay ${errores.length} campos por corregir.`,
        errores,
      });
    // HT-43-T03: marca técnica (fuera del esquema) para que firmas y
    // completitud no pidan la firma del trabajador en agentes de área/fuente.
    // HT-43-T04: las claves que no son del formulario las escriben otros
    // flujos (el monitorista elegido en firmas, la sincronización offline):
    // se conservan. Las del formulario se reemplazan por lo enviado, así que
    // un campo vaciado desaparece.
    const datosAgente: Record<string, unknown> = {
      ...datosFueraDelFormulario(formulario, existente?.datosAgente),
      ...r.datos,
      ...(def.agente.tipoReferencia === 'puesto'
        ? {}
        : { [CLAVE_SIN_COLABORADOR]: true }),
    };
    const equipoId = await this.resolverEquipoId(
      dto.proyectoId,
      dto.equipoId,
      db,
    );
    // Una ficha conserva su código; una nueva (otra cadena de la misma
    // jornada) recibe uno nuevo con el formato del espacio.
    const codigoCadena =
      existente?.codigoCadena ||
      dto.codigoCadena?.trim() ||
      (await this.generarCodigoCadena(def, dto, db));

    // Resultado principal → columnas que usan cadenas de custodia e informes.
    const campos = formulario.secciones.flatMap((s) => s.campos);
    const principal =
      campos.find((c) => c.clave === 'resultado' && c.tipo === 'numero') ??
      campos.find((c) => c.tipo === 'numero' && c.obligatorio);
    const valorPrincipal = principal ? datosAgente[principal.clave] : undefined;
    const valor =
      typeof valorPrincipal === 'number' && Number.isFinite(valorPrincipal)
        ? String(valorPrincipal)
        : null;

    const valores = {
      proyectoId: dto.proyectoId,
      personalId: dto.personalId ?? null,
      vinculacionTipo: VINCULACION_POR_REFERENCIA[def.agente.tipoReferencia],
      datosAgente,
      equipoId,
      agenteId: def.agente.id,
      fechaCampo: dto.fechaCampo,
      horaInicio: dto.horaInicio,
      horaFin: dto.horaFin,
      dniEvaluado: dto.dniEvaluado?.trim() || null,
      nombreEvaluado: dto.nombreEvaluado?.trim() || null,
      puestoEvaluado: dto.puestoEvaluado?.trim() || null,
      areaEvaluado: dto.areaEvaluado?.trim() || null,
      puntoMonitoreo: dto.puntoMonitoreo?.trim() || null,
      valorMax: valor,
      unidad: principal?.unidad ?? '—',
      notasCampo: dto.notasCampo?.trim() || null,
      codigoCadena,
      updatedAt: new Date().toISOString(),
    };

    let guardada: { id: string; versionEdicion: number };
    const revision = {
      id: fichasMonitoreo.id,
      versionEdicion: fichasMonitoreo.versionEdicion,
    };
    if (existente) {
      const tenantId = programaIdParaNuevo();
      const fichaDelTenant = and(
        eq(fichasMonitoreo.id, existente.id),
        eq(fichasMonitoreo.tenantId, tenantId),
      );
      const actualizadas =
        existente.versionEdicion === dto.versionEdicion
          ? await db
              .update(fichasMonitoreo)
              .set(valores)
              .where(
                and(
                  fichaDelTenant,
                  eq(fichasMonitoreo.versionEdicion, dto.versionEdicion),
                  inArray(fichasMonitoreo.estado, ESTADOS_RECALCULABLES),
                ),
              )
              .returning(revision)
          : [];
      const [actualizada] = actualizadas;
      if (!actualizada) {
        const [actual] = await db
          .select({ version: fichasMonitoreo.versionEdicion })
          .from(fichasMonitoreo)
          .where(fichaDelTenant);
        if (!actual) throw new NotFoundException('Ficha no encontrada');
        if (actual.version === dto.versionEdicion) {
          throw new BadRequestException(
            'La ficha ya fue aprobada o anulada; no se puede editar.',
          );
        }
        if (!registrarConflictoEn)
          throw new ConflictException(
            'La ficha cambió. Vuelve a comparar las versiones.',
          );
        return this.registrarConflicto(
          registrarConflictoEn,
          {
            ...dto,
            equipoId: equipoId ?? undefined,
            datosAgente: r.datos,
          },
          existente.id,
          tenantId,
          actual.version,
          usuarioId,
        );
      }
      guardada = actualizada;
    } else {
      // El trigger de HU-26 fija agente_version_id y agente_definicion.
      [guardada] = await db
        .insert(fichasMonitoreo)
        .values({
          ...valores,
          estado: 'borrador',
          creadoPor: usuarioId ?? null,
          pendienteOffline: false,
        })
        .returning(revision);
    }

    return {
      fichaId: guardada.id,
      codigoCadena,
      versionEdicion: guardada.versionEdicion,
      siguientePaso: dto.accion === 'firmas' ? 'firmas' : 'borrador',
    };
  }

  private async registrarConflicto(
    tx: Tx,
    dto: GuardarFichaDinamicaDto,
    fichaId: string,
    tenantId: string,
    versionDetectada: number,
    usuarioId?: string | null,
  ): Promise<ConflictoDetectado> {
    const [nuevo] = await tx
      .insert(fichaConflictosSync)
      .values({
        tenantId,
        fichaId,
        intentoId: dto.intentoEdicionId!,
        versionBase: dto.versionEdicion!,
        versionDetectada,
        propuesta: { ...dto },
      })
      .onConflictDoNothing({
        target: [fichaConflictosSync.tenantId, fichaConflictosSync.intentoId],
      })
      .returning({ id: fichaConflictosSync.id });

    if (!nuevo) {
      const [previo] = await tx
        .select({
          id: fichaConflictosSync.id,
          fichaId: fichaConflictosSync.fichaId,
        })
        .from(fichaConflictosSync)
        .where(
          and(
            eq(fichaConflictosSync.tenantId, tenantId),
            eq(fichaConflictosSync.intentoId, dto.intentoEdicionId!),
          ),
        );
      if (previo.fichaId !== fichaId)
        throw new BadRequestException('El intento pertenece a otra ficha.');
      return { conflictoId: previo.id };
    }
    await tx.insert(schema.auditoriaAcciones).values({
      usuarioId,
      accion: 'ficha_sync.conflicto_detectado',
      tablaAfectada: 'fichas_monitoreo',
      registroId: fichaId,
      datosDespues: {
        tenantId,
        conflictoId: nuevo.id,
        versionBase: dto.versionEdicion,
        versionDetectada,
      },
    });
    return { conflictoId: nuevo.id };
  }

  async listarConflictos() {
    return this.db
      .select({
        id: fichaConflictosSync.id,
        fichaId: fichaConflictosSync.fichaId,
        fecha: fichaConflictosSync.fecha,
        versionBase: fichaConflictosSync.versionBase,
        codigoCadena: fichasMonitoreo.codigoCadena,
      })
      .from(fichaConflictosSync)
      .innerJoin(
        fichasMonitoreo,
        and(
          eq(fichaConflictosSync.fichaId, fichasMonitoreo.id),
          eq(fichaConflictosSync.tenantId, fichasMonitoreo.tenantId),
        ),
      )
      .where(
        and(
          filtroPrograma(fichaConflictosSync.tenantId),
          isNull(fichaConflictosSync.decision),
        ),
      )
      .orderBy(desc(fichaConflictosSync.fecha), desc(fichaConflictosSync.id));
  }

  async compararConflicto(id: string) {
    const [par] = await this.db
      .select({ conflicto: fichaConflictosSync, ficha: fichasMonitoreo })
      .from(fichaConflictosSync)
      .innerJoin(
        fichasMonitoreo,
        and(
          eq(fichaConflictosSync.fichaId, fichasMonitoreo.id),
          eq(fichaConflictosSync.tenantId, fichasMonitoreo.tenantId),
        ),
      )
      .where(
        and(
          eq(fichaConflictosSync.id, id),
          filtroPrograma(fichaConflictosSync.tenantId),
        ),
      );
    if (!par) throw new NotFoundException('Conflicto de ficha no encontrado.');
    const { ficha, conflicto } = par;
    const formulario = (
      ficha.agenteDefinicion as { formulario?: FormularioEsquema }
    ).formulario;
    const campos = formulario?.secciones.flatMap((seccion) => seccion.campos);
    const datos = ficha.datosAgente as Record<string, unknown>;
    const datosServidor = Object.fromEntries(
      (campos ?? []).map(({ clave }) => [clave, datos[clave]]),
    );
    return {
      id,
      fichaId: ficha.id,
      codigoCadena: ficha.codigoCadena,
      versionBase: conflicto.versionBase,
      versionEdicion: ficha.versionEdicion,
      decision: conflicto.decision,
      fechaResolucion: conflicto.fechaResolucion,
      puedeAplicar: esEstadoRecalculable(ficha.estado),
      campos:
        campos?.map((campo) => ({
          clave: campo.clave,
          etiqueta: campo.etiqueta,
        })) ?? [],
      servidor: {
        ...Object.fromEntries(
          camposComparacion.map((clave) => [clave, ficha[clave]]),
        ),
        datosAgente: datosServidor,
      },
      dispositivo: {
        ...Object.fromEntries(
          camposComparacion.map((clave) => [
            clave,
            conflicto.propuesta[clave] ?? null,
          ]),
        ),
        datosAgente: conflicto.propuesta.datosAgente,
      },
    };
  }

  async resolverConflicto(
    id: string,
    dto: ResolverConflictoFichaDto,
    usuarioId: string,
  ) {
    const tenantId = programaIdParaNuevo();
    return this.db.transaction(async (tx) => {
      const filtroConflicto = and(
        eq(fichaConflictosSync.id, id),
        eq(fichaConflictosSync.tenantId, tenantId),
      );
      const [conflicto] = await tx
        .select()
        .from(fichaConflictosSync)
        .where(filtroConflicto)
        .for('update');
      if (!conflicto)
        throw new NotFoundException('Conflicto de ficha no encontrado.');
      if (conflicto.decision) {
        if (conflicto.decision !== dto.decision)
          throw new ConflictException('Este conflicto ya fue resuelto.');
        return {
          decision: conflicto.decision,
          versionEdicion: conflicto.versionResuelta,
        };
      }
      const [ficha] = await tx
        .select({ version: fichasMonitoreo.versionEdicion })
        .from(fichasMonitoreo)
        .where(
          and(
            eq(fichasMonitoreo.id, conflicto.fichaId),
            eq(fichasMonitoreo.tenantId, tenantId),
          ),
        )
        .for('update');
      if (ficha.version !== dto.versionEdicion) {
        throw new ConflictException(
          'La ficha cambió. Vuelve a comparar las versiones.',
        );
      }

      let versionEdicion = ficha.version;
      if (dto.decision === 'dispositivo') {
        const guardada = await this.guardarEn(tx, {
          ...(conflicto.propuesta as unknown as GuardarFichaDinamicaDto),
          fichaId: conflicto.fichaId,
          versionEdicion: ficha.version,
        });
        if ('conflictoId' in guardada)
          throw new ConflictException('La ficha cambió.');
        versionEdicion = guardada.versionEdicion;
      }
      await tx
        .update(fichaConflictosSync)
        .set({
          decision: dto.decision,
          versionResuelta: versionEdicion,
          fechaResolucion: new Date().toISOString(),
        })
        .where(filtroConflicto);
      await tx.insert(schema.auditoriaAcciones).values({
        usuarioId,
        accion: 'ficha_sync.conflicto_resuelto',
        tablaAfectada: 'fichas_monitoreo',
        registroId: conflicto.fichaId,
        datosAntes: { versionEdicion: ficha.version },
        datosDespues: {
          tenantId,
          conflictoId: id,
          decision: dto.decision,
          versionEdicion,
        },
      });
      return {
        decision: dto.decision,
        versionEdicion,
        fichaAplicadaId:
          dto.decision === 'dispositivo' ? conflicto.fichaId : undefined,
      };
    });
  }
}
