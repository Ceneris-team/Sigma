import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Pool } from 'pg';
import { CenerisTrabajadorRaw, CenerisTrabajador } from './ceneris.interface';

/**
 * SSL hacia la BD de Ceneris. Por defecto va cifrado (la BD estuvo en Render,
 * fuera del servidor). `?sslmode=disable` en la URL lo apaga: es el caso de la
 * BD de la plataforma Ceneris en el mismo Lightsail (`127.0.0.1:5433`), que no
 * habla SSL y con el cifrado forzado rechazaría la conexión.
 */
export function sslCenerisDb(url: URL): false | { rejectUnauthorized: false } {
  return url.searchParams.get('sslmode') === 'disable'
    ? false
    : { rejectUnauthorized: false };
}

/**
 * Lectura de la BD de la plataforma Ceneris (Django: tablas `recursoshumanos_*`):
 * trabajadores y áreas, para el módulo de Personal. Antes vivía dentro de
 * `emos-sync`, que se retiró porque los EMOs son de otra plataforma; esto es
 * lo único que SIGMA seguía usando de ahí. Ver docs/seguridad/inventario-secretos.md.
 */
@Injectable()
export class CenerisDbService implements OnModuleInit, OnModuleDestroy {
  private pool?: Pool;

  constructor(private readonly configService: ConfigService) {}

  onModuleInit(): void {
    const rawUrl = this.configService.get<string>('CENERIS_DB_URL');
    // Sin la variable el API arranca igual y las consultas devuelven vacío
    // (como dice .env.example), en vez de caerse al leer `new URL(undefined)`.
    if (!rawUrl) {
      console.warn(
        '[SIGMA:CenerisDb] CENERIS_DB_URL no configurada: la lista de trabajadores de Ceneris quedará vacía',
      );
      return;
    }
    // Parsear explícitamente para que pg reciba password como string en SASL
    const parsed = new URL(rawUrl);
    this.pool = new Pool({
      host: parsed.hostname,
      port: parseInt(parsed.port || '5432', 10),
      database: parsed.pathname.slice(1),
      user: decodeURIComponent(parsed.username),
      password: decodeURIComponent(parsed.password),
      max: 3,
      ssl: sslCenerisDb(parsed),
      connectionTimeoutMillis: 10000,
      idleTimeoutMillis: 30000,
    });
    console.log('[SIGMA:CenerisDb] pool inicializado');
  }

  async onModuleDestroy(): Promise<void> {
    if (this.pool) {
      await this.pool.end();
      console.log('[SIGMA:CenerisDb] pool cerrado');
    }
  }

  /** Trae todas las áreas de recursoshumanos_area */
  async getAreas(): Promise<Map<string, string>> {
    if (!this.pool) return new Map();
    try {
      const result = await this.pool.query<{ id: string; nombre: string }>(
        `SELECT id::text AS id, nombre
         FROM recursoshumanos_area
         ORDER BY nombre`,
      );
      const map = new Map<string, string>();
      for (const row of result.rows) {
        map.set(row.id, row.nombre);
      }
      return map;
    } catch (error) {
      console.log('[SIGMA:CenerisDb] Error en getAreas:', error);
      return new Map();
    }
  }

  async getTrabajadores(soloActivos = true): Promise<CenerisTrabajador[]> {
    if (!this.pool) return [];
    try {
      const whereClause = soloActivos ? 'WHERE t.activo = true' : '';
      const result = await this.pool.query<CenerisTrabajadorRaw>(
        `SELECT
          t.id::text,
          t.dni,
          t.nombres,
          t.apellido_paterno,
          t.apellido_materno,
          t.cargo,
          t.area_id::text,
          t.fecha_ingreso,
          t.fecha_cese,
          t.fecha_nacimiento,
          t.sexo,
          t.email,
          t.telefono,
          t.aptitud_actual,
          t.activo,
          t.centro_costo_id::text,
          t.empresa_id::text,
          t.user_id::text,
          t.sede_id::text,
          t.es_jefe,
          t.es_gerente
        FROM recursoshumanos_trabajador t
        ${whereClause}
        ORDER BY t.apellido_paterno, t.apellido_materno, t.nombres`,
      );
      return result.rows.map((row) => this.mapTrabajador(row));
    } catch (error) {
      console.log('[SIGMA:CenerisDb] Error en getTrabajadores:', error);
      return [];
    }
  }

  private mapTrabajador(row: CenerisTrabajadorRaw): CenerisTrabajador {
    return {
      id: row.id,
      dni: row.dni,
      nombres: row.nombres,
      apellidoPaterno: row.apellido_paterno,
      apellidoMaterno: row.apellido_materno,
      nombreCompleto:
        `${row.apellido_paterno} ${row.apellido_materno}, ${row.nombres}`.trim(),
      cargo: row.cargo ?? null,
      areaId: row.area_id ?? null,
      fechaIngreso: row.fecha_ingreso ?? null,
      fechaCese: row.fecha_cese ?? null,
      fechaNacimiento: row.fecha_nacimiento ?? null,
      sexo: row.sexo ?? null,
      email: row.email ?? null,
      telefono: row.telefono ?? null,
      aptitudActual: row.aptitud_actual ?? null,
      activo: row.activo,
      centroCostoId: row.centro_costo_id ?? null,
      empresaId: row.empresa_id ?? null,
      userId: row.user_id ?? null,
      sedeId: row.sede_id ?? null,
      esJefe: row.es_jefe,
      esGerente: row.es_gerente,
    };
  }
}
