import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Inject,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { sql, type SQL } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, stat, unlink, writeFile } from 'node:fs/promises';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import type * as schema from '../../db/schema';
import { DB } from '../../db/tokens';
import { programaActual } from '../../common/programa-contexto';
import { uploadPath } from '../../common/upload-path';
import { firmasGuardadas } from './registro-firmas';
import { AntivirusService } from './antivirus.service';
import {
  CUOTAS_DEFECTO,
  exigirCupo,
  validarCuotas,
  type CuotasArchivos,
} from './cuotas';

type Conexion = Pick<PostgresJsDatabase<typeof schema>, 'execute'>;
type Archivo = { nombre: string; buffer: Buffer; file?: Express.Multer.File };
async function filas<T>(conexion: Conexion, consulta: SQL): Promise<T[]> {
  return (await conexion.execute(consulta)) as unknown as T[];
}
const huella = (b: Buffer) => createHash('sha256').update(b).digest('hex');

@Injectable()
export class AlmacenamientoService {
  constructor(
    @Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>,
    private readonly antivirus: AntivirusService,
  ) {}

  tenant(): string {
    const id = programaActual()?.id;
    if (!id)
      throw new ForbiddenException(
        'Selecciona un espacio para gestionar sus archivos.',
      );
    return id;
  }

  private async organizacion(conexion: Conexion, tenant: string) {
    const [org] = await filas<{
      nombre: string;
      configuracion: Record<string, unknown>;
    }>(
      conexion,
      sql`SELECT nombre,configuracion FROM organizaciones WHERE id=${tenant}::uuid`,
    );
    if (!org) throw new NotFoundException('Organización no disponible.');
    const cuotas = validarCuotas({
      ...CUOTAS_DEFECTO,
      ...(org.configuracion.archivos as Partial<CuotasArchivos> | undefined),
    });
    return { org, cuotas };
  }

  private async reservado(tx: Conexion, tenant: string) {
    await tx.execute(
      sql`DELETE FROM almacenamiento_reservas WHERE tenant_id=${tenant}::uuid AND creada < now() - interval '24 hours'`,
    );
    const [r] = await filas<{ bytes: string }>(
      tx,
      sql`SELECT COALESCE(sum(bytes),0)::text AS bytes
      FROM almacenamiento_reservas WHERE tenant_id=${tenant}::uuid`,
    );
    return Number(r.bytes);
  }

  /** Solo se serializan la medición y la reserva de saldo. */
  private async bloquear(conexion: Conexion, tenant: string) {
    for (let intento = 0; intento < 80; intento++) {
      const [r] = await filas<{ libre: boolean }>(
        conexion,
        sql`SELECT pg_try_advisory_xact_lock(hashtextextended(${`ss31:${tenant}`},0)) AS libre`,
      );
      if (r?.libre) return;
      await new Promise((resolve) => setTimeout(resolve, 50));
    }
    throw new ConflictException({
      codigo: 'SUBIDA_EN_CURSO',
      message:
        'Hay otra subida o cambio de cuota en esta organización. Espera a que termine y vuelve a intentarlo.',
    });
  }

  private async medir(conexion: Conexion, tenant: string) {
    // UNION deduplica URL aunque una misma firma se use en varias fichas.
    const registros = await filas<{ url: string }>(
      conexion,
      sql`
      SELECT unnest(urls) AS url FROM retencion_recursos_vivos WHERE programa_id=${tenant}::uuid
      UNION SELECT url FROM retencion_archivos_pendientes WHERE tenant_id=${tenant}::uuid AND estado IN ('pendiente','error')
      UNION SELECT url FROM almacenamiento_subidas WHERE tenant_id=${tenant}::uuid AND estado='limpio'
      UNION SELECT imagen_url FROM programas WHERE tenant_id=${tenant}::uuid AND imagen_url LIKE '/uploads/%'
      UNION SELECT u.firma_imagen_url FROM usuarios u JOIN usuario_programa_rol r ON r.usuario_id=u.id
        WHERE r.programa_id=${tenant}::uuid AND u.firma_imagen_url LIKE '/uploads/%'
      UNION SELECT documento_respaldo_url FROM ausencias WHERE tenant_id=${tenant}::uuid
      UNION SELECT archivo_pdf_url FROM personal_habilitaciones WHERE tenant_id=${tenant}::uuid
    `,
    );
    let discoBytes = 0,
      archivosDisco = 0,
      archivosNoDisponibles = 0;
    for (const { url } of registros) {
      if (!url?.startsWith('/uploads/')) continue;
      let ruta: string;
      try {
        ruta = uploadPath(url);
      } catch {
        archivosNoDisponibles++;
        continue;
      }
      discoBytes += (await stat(ruta)).size;
      archivosDisco++;
    }
    const [datos] = await filas<{ bytes: string; cantidad: number }>(
      conexion,
      sql`SELECT COALESCE(sum(octet_length(contenido)),0)::text AS bytes,count(*)::int cantidad
      FROM gas_archivos_originales WHERE tenant_id=${tenant}::uuid`,
    );
    const [cuarentena] = await filas<{ bytes: string; cantidad: number }>(
      conexion,
      sql`SELECT COALESCE(sum(tamano_bytes),0)::text AS bytes,count(*)::int cantidad
      FROM almacenamiento_subidas WHERE tenant_id=${tenant}::uuid AND estado='cuarentena'`,
    );
    const imagenes = await filas<{ valor: unknown }>(
      conexion,
      sql`SELECT imagen_url AS valor FROM programas WHERE tenant_id=${tenant}::uuid AND imagen_url LIKE 'data:%'
      UNION ALL SELECT configuracion->'identidadVisual'->>'logo' FROM organizaciones WHERE id=${tenant}::uuid`,
    );
    let imagenesBytes = 0;
    for (const { valor } of imagenes) {
      if (
        typeof valor === 'string' &&
        valor.startsWith('data:') &&
        valor.includes(';base64,')
      )
        imagenesBytes += Buffer.from(
          valor.slice(valor.indexOf(',') + 1),
          'base64',
        ).length;
    }
    const originalesBytes = Number(datos?.bytes ?? 0);
    const cuarentenaBytes = Number(cuarentena?.bytes ?? 0);
    return {
      discoBytes,
      originalesBytes,
      imagenesBytes,
      cuarentenaBytes,
      usadosBytes:
        discoBytes + originalesBytes + imagenesBytes + cuarentenaBytes,
      cantidadArchivos:
        archivosDisco +
        Number(datos?.cantidad ?? 0) +
        Number(cuarentena?.cantidad ?? 0),
      archivosEnCuarentena: Number(cuarentena?.cantidad ?? 0),
      archivosNoDisponibles,
    };
  }

  async consumo() {
    const tenant = this.tenant();
    const { org, cuotas } = await this.organizacion(this.db, tenant);
    const uso = await this.medir(this.db, tenant);
    return {
      tenantId: tenant,
      nombre: org.nombre,
      ...cuotas,
      ...uso,
      disponiblesBytes: Math.max(0, cuotas.cuotaBytes - uso.usadosBytes),
      porcentaje:
        Math.round((uso.usadosBytes / cuotas.cuotaBytes) * 10000) / 100,
      medidoEn: new Date().toISOString(),
    };
  }

  async configurar(cuotas: CuotasArchivos, usuarioId: string) {
    validarCuotas(cuotas);
    const tenant = this.tenant();
    await this.db.transaction(async (tx) => {
      await this.bloquear(tx, tenant);
      const anterior = (await this.organizacion(tx, tenant)).cuotas;
      const uso = await this.medir(tx, tenant);
      if (
        cuotas.cuotaBytes <
        uso.usadosBytes + (await this.reservado(tx, tenant))
      )
        throw new BadRequestException(
          'La cuota no puede ser menor que el almacenamiento ya utilizado.',
        );
      await tx.execute(
        sql`UPDATE organizaciones SET configuracion=jsonb_set(configuracion,'{archivos}',${JSON.stringify(cuotas)}::jsonb),updated_at=now() WHERE id=${tenant}::uuid`,
      );
      await tx.execute(sql`INSERT INTO auditoria_acciones(usuario_id,accion,tabla_afectada,registro_id,datos_antes,datos_despues)
        VALUES(${usuarioId}::uuid,'almacenamiento.cuotas','organizaciones',${tenant}::uuid,${JSON.stringify(anterior)}::jsonb,${JSON.stringify(cuotas)}::jsonb)`);
    });
    return this.consumo();
  }

  /** Se ejecuta después de Multer, antes de cualquier pipe, parser o escritura de negocio. */
  async proteger<T>(
    archivos: Archivo[],
    materializar: () => Promise<void>,
    continuar: () => Promise<T>,
  ): Promise<T> {
    if (!archivos.length) return continuar();
    const tenant = this.tenant();
    const privados: string[] = [];
    const reserva = randomUUID();
    let reservada = false;
    let aceptado = false;
    try {
      await this.db.transaction(async (tx) => {
        await this.bloquear(tx, tenant);
        const { cuotas } = await this.organizacion(tx, tenant);
        const uso = await this.medir(tx, tenant);
        exigirCupo(
          cuotas,
          uso.usadosBytes + (await this.reservado(tx, tenant)),
          archivos.map((a) => a.buffer.length),
        );
        const bytes = archivos.reduce((s, a) => s + a.buffer.length, 0);
        await tx.execute(sql`INSERT INTO almacenamiento_reservas(id,tenant_id,bytes)
          VALUES(${reserva}::uuid,${tenant}::uuid,${bytes})`);
      });
      reservada = true;
      const infectados: Archivo[] = [];
      for (const archivo of archivos) {
        if ((await this.antivirus.escanear(archivo.buffer)) === 'infectado')
          infectados.push(archivo);
      }
      const firmas = new Set<string>();
      let valor!: T;
      if (!infectados.length) {
        await materializar();
        valor = await firmasGuardadas.run(firmas, continuar);
      }
      await this.db.transaction(async (tx) => {
        await tx.execute(
          sql`DELETE FROM almacenamiento_reservas WHERE tenant_id=${tenant}::uuid AND id=${reserva}::uuid`,
        );
        for (const archivo of infectados) {
          const id = randomUUID();
          const root = resolve(process.cwd(), '.sigma-quarantine');
          await mkdir(root, { recursive: true, mode: 0o700 });
          const ruta = resolve(root, id);
          await writeFile(ruta, archivo.buffer, { flag: 'wx', mode: 0o600 });
          privados.push(ruta);
          await tx.execute(sql`INSERT INTO almacenamiento_subidas(id,tenant_id,estado,tamano_bytes,sha256)
              VALUES(${id}::uuid,${tenant}::uuid,'cuarentena',${archivo.buffer.length},${huella(archivo.buffer)})`);
        }
        if (infectados.length) return;
        for (const url of firmas) {
          const contenido = await readFile(uploadPath(url));
          await tx.execute(sql`INSERT INTO almacenamiento_subidas(tenant_id,url,estado,tamano_bytes,sha256)
            VALUES(${tenant}::uuid,${url},'limpio',${contenido.length},${huella(contenido)})`);
        }
        for (const archivo of archivos) {
          if (!archivo.file?.path) continue;
          const rel = relative(
            resolve(process.cwd(), 'uploads'),
            resolve(archivo.file.path),
          );
          if (
            !rel ||
            isAbsolute(rel) ||
            rel === '..' ||
            rel.startsWith(`..${sep}`)
          )
            throw new Error('Destino de subida fuera de uploads.');
          const url = '/uploads/' + rel.split(sep).join('/');
          // Si un pipe transforma la foto, el consumo usa los bytes finales del disco.
          const contenido = await readFile(archivo.file.path);
          await tx.execute(sql`INSERT INTO almacenamiento_subidas(tenant_id,url,estado,tamano_bytes,sha256)
            VALUES(${tenant}::uuid,${url},'limpio',${contenido.length},${huella(contenido)})`);
        }
      });
      reservada = false;
      if (infectados.length) {
        // Se lanza fuera de la transacción: la cuarentena sí debe confirmarse.
        privados.length = 0;
        throw new UnprocessableEntityException({
          codigo: 'ARCHIVO_INFECTADO',
          message: `Se detectó contenido peligroso en ${infectados.length} archivo(s). Se aislaron y no se importó el lote. Contacta al administrador.`,
        });
      }
      aceptado = true;
      return valor;
    } finally {
      if (reservada)
        await this.db.execute(sql`DELETE FROM almacenamiento_reservas
        WHERE tenant_id=${tenant}::uuid AND id=${reserva}::uuid`);
      if (!aceptado) {
        await Promise.all(
          archivos
            .filter((a) => a.file?.path)
            .map((a) => unlink(a.file!.path).catch(() => undefined)),
        );
        await Promise.all(
          privados.map((ruta) => unlink(ruta).catch(() => undefined)),
        );
      }
    }
  }
}
