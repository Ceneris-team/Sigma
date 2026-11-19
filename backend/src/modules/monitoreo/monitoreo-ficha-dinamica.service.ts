import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { and, eq, isNull, sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '../../db/schema';
import { DB } from '../../db/tokens';
import { fichasMonitoreo } from '../../db/schema/monitoreo';
import { agentesMonitoreo } from '../../db/schema/proyectos';
import { proyectoEquipos } from '../../db/schema/equipos';
import { filtroPrograma, programaActual } from '../../common/programa-contexto';
import type { FormularioEsquema } from '../agentes/formulario-esquema';
import {
  validarDatosFicha,
  type ErrorDatoFicha,
} from '../agentes/datos-ficha-esquema';
import { proyectoUsaPlantillaExcel } from '../../common/preset-programa';
import { CodigosFichaService } from './codigos-ficha.service';
import { esEstadoRecalculable } from './ficha-completitud.util';
import { validarTrabajadorEvaluadoSiPresente } from './monitoreo-validacion-trabajador.util';
import type { GuardarFichaDinamicaDto } from './dto/guardar-ficha-dinamica.dto';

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
  private async agenteDelPrograma(agenteId: string) {
    const ctx = programaActual();
    const [a] = await this.db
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
  async obtenerDefinicion(agenteId: string): Promise<DefinicionFichaDinamica> {
    const a = await this.agenteDelPrograma(agenteId);
    if (!a.tieneFormulario)
      throw new UnprocessableEntityException(
        `«${a.nombre}» usa un formulario en código; se llena desde su pantalla propia.`,
      );
    const [v] = await this.db.execute<{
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
  ) {
    const def = await this.obtenerDefinicion(dto.agenteId);
    if (!dto.fichaId)
      return { def, formulario: def.formulario, existente: null };

    const [f] = await this.db
      .select({
        id: fichasMonitoreo.id,
        agenteId: fichasMonitoreo.agenteId,
        estado: fichasMonitoreo.estado,
        codigoCadena: fichasMonitoreo.codigoCadena,
        agenteDefinicion: fichasMonitoreo.agenteDefinicion,
        datosAgente: fichasMonitoreo.datosAgente,
      })
      .from(fichasMonitoreo)
      .where(eq(fichasMonitoreo.id, dto.fichaId))
      .limit(1);
    if (!f) throw new NotFoundException('Ficha no encontrada');
    if (f.agenteId !== dto.agenteId)
      throw new BadRequestException('La ficha pertenece a otro agente.');
    if (!esEstadoRecalculable(f.estado))
      throw new BadRequestException(
        'La ficha ya fue aprobada o anulada; no se puede editar.',
      );
    const congelado = (f.agenteDefinicion as { formulario?: FormularioEsquema })
      ?.formulario;
    return { def, formulario: congelado ?? def.formulario, existente: f };
  }

  private async resolverEquipoId(
    proyectoId: string,
    equipoId?: string,
  ): Promise<string | null> {
    if (equipoId) return equipoId;
    const [asig] = await this.db
      .select({ equipoId: proyectoEquipos.equipoId })
      .from(proyectoEquipos)
      .where(
        and(
          eq(proyectoEquipos.proyectoId, proyectoId),
          isNull(proyectoEquipos.fechaDevolucion),
        ),
      )
      .limit(1);
    return asig?.equipoId ?? null;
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
  ): Promise<string> {
    if (await proyectoUsaPlantillaExcel(this.db, dto.proyectoId)) {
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
      );
    }
    return this.codigosFichaService.generarCodigo(
      dto.proyectoId,
      def.agente.id,
      def.agente.nombre,
    );
  }

  async guardar(dto: GuardarFichaDinamicaDto, usuarioId?: string | null) {
    const { def, formulario, existente } =
      await this.formularioParaGuardar(dto);

    if (dto.horaFin <= dto.horaInicio)
      throw new BadRequestException(
        'La hora de fin debe ser posterior a la de inicio.',
      );
    await validarTrabajadorEvaluadoSiPresente(this.db, {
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
    const equipoId = await this.resolverEquipoId(dto.proyectoId, dto.equipoId);
    // Una ficha conserva su código; una nueva (otra cadena de la misma
    // jornada) recibe uno nuevo con el formato del espacio.
    const codigoCadena =
      existente?.codigoCadena ||
      dto.codigoCadena?.trim() ||
      (await this.generarCodigoCadena(def, dto));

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

    let fichaId = existente?.id;
    if (fichaId) {
      await this.db
        .update(fichasMonitoreo)
        .set(valores)
        .where(eq(fichasMonitoreo.id, fichaId));
    } else {
      // El trigger de HU-26 fija agente_version_id y agente_definicion.
      const [nueva] = await this.db
        .insert(fichasMonitoreo)
        .values({
          ...valores,
          estado: 'borrador',
          creadoPor: usuarioId ?? null,
          pendienteOffline: false,
        })
        .returning({ id: fichasMonitoreo.id });
      fichaId = nueva.id;
    }

    return {
      fichaId,
      codigoCadena,
      siguientePaso: dto.accion === 'firmas' ? 'firmas' : 'borrador',
    };
  }
}
