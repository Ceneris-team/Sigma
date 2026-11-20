import {
  ConflictException,
  GoneException,
  Injectable,
  Logger,
  NotFoundException,
  OnModuleDestroy,
  OnModuleInit,
  ServiceUnavailableException,
  StreamableFile,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { mkdir, open, readdir, rename, rm, stat } from 'node:fs/promises';
import { resolve } from 'node:path';
import { sql } from 'drizzle-orm';
import { db } from '../../db/client';
import { comoTenant } from '../../db/contexto-rls';
import { ColaTrabajosService } from '../cola-trabajos/cola-trabajos.service';
import { idTrabajo } from '../cola-trabajos/cola-trabajos.config';
import {
  ErrorPermanente,
  type SobreTrabajo,
} from '../cola-trabajos/cola-trabajos.tipos';
import { generarZipOrganizacion } from './exportacion-organizacion.zip';

const TIPO = 'organizacion.exportar';
const VIGENCIA_MS = 24 * 60 * 60 * 1000;
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export const RAIZ_ZIP_ORGANIZACION = resolve(
  process.cwd(),
  'storage',
  'exportaciones-organizacion',
);
export const cerrojoBaja = (id: string) =>
  sql`SELECT pg_advisory_xact_lock(hashtextextended('hu47:' || ${id}::text, 0))`;
type Solicitud = { id: string };
type Resultado = { archivosAusentes: number };

@Injectable()
export class ExportacionOrganizacionService
  implements OnModuleInit, OnModuleDestroy
{
  private readonly raiz = RAIZ_ZIP_ORGANIZACION;
  private readonly logger = new Logger(ExportacionOrganizacionService.name);
  private limpieza?: NodeJS.Timeout;

  constructor(private readonly cola: ColaTrabajosService) {
    this.cola.registrar<Solicitud, Resultado>(TIPO, (sobre) =>
      this.generar(sobre),
    );
  }

  onModuleInit() {
    const limpiar = () =>
      void this.purgar().catch(() =>
        this.logger.warn(
          'No se pudieron limpiar las exportaciones de organización vencidas.',
        ),
      );
    limpiar();
    this.limpieza = setInterval(limpiar, 60 * 60 * 1000).unref();
  }

  onModuleDestroy() {
    clearInterval(this.limpieza);
  }

  async solicitar(tenantId: string, usuarioId: string) {
    const id = randomUUID();
    try {
      await this.cola.encolar({
        tipo: TIPO,
        version: 1,
        programaId: tenantId,
        usuarioId,
        claveIdempotencia: id,
        datos: { id },
      });
    } catch {
      throw new ServiceUnavailableException(
        'La cola de exportación no está disponible.',
      );
    }
    return { id, estado: 'en_espera' };
  }

  async estado(tenantId: string, usuarioId: string, id: string) {
    const trabajo = await this.cola.estado(idTrabajo(TIPO, id));
    if (
      !trabajo ||
      trabajo.tipo !== TIPO ||
      trabajo.programaId !== tenantId ||
      trabajo.usuarioId !== usuarioId
    ) {
      throw new NotFoundException('Exportación no encontrada.');
    }
    const expira =
      trabajo.estado === 'completado' && trabajo.terminadoEn
        ? new Date(trabajo.terminadoEn.getTime() + VIGENCIA_MS)
        : null;
    if (expira && expira.getTime() <= Date.now()) {
      throw new GoneException(
        'La exportación venció. Solicita otra exportación.',
      );
    }
    return {
      id,
      estado: trabajo.estado,
      expiraEn: expira?.toISOString() ?? null,
      archivosAusentes:
        (trabajo.resultado as Resultado | null)?.archivosAusentes ?? null,
    };
  }

  async descargar(tenantId: string, usuarioId: string, id: string) {
    const exportacion = await this.estado(tenantId, usuarioId, id);
    if (exportacion.estado !== 'completado') {
      throw new ConflictException('La exportación todavía no está disponible.');
    }
    const archivo = await open(this.rutaZip(tenantId, id), 'r')
      .catch((error: NodeJS.ErrnoException) => {
        if (error.code === 'ENOENT')
          return open(resolve(this.raiz, id + '.zip'), 'r');
        throw error;
      })
      .catch((error: NodeJS.ErrnoException) => {
        if (error.code === 'ENOENT')
          throw new GoneException('El ZIP ya no está disponible.');
        throw error;
      });
    const info = await archivo.stat().catch(async (error) => {
      await archivo.close();
      throw error;
    });
    return new StreamableFile(archivo.createReadStream(), {
      type: 'application/zip',
      disposition: 'attachment; filename="organizacion-' + id + '.zip"',
      length: info.size,
    });
  }

  private async generar(sobre: SobreTrabajo<Solicitud>): Promise<Resultado> {
    const id = sobre.datos?.id;
    if (
      sobre.version !== 1 ||
      !UUID.test(id) ||
      id !== sobre.claveIdempotencia ||
      !sobre.programaId ||
      !UUID.test(sobre.programaId) ||
      !sobre.usuarioId
    ) {
      throw new ErrorPermanente('Solicitud de exportación inválida.');
    }

    const tenantId = sobre.programaId;
    const directorio = resolve(this.raiz, tenantId);
    const temporal = resolve(directorio, id + '-' + randomUUID() + '.tmp');
    try {
      return await comoTenant(tenantId, () =>
        db.transaction(async (tx) => {
          await tx.execute(cerrojoBaja(tenantId));
          const vigente = await tx.execute(
            sql`SELECT 1 FROM programas WHERE id=${tenantId}::uuid`,
          );
          if (!vigente.rows.length)
            throw new ErrorPermanente('La organización ya no existe.');
          await mkdir(directorio, { recursive: true, mode: 0o700 });
          const resultado = await generarZipOrganizacion(
            db,
            tenantId,
            temporal,
          );
          await rename(temporal, this.rutaZip(tenantId, id));
          return resultado;
        }),
      );
    } catch (error) {
      if (error instanceof ErrorPermanente) throw error;
      this.logger.error(
        'Falló la generación del ZIP ' + id,
        error instanceof Error ? error.stack : undefined,
      );
      throw new Error('No se pudo generar el ZIP de la organización.');
    } finally {
      await rm(temporal, { force: true }).catch(() =>
        this.logger.warn('No se pudo retirar un ZIP temporal de organización.'),
      );
    }
  }

  private rutaZip(tenantId: string, id: string) {
    return resolve(this.raiz, tenantId, id + '.zip');
  }

  private async purgar(raiz = this.raiz) {
    const archivos = await readdir(raiz, { withFileTypes: true }).catch(
      (error: NodeJS.ErrnoException) => {
        if (error.code === 'ENOENT') return [];
        throw error;
      },
    );
    for (const entrada of archivos) {
      const nombre = entrada.name;
      if (raiz === this.raiz && entrada.isDirectory() && UUID.test(nombre)) {
        await this.purgar(resolve(raiz, nombre));
        continue;
      }
      if (!/^[a-f0-9-]{36}(\.zip|-[a-f0-9-]{36}\.tmp)$/.test(nombre)) continue;
      const archivo = resolve(raiz, nombre);
      const info = await stat(archivo).catch((error: NodeJS.ErrnoException) => {
        if (error.code === 'ENOENT') return null;
        throw error;
      });
      if (info && Date.now() - info.mtimeMs >= VIGENCIA_MS)
        await rm(archivo, { force: true });
    }
  }
}
