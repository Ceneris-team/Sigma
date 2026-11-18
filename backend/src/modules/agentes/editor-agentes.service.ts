import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '../../db/schema';
import { DB } from '../../db/tokens';
import { ConfiguracionEspacioService } from '../configuracion-espacio/configuracion-espacio.service';
import type { JwtPayload } from '../auth/jwt-payload.interface';
import { CATALOGO_AGENTES_HIGIENE } from './agentes-catalogo.constants';
import {
  agenteDeBiblioteca,
  claveDesdeNombre,
  mismoFormulario,
  plantillaFormulario,
  validarFormulario,
  type FormularioEsquema,
} from './formulario-esquema';
import type {
  ClonarAgenteDto,
  CrearAgenteEditorDto,
  PublicarFormularioDto,
} from './editor-agentes.dto';

type Fila = Record<string, unknown>;

/**
 * HU-28 (SIG-104): crear, clonar, validar y publicar agentes con formulario
 * diseñado en el editor visual.
 *
 * Reglas para no romper lo existente:
 * - Solo se editan agentes NACIDOS en el editor (`formulario_esquema` no
 *   nulo). Los de formulario en código se pueden clonar, no convertir; la BD
 *   lo impide también (trigger hu28_motor_formulario de 0132).
 * - Un agente nuevo o clonado queda INACTIVO en el catálogo: la captura de
 *   campo con formularios diseñados no es parte de esta HU.
 * - Publicar reutiliza el contrato de HU-26: cerradura del agente, versión
 *   esperada (409) y una fila nueva e inmutable en agente_definicion_versiones.
 */
@Injectable()
export class EditorAgentesService {
  constructor(
    @Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>,
    private readonly espacios: ConfiguracionEspacioService,
  ) {}

  /** Agentes del espacio con su motor y la versión vigente. */
  async listar(codigo: string, actor: JwtPayload) {
    const p = await this.espacios.programaAdministrable(codigo, actor);
    const filas = await this.db.execute(sql`
      SELECT a.id,a.clave,a.nombre,a.activo,a.clonado_de AS "clonadoDe",
        (a.formulario_esquema IS NOT NULL) AS editable,
        coalesce((SELECT max(version) FROM agente_definicion_versiones v WHERE v.agente_id=a.id),0)::int AS "versionActual"
      FROM agentes_monitoreo a WHERE a.programa_id=${p.id} ORDER BY a.nombre`);
    return [...filas];
  }

  /** Biblioteca global: catálogo oficial y si la clave ya existe en el espacio. */
  async biblioteca(codigo: string, actor: JwtPayload) {
    const p = await this.espacios.programaAdministrable(codigo, actor);
    const filas = await this.db.execute<{ clave: string }>(
      sql`SELECT clave FROM agentes_monitoreo WHERE programa_id=${p.id}`,
    );
    const claves = new Set([...filas].map((f) => f.clave));
    return CATALOGO_AGENTES_HIGIENE.map((a) => ({
      clave: a.clave,
      nombre: a.nombre,
      descripcion: a.descripcion ?? null,
      tipoReferencia: a.tipoReferencia,
      metaPuntosPorDia: a.metaPuntosPorDia,
      enEspacio: claves.has(a.clave),
      formulario: plantillaFormulario(a),
    }));
  }

  /** Agente con su formulario vigente. Uno de código se devuelve de solo lectura. */
  async obtener(codigo: string, agenteId: string, actor: JwtPayload) {
    const p = await this.espacios.programaAdministrable(codigo, actor);
    const [a] = await this.db.execute(sql`
      SELECT a.id,a.clave,a.nombre,a.descripcion,a.activo,a.tipo_referencia AS "tipoReferencia",
        a.meta_puntos_por_dia::float AS "metaPuntosPorDia",a.clonado_de AS "clonadoDe",
        a.formulario_esquema AS formulario,
        coalesce((SELECT max(version) FROM agente_definicion_versiones v WHERE v.agente_id=a.id),0)::int AS "versionActual"
      FROM agentes_monitoreo a WHERE a.id=${agenteId} AND a.programa_id=${p.id}`);
    if (!a)
      throw new NotFoundException('Agente no encontrado en este espacio.');
    return { ...a, editable: a.formulario !== null };
  }

  validar(formulario: unknown) {
    return validarFormulario(formulario);
  }

  async crear(codigo: string, dto: CrearAgenteEditorDto, actor: JwtPayload) {
    const p = await this.espacios.programaAdministrable(codigo, actor);
    const nombre = dto.nombre.trim();
    const formulario = plantillaFormulario({
      clave: '',
      tipoReferencia: dto.tipoReferencia,
    });
    return this._insertar(p.id, {
      nombre,
      clave: dto.clave ?? claveDesdeNombre(nombre),
      descripcion: dto.descripcion?.trim() || null,
      tipoReferencia: dto.tipoReferencia,
      metaPuntosPorDia: dto.metaPuntosPorDia,
      formulario,
      clonadoDe: null,
    });
  }

  async clonar(codigo: string, dto: ClonarAgenteDto, actor: JwtPayload) {
    const p = await this.espacios.programaAdministrable(codigo, actor);
    const origen = agenteDeBiblioteca(dto.origen);
    if (!origen)
      throw new NotFoundException(
        'Ese agente no está en la biblioteca global.',
      );
    const nombre = dto.nombre.trim();
    return this._insertar(p.id, {
      nombre,
      clave: dto.clave ?? claveDesdeNombre(nombre),
      descripcion: origen.descripcion ?? null,
      tipoReferencia: origen.tipoReferencia,
      metaPuntosPorDia: origen.metaPuntosPorDia,
      formulario: plantillaFormulario(origen),
      clonadoDe: origen.clave,
    });
  }

  async publicar(
    codigo: string,
    agenteId: string,
    dto: PublicarFormularioDto,
    actor: JwtPayload,
  ) {
    const p = await this.espacios.programaAdministrable(codigo, actor);
    const motivo = dto.motivo.trim();
    if (!motivo)
      throw new BadRequestException('Escribe el motivo de la nueva versión.');
    const r = validarFormulario(dto.formulario);
    if (!r.valido)
      throw new UnprocessableEntityException({
        message: 'El formulario tiene errores; corrígelos antes de publicar.',
        errores: r.errores,
      });

    return this.db.transaction(async (tx) => {
      const [a] = await tx.execute(
        sql`SELECT * FROM agentes_monitoreo WHERE id=${agenteId} AND programa_id=${p.id} FOR UPDATE`,
      );
      if (!a)
        throw new NotFoundException('Agente no encontrado en este espacio.');
      if (a.formulario_esquema === null)
        throw new UnprocessableEntityException(
          'Este agente usa un formulario en código. Clónalo desde la biblioteca para diseñar uno propio.',
        );
      const [ultima] = await tx.execute(
        sql`SELECT version FROM agente_definicion_versiones WHERE agente_id=${agenteId} ORDER BY version DESC LIMIT 1`,
      );
      const vigente = Number(ultima?.version ?? 0);
      if (dto.versionActual !== vigente)
        throw new ConflictException(
          'Se publicó otra versión. Recarga el agente antes de continuar.',
        );

      const descripcion =
        dto.descripcion === undefined
          ? ((a.descripcion as string | null) ?? null)
          : dto.descripcion.trim() || null;
      const meta =
        dto.metaPuntosPorDia === undefined
          ? Number(a.meta_puntos_por_dia)
          : dto.metaPuntosPorDia;
      if (
        mismoFormulario(r.esquema, a.formulario_esquema) &&
        descripcion === ((a.descripcion as string | null) ?? null) &&
        meta === Number(a.meta_puntos_por_dia)
      )
        throw new BadRequestException('No hay cambios para publicar.');

      await tx.execute(
        sql`SELECT set_config('sigma.publicando_agente',${agenteId},true)`,
      );
      await tx.execute(sql`UPDATE agentes_monitoreo
        SET formulario_esquema=${JSON.stringify(r.esquema)}::jsonb,descripcion=${descripcion},meta_puntos_por_dia=${meta}
        WHERE id=${agenteId}`);
      const [v] = await tx.execute(sql`
        INSERT INTO agente_definicion_versiones(tenant_id,programa_id,agente_id,version,definicion,creado_por,autor_nombre,motivo,origen)
        SELECT a.tenant_id,a.programa_id,a.id,${vigente + 1},definicion_agente_actual(a),${actor.sub},trim(u.nombres||' '||u.apellidos),${motivo},'publicacion'
        FROM agentes_monitoreo a CROSS JOIN usuarios u WHERE a.id=${agenteId} AND u.id=${actor.sub}
        RETURNING id,version,autor_nombre AS autor,created_at AS fecha`);
      if (!v)
        throw new BadRequestException('No se pudo registrar la publicación.');
      return v;
    });
  }

  private async _insertar(
    programaId: string,
    d: {
      nombre: string;
      clave: string;
      descripcion: string | null;
      tipoReferencia: 'puesto' | 'area' | 'fuente';
      metaPuntosPorDia: number;
      formulario: FormularioEsquema;
      clonadoDe: string | null;
    },
  ) {
    if (d.clave.length < 2)
      throw new BadRequestException(
        'No se pudo derivar una clave del nombre; indícala.',
      );
    const choque = await this.db.execute<{ nombre: string; clave: string }>(
      sql`SELECT nombre,clave FROM agentes_monitoreo WHERE programa_id=${programaId} AND (clave=${d.clave} OR lower(nombre)=lower(${d.nombre}))`,
    );
    const [c] = [...choque];
    if (c)
      throw new ConflictException(
        c.clave === d.clave
          ? `Ya existe un agente con la clave «${d.clave}» en este espacio.`
          : `Ya existe un agente llamado «${c.nombre}» en este espacio.`,
      );
    try {
      // tenant_id lo deriva el trigger de 0117 desde el programa.
      // El AFTER INSERT de HU-26 registra la versión 1 con el formulario.
      const [nuevo] = await this.db.execute<Fila>(sql`
        INSERT INTO agentes_monitoreo(programa_id,nombre,clave,descripcion,tipo_referencia,meta_puntos_por_dia,activo,formulario_esquema,clonado_de)
        VALUES(${programaId},${d.nombre},${d.clave},${d.descripcion},${d.tipoReferencia}::tipo_referencia_agente,${d.metaPuntosPorDia},false,${JSON.stringify(d.formulario)}::jsonb,${d.clonadoDe})
        RETURNING id,clave,nombre`);
      return { ...nuevo, versionActual: 1 };
    } catch (e) {
      if ((e as { code?: string }).code === '23505')
        throw new ConflictException(
          'Ya existe un agente con ese nombre o clave en este espacio.',
        );
      throw e;
    }
  }
}
