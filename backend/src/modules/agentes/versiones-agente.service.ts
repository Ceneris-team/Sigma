import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '../../db/schema';
import { DB } from '../../db/tokens';
import { ConfiguracionEspacioService } from '../configuracion-espacio/configuracion-espacio.service';
import type { JwtPayload } from '../auth/jwt-payload.interface';
import type { PublicarVersionAgenteDto } from './versiones-agente.dto';

@Injectable()
export class VersionesAgenteService {
  constructor(
    @Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>,
    private readonly espacios: ConfiguracionEspacioService,
  ) {}

  async historial(codigo: string, agenteId: string, actor: JwtPayload) {
    const p = await this.espacios.programaAdministrable(codigo, actor);
    const [a] = await this.db.execute(
      sql`SELECT id,nombre,descripcion,meta_puntos_por_dia AS "metaPuntosPorDia",clave FROM agentes_monitoreo WHERE id=${agenteId} AND programa_id=${p.id}`,
    );
    if (!a)
      throw new NotFoundException('Agente no encontrado en este espacio.');
    const versiones = await this.db
      .execute(sql`SELECT id,version,definicion,autor_nombre AS autor,created_at AS fecha,motivo,origen,
      (SELECT count(*)::int FROM fichas_monitoreo f WHERE f.agente_version_id=v.id) AS fichas
      FROM agente_definicion_versiones v WHERE agente_id=${agenteId} AND programa_id=${p.id} ORDER BY version DESC`);
    return { agente: a, versiones: [...versiones] };
  }

  async publicar(
    codigo: string,
    agenteId: string,
    dto: PublicarVersionAgenteDto,
    actor: JwtPayload,
  ) {
    const p = await this.espacios.programaAdministrable(codigo, actor);
    return this.db.transaction(async (tx) => {
      const [a] = await tx.execute(
        sql`SELECT * FROM agentes_monitoreo WHERE id=${agenteId} AND programa_id=${p.id} FOR UPDATE`,
      );
      if (!a)
        throw new NotFoundException('Agente no encontrado en este espacio.');
      const [ultima] = await tx.execute(
        sql`SELECT version FROM agente_definicion_versiones WHERE agente_id=${agenteId} ORDER BY version DESC LIMIT 1`,
      );
      const vigente = Number(ultima?.version ?? 0);
      if (dto.versionActual !== vigente)
        throw new ConflictException(
          'Se publicó otra versión. Actualiza el historial antes de continuar.',
        );
      const descripcion = dto.descripcion.trim();
      const motivo = dto.motivo.trim();
      if (!motivo)
        throw new BadRequestException('Escribe el motivo de la nueva versión.');
      if (
        descripcion === (a.descripcion ?? '') &&
        Number(dto.metaPuntosPorDia) === Number(a.meta_puntos_por_dia)
      )
        throw new BadRequestException('No hay cambios para publicar.');
      await tx.execute(
        sql`SELECT set_config('sigma.publicando_agente',${agenteId},true)`,
      );
      const [nuevo] = await tx.execute(
        sql`UPDATE agentes_monitoreo SET descripcion=${descripcion || null},meta_puntos_por_dia=${dto.metaPuntosPorDia} WHERE id=${agenteId} RETURNING *`,
      );
      const [v] =
        await tx.execute(sql`INSERT INTO agente_definicion_versiones(tenant_id,programa_id,agente_id,version,definicion,creado_por,autor_nombre,motivo,origen)
        SELECT ${p.id},${p.id},${agenteId},${vigente + 1},definicion_agente_actual(a),${actor.sub},trim(u.nombres||' '||u.apellidos),${motivo},'publicacion'
        FROM agentes_monitoreo a CROSS JOIN usuarios u WHERE a.id=${agenteId} AND u.id=${actor.sub} RETURNING id,version,autor_nombre AS autor,created_at AS fecha`);
      if (!v || !nuevo)
        throw new BadRequestException('No se pudo registrar la publicación.');
      return v;
    });
  }
}
