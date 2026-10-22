import { Injectable, OnModuleInit, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Pool } from 'pg';
import {
  CenerisEmoRaw,
  CenerisEmoMapped,
  CenerisTrabajadorRaw,
  CenerisTrabajador,
} from '../interfaces/ceneris-emo.interface';

/**
 * SSL hacia la BD de Ceneris. Por defecto va cifrado (la BD estuvo en Render,
 * fuera del servidor). `?sslmode=disable` en la URL lo apaga: es el caso de la
 * BD de la plataforma Ceneris en el mismo Lightsail (`127.0.0.1:5433`), que no
 * habla SSL y con el cifrado forzado rechazaría la conexión.
 */
export function sslCenerisDb(url: URL): false | { rejectUnauthorized: false } {
  return url.searchParams.get('sslmode') === 'disable' ? false : { rejectUnauthorized: false };
}

@Injectable()
export class CenerisDbService implements OnModuleInit, OnModuleDestroy {
  private pool!: Pool;

  constructor(private readonly configService: ConfigService) {}

  onModuleInit(): void {
    const rawUrl = this.configService.get<string>('CENERIS_DB_URL')!;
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
    console.log('[SIGMA:EmoSync] CenerisDbService pool inicializado');
  }

  async onModuleDestroy(): Promise<void> {
    if (this.pool) {
      await this.pool.end();
      console.log('[SIGMA:EmoSync] CenerisDbService pool cerrado');
    }
  }

  async getEmosPorDni(dni: string): Promise<CenerisEmoMapped | null> {
    try {
      const result = await this.pool.query<CenerisEmoRaw>(
        `SELECT
          t.id::text AS trabajador_externo_id,
          t.dni,
          t.nombres,
          t.apellido_paterno,
          t.apellido_materno,
          t.cargo,
          t.activo,
          e.id::text AS emo_id,
          e.aptitud,
          e.fecha_vencimiento,
          e.tipo_emo,
          e.estado,
          e.restriccion,
          e.archivo_pdf
        FROM recursoshumanos_trabajador t
        LEFT JOIN calidad_emo e ON e.trabajador_id = t.id
        WHERE t.dni = $1 AND t.activo = true
        ORDER BY e.fecha_vencimiento DESC NULLS LAST
        LIMIT 1`,
        [dni],
      );
      if (result.rows.length === 0) return null;
      return this.mapRow(result.rows[0]);
    } catch (error) {
      console.log('[SIGMA:EmoSync] Error en getEmosPorDni:', error);
      return null;
    }
  }

  /** Trae TODOS los EMOs históricos de un trabajador (incluyendo proyecto y subproyecto) */
  async getHistorialEmosPorDni(dni: string): Promise<CenerisEmoMapped[]> {
    try {
      const result = await this.pool.query<CenerisEmoRaw>(
        `SELECT
          t.id::text AS trabajador_externo_id,
          t.dni,
          t.nombres,
          t.apellido_paterno,
          t.apellido_materno,
          t.cargo,
          t.activo,
          e.id::text AS emo_id,
          e.aptitud,
          e.fecha_vencimiento,
          e.fecha_programada,
          e.fecha_realizacion,
          e.tipo_emo,
          e.estado,
          e.restriccion,
          e.archivo_pdf,
          p.nombre AS proyecto_nombre,
          sp.codigo AS subproyecto_codigo,
          sp.nombre AS subproyecto_nombre
        FROM recursoshumanos_trabajador t
        LEFT JOIN calidad_emo e ON e.trabajador_id = t.id
        LEFT JOIN recursoshumanos_proyecto p ON e.proyecto_id = p.id
        LEFT JOIN recursoshumanos_proyecto sp ON e.subproyecto_id = sp.id
        WHERE t.dni = $1 AND t.activo = true
        ORDER BY e.fecha_vencimiento DESC NULLS LAST`,
        [dni],
      );
      return result.rows.map((row) => this.mapRow(row));
    } catch (error) {
      console.log('[SIGMA:EmoSync] Error en getHistorialEmosPorDni:', error);
      return [];
    }
  }

  async getAllEmosVigentes(): Promise<CenerisEmoMapped[]> {
    try {
      const result = await this.pool.query<CenerisEmoRaw>(
        `SELECT
          t.id::text AS trabajador_externo_id,
          t.dni,
          t.nombres,
          t.apellido_paterno,
          t.apellido_materno,
          t.cargo,
          t.activo,
          e.id::text AS emo_id,
          e.aptitud,
          e.fecha_vencimiento,
          e.fecha_programada,
          e.fecha_realizacion,
          e.tipo_emo,
          e.estado,
          e.restriccion,
          e.archivo_pdf,
          p.nombre AS proyecto_nombre
        FROM recursoshumanos_trabajador t
        LEFT JOIN calidad_emo e ON e.trabajador_id = t.id
        LEFT JOIN recursoshumanos_proyecto p ON e.proyecto_id = p.id
        WHERE t.activo = true
        ORDER BY t.id, e.fecha_vencimiento DESC NULLS LAST`,
      );
      return result.rows.map((row) => this.mapRow(row));
    } catch (error) {
      console.log('[SIGMA:EmoSync] Error en getAllEmosVigentes:', error);
      return [];
    }
  }

  async getEstadoConexion(): Promise<boolean> {
    const timeout = new Promise<boolean>((_, reject) =>
      setTimeout(() => reject(new Error('timeout')), 5000),
    );
    const check = async (): Promise<boolean> => {
      const client = await this.pool.connect();
      try {
        await client.query('SELECT 1');
        return true;
      } finally {
        client.release();
      }
    };
    try {
      return await Promise.race([check(), timeout]);
    } catch {
      return false;
    }
  }

  async getUrlCertificadoPdf(
    trabajadorExternoId: string,
  ): Promise<string | null> {
    try {
      const result = await this.pool.query<{ archivo_pdf: string | null }>(
        `SELECT e.archivo_pdf
        FROM calidad_emo e
        WHERE e.trabajador_id = $1
        ORDER BY e.fecha_vencimiento DESC NULLS LAST
        LIMIT 1`,
        [trabajadorExternoId],
      );
      if (result.rows.length === 0) return null;
      return result.rows[0].archivo_pdf ?? null;
    } catch (error) {
      console.log('[SIGMA:EmoSync] Error en getUrlCertificadoPdf:', error);
      return null;
    }
  }

  /** Trae todas las áreas de recursoshumanos_area */
  async getAreas(): Promise<Map<string, string>> {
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

  /** Trae todos los trabajadores activos con nombre de área (JOIN con recursoshumanos_area) */
  async getTrabajadoresConAreas(): Promise<CenerisTrabajador[]> {
    try {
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
        WHERE t.activo = true
        ORDER BY t.apellido_paterno, t.apellido_materno, t.nombres`,
      );
      return result.rows.map((row) => this.mapTrabajador(row));
    } catch (error) {
      console.log('[SIGMA:CenerisDb] Error en getTrabajadoresConAreas:', error);
      return [];
    }
  }

  async getTrabajadores(soloActivos = true): Promise<CenerisTrabajador[]> {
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
      nombreCompleto: `${row.apellido_paterno} ${row.apellido_materno}, ${row.nombres}`.trim(),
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

  private mapRow(row: CenerisEmoRaw): CenerisEmoMapped {
    return {
      trabajadorExternoId: String(row.trabajador_externo_id),
      dni: row.dni,
      nombres: row.nombres,
      apellidoPaterno: row.apellido_paterno,
      apellidoMaterno: row.apellido_materno,
      cargo: row.cargo,
      activo: row.activo,
      emoId: row.emo_id ? String(row.emo_id) : null,
      aptitud: row.aptitud ?? null,
      fechaVencimiento: row.fecha_vencimiento ?? null,
      fechaProgramada: row.fecha_programada ?? null,
      fechaRealizacion: row.fecha_realizacion ?? null,
      tipoEmo: row.tipo_emo ?? null,
      estado: row.estado ?? null,
      restriccion: row.restriccion ?? null,
      archivoPdf: row.archivo_pdf ?? null,
      proyectoNombre: row.proyecto_nombre ?? null,
      subproyectoCodigo: row.subproyecto_codigo ?? null,
      subproyectoNombre: row.subproyecto_nombre ?? null,
    };
  }
}
