import { BadRequestException, ConflictException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { Cron } from '@nestjs/schedule';
import { sql, SQL } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '../../db/schema';
import { DB } from '../../db/tokens';
import { comoPlataforma, comoTenant } from '../../db/contexto-rls';
import { BloqueoRetencionDto, PoliticaRetencionDto, TipoRetencion, TIPOS_RETENCION } from './retencion.dto';
import { eliminarArchivoRetenido } from './retencion-archivo';
import { archivoProtegidoSql } from './archivo-protegido';

type Conexion = Pick<PostgresJsDatabase<typeof schema>, 'execute'>;
export async function filas<T = Record<string, any>>(db: Conexion, consulta: SQL): Promise<T[]> {
  const resultado = await db.execute(consulta);
  return (Array.isArray(resultado) ? resultado : (resultado as any).rows) as T[];
}
const FUENTES = new Set(['fichas_monitoreo', 'ficha_fotos', 'ficha_archivos_equipo', 'ficha_firmas',
  'informes', 'informe_versiones', 'cadenas_custodia', 'cadena_custodia_items', 'proyecto_sustentos',
  'proyecto_headcount_importaciones', 'certificados_calibracion', 'gas_archivos_originales', 'proyecto_documento']);
const bloqueo = sql`retencion_bloqueado(r.programa_id,r.tipo,r.fuente,r.recurso_id,r.ancestros)`;
const dependencias = sql`EXISTS(SELECT 1 FROM retencion_recursos hijo WHERE hijo.eliminado_en IS NULL
  AND hijo.id<>r.id AND r.recurso_id=ANY(hijo.ancestros))`;
const vencidos = (programa: string) => sql`r.programa_id=${programa}::uuid AND r.eliminado_en IS NULL
  AND p.activa AND r.fecha_base <= now() - make_interval(days=>p.dias)`;

@Injectable()
export class RetencionService {
  private readonly logger = new Logger(RetencionService.name);
  private trabajando = false;
  constructor(@Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>) {}

  private async auditoria(db: Conexion, programa: string, actor: string | null, accion: string, datos: unknown) {
    await db.execute(sql`INSERT INTO auditoria_acciones(usuario_id,accion,tabla_afectada,registro_id,datos_despues)
      VALUES(${actor}::uuid,${accion},'retencion_politicas',${programa}::uuid,${JSON.stringify({ programaId: programa, usuarioId: actor, datos })}::jsonb)`);
  }
  async estado(programa: string) {
    const politicas = await filas(this.db, sql`SELECT * FROM retencion_politicas WHERE programa_id=${programa}::uuid`);
    return {
      politicas: TIPOS_RETENCION.map(tipo => politicas.find(p => p.tipo === tipo) ?? { tipo, dias: null, activa: false, version: 0 }),
      bloqueos: await filas(this.db, sql`SELECT * FROM retencion_bloqueos WHERE programa_id=${programa}::uuid ORDER BY creado_en DESC LIMIT 100`),
      ejecuciones: await filas(this.db, sql`SELECT * FROM retencion_ejecuciones WHERE programa_id=${programa}::uuid ORDER BY inicio DESC LIMIT 30`),
      archivos: await filas(this.db, sql`SELECT estado,count(*)::int cantidad FROM retencion_archivos_pendientes WHERE programa_id=${programa}::uuid GROUP BY estado`),
      proyectos: await filas(this.db, sql`SELECT id,nombre FROM proyectos WHERE programa_id=${programa}::uuid ORDER BY nombre`),
      vistaPrevia: await this.previsualizar(programa),
    };
  }
  async recursos(programa: string) {
    return filas(this.db, sql`SELECT id,recurso_id,tipo,fuente,nombre,fecha_base FROM retencion_recursos WHERE programa_id=${programa}::uuid
      AND eliminado_en IS NULL ORDER BY fecha_base LIMIT 500`);
  }
  async previsualizar(programa: string) {
    return filas(this.db, sql`SELECT r.tipo,count(*)::int vencidos,
      count(*) FILTER(WHERE ${bloqueo})::int bloqueados,
      count(*) FILTER(WHERE NOT ${bloqueo} AND ${dependencias})::int con_dependencias,
      count(*) FILTER(WHERE NOT ${bloqueo} AND NOT ${dependencias})::int eliminables
      FROM retencion_recursos r JOIN retencion_politicas p ON p.programa_id=r.programa_id AND p.tipo=r.tipo
      WHERE ${vencidos(programa)} GROUP BY r.tipo`);
  }
  async guardar(programa: string, tipo: TipoRetencion, dto: PoliticaRetencionDto, actor: string) {
    if (!TIPOS_RETENCION.includes(tipo)) throw new BadRequestException('Tipo de dato no válido');
    return this.db.transaction(async tx => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(69365023)`);
      const [anterior] = await filas(tx, sql`SELECT * FROM retencion_politicas WHERE programa_id=${programa}::uuid AND tipo=${tipo}`);
      if ((anterior?.version ?? 0) !== dto.version) throw new ConflictException('La regla cambió. Actualiza antes de guardar.');
      const [actual] = await filas(tx, sql`INSERT INTO retencion_politicas(programa_id,tipo,dias,activa,actualizado_por)
        VALUES(${programa}::uuid,${tipo},${dto.dias},${dto.activa},${actor}::uuid)
        ON CONFLICT(programa_id,tipo) DO UPDATE SET dias=EXCLUDED.dias,activa=EXCLUDED.activa,
        actualizado_por=EXCLUDED.actualizado_por,actualizado_en=now(),version=retencion_politicas.version+1 RETURNING *`);
      await this.auditoria(tx, programa, actor, 'retencion.politica', { anterior, actual });
      return actual;
    });
  }
  async bloquear(programa: string, dto: BloqueoRetencionDto, actor: string) {
    if (dto.proyectoId && dto.recursoRegistroId) throw new BadRequestException('Elige proyecto o recurso.');
    return this.db.transaction(async tx => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(69365023)`);
      let recurso: Record<string, any> | undefined;
      if (dto.recursoRegistroId) {
        [recurso] = await filas(tx, sql`SELECT * FROM retencion_recursos WHERE id=${dto.recursoRegistroId}::uuid
          AND programa_id=${programa}::uuid AND eliminado_en IS NULL`);
        if (!recurso) throw new NotFoundException('Recurso no disponible en esta organización.');
      }
      if (dto.proyectoId && !(await filas(tx, sql`SELECT id FROM proyectos WHERE id=${dto.proyectoId}::uuid AND programa_id=${programa}::uuid`)).length)
        throw new NotFoundException('Proyecto no disponible en esta organización.');
      const [hold] = await filas(tx, sql`INSERT INTO retencion_bloqueos(programa_id,tipo,fuente,recurso_id,proyecto_id,motivo,creado_por)
        VALUES(${programa}::uuid,${recurso?.tipo ?? dto.tipo ?? null},${recurso?.fuente ?? null},${recurso?.recurso_id ?? null}::uuid,
        ${dto.proyectoId ?? null}::uuid,${dto.motivo},${actor}::uuid) RETURNING *`);
      await this.auditoria(tx, programa, actor, 'retencion.bloquear', hold);
      return hold;
    });
  }
  async liberar(programa: string, id: string, motivo: string, actor: string) {
    return this.db.transaction(async tx => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(69365023)`);
      const [hold] = await filas(tx, sql`UPDATE retencion_bloqueos SET liberado_en=now(),liberado_por=${actor}::uuid,motivo_liberacion=${motivo}
        WHERE id=${id}::uuid AND programa_id=${programa}::uuid AND liberado_en IS NULL RETURNING *`);
      if (!hold) throw new NotFoundException('Retención legal activa no encontrada.');
      await this.auditoria(tx, programa, actor, 'retencion.liberar', hold);
      return hold;
    });
  }

  /** Batches acotados; cada recurso y su auditoría se confirman juntos. */
  async ejecutar(programa: string, origen: 'cron' | 'manual', actor: string | null) {
    const [ejecucion] = await filas(this.db, sql`INSERT INTO retencion_ejecuciones(programa_id,origen,usuario_id)
      VALUES(${programa}::uuid,${origen},${actor}::uuid) RETURNING *`);
    let eliminados = 0, errores = 0;
    const omitidos: string[] = [];
    const resumen = await this.previsualizar(programa);
    let detalle: string | null = null;
    try {
      for (let i = 0; i < 100; i++) {
        let seleccionado: string | undefined;
        try {
          const resultado = await this.db.transaction(async tx => {
            await tx.execute(sql`SELECT pg_advisory_xact_lock(69365023)`);
            const [r] = await filas(tx, sql`SELECT r.* FROM retencion_recursos r JOIN retencion_politicas p
              ON p.programa_id=r.programa_id AND p.tipo=r.tipo WHERE ${vencidos(programa)} AND NOT ${bloqueo}
              AND NOT ${dependencias} AND NOT(r.id=ANY(${`{${omitidos.join(',')}}`}::uuid[])) ORDER BY r.fecha_base LIMIT 1`);
            if (!r) return false;
            seleccionado = r.id;
            if (!FUENTES.has(r.fuente)) throw new Error('Fuente de retención no permitida');
            const tabla = sql.identifier(r.fuente === 'proyecto_documento' ? 'proyectos' : r.fuente);
            // NOWAIT evita inversión de cerrojos con un borrado manual concurrente.
            await tx.execute(sql`SELECT id FROM ${tabla} WHERE id=${r.recurso_id}::uuid FOR UPDATE NOWAIT`);
            await tx.execute(sql`SELECT set_config('sigma.retencion_actor',${actor ?? ''},true),
              set_config('sigma.retencion_ejecucion',${ejecucion.id},true),set_config('sigma.retencion_origen',${origen},true)`);
            if (r.fuente === 'proyecto_documento') {
              await tx.execute(sql`UPDATE proyectos SET sustento_doc_url=NULL,sustento_doc_nombre=NULL WHERE id=${r.recurso_id}::uuid`);
            } else {
              await tx.execute(sql`DELETE FROM ${tabla} WHERE id=${r.recurso_id}::uuid`);
            }
            return true;
          });
          if (!resultado) break;
          eliminados++;
        } catch (error) {
          errores++;
          detalle = 'Uno o más recursos no pudieron eliminarse; se reintentarán en la siguiente ejecución.';
          if (seleccionado) omitidos.push(seleccionado); else throw error;
          await this.auditoria(this.db, programa, actor, 'retencion.error', { ejecucionId: ejecucion.id, recursoRegistroId: seleccionado });
        }
      }
      errores += await this.procesarArchivos(programa, actor);
    } catch {
      errores++;
      detalle = 'Ejecución incompleta. Los recursos pendientes se reintentarán.';
    }
    const [final] = await filas(this.db, sql`UPDATE retencion_ejecuciones SET fin=now(),
      candidatos=${resumen.reduce((n, r) => n + r.vencidos, 0)},bloqueados=${resumen.reduce((n, r) => n + r.bloqueados, 0)},
      eliminados=${eliminados},errores=${errores},detalle_error=${detalle} WHERE id=${ejecucion.id}::uuid RETURNING *`);
    return final;
  }

  async procesarArchivos(programa: string, actor: string | null) {
    let errores = 0;
    const pendientes = await filas(this.db, sql`SELECT id FROM retencion_archivos_pendientes WHERE programa_id=${programa}::uuid
      AND estado IN ('pendiente','error') ORDER BY COALESCE(procesado_en,creado_en),creado_en LIMIT 100`);
    for (const pendiente of pendientes) {
      try {
        await this.db.transaction(async tx => {
          await tx.execute(sql`SELECT pg_advisory_xact_lock(69365023)`);
          const [a] = await filas(tx, sql`SELECT a.*,r.tipo,r.fuente,r.recurso_id,r.ancestros FROM retencion_archivos_pendientes a
            JOIN retencion_recursos r ON r.id=a.recurso_registro_id WHERE a.id=${pendiente.id}::uuid
            AND a.estado IN ('pendiente','error') FOR UPDATE OF a SKIP LOCKED`);
          if (!a) return;
          // Se comprueban referencias de TODAS las organizaciones, no solo la actual.
          const [proteccion] = await filas(tx, archivoProtegidoSql(a.url));
          if (proteccion.protegido || a.url.startsWith('/uploads/firmas_monitoristas/')) {
            await tx.execute(sql`UPDATE retencion_archivos_pendientes SET procesado_en=now() WHERE id=${a.id}::uuid`);
            return;
          }
          const estado = await eliminarArchivoRetenido(a.url);
          await tx.execute(sql`UPDATE retencion_archivos_pendientes SET estado=${estado},intentos=intentos+1,
            procesado_en=now(),ultimo_error=NULL WHERE id=${a.id}::uuid`);
          await this.auditoria(tx, programa, actor, 'retencion.archivo.eliminar', { id: a.id, estado });
        });
      } catch {
        errores++;
        await this.db.execute(sql`UPDATE retencion_archivos_pendientes SET estado='error',intentos=intentos+1,
          ultimo_error='No se pudo eliminar de forma segura; se reintentará.',procesado_en=now() WHERE id=${pendiente.id}::uuid`);
        await this.auditoria(this.db, programa, actor, 'retencion.archivo.error', { archivoPendienteId: pendiente.id });
      }
    }
    return errores;
  }
  @Cron('0 * * * *', { name: 'retencion-datos', timeZone: 'America/Lima' })
  async automatica() {
    if (this.trabajando) return;
    this.trabajando = true;
    try {
      // HT-21: la lista cruza organizaciones; cada ejecución corre con el tenant
      // de su programa (programas.id = tenant_id), aislada de las demás.
      const programas = await comoPlataforma('retención: programas con trabajo pendiente', () =>
        filas(this.db, sql`SELECT programa_id FROM retencion_politicas WHERE activa
          UNION SELECT programa_id FROM retencion_archivos_pendientes WHERE estado IN ('pendiente','error')`));
      for (const p of programas) {
        try { await comoTenant(p.programa_id, () => this.ejecutar(p.programa_id, 'cron', null)); }
        catch { this.logger.error('Falló una ejecución automática de retención; se reintentará.'); }
      }
    } finally { this.trabajando = false; }
  }
}
