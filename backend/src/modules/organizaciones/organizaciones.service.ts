import { Inject, Injectable } from '@nestjs/common';
import { sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '../../db/schema';
import { DB } from '../../db/tokens';
import { comoPlataforma } from '../../db/contexto-rls';
import { limiteConfigurado } from '../usuarios/cupo-usuarios';
import {
  armarListado,
  type FiltrosOrganizaciones,
  type ListadoOrganizaciones,
  type OrganizacionListado,
} from './organizaciones.logic';

interface FilaOrganizacion extends Record<string, unknown> {
  id: string;
  nombre: string;
  codigo: string;
  plan: string;
  estado: string;
  es_demo: boolean;
  activo: boolean;
  creada_en: string;
  usuarios: number;
  proyectos: number;
  ultimo_acceso: string | null;
}

@Injectable()
export class OrganizacionesService {
  constructor(
    @Inject(DB)
    private readonly db: PostgresJsDatabase<typeof schema>,
  ) {}

  /**
   * Todas las organizaciones que tienen espacio, con su plan, estado y uso.
   * Las de un demo ya borrado (organización 'inactivo' sin programa) no se
   * listan: no queda nada que administrar en ellas.
   */
  async listar(filtros: FiltrosOrganizaciones): Promise<ListadoOrganizaciones> {
    const filas = await comoPlataforma(
      'owner: panel Ceneris, listado de organizaciones',
      () =>
        this.db.execute<FilaOrganizacion>(sql`
        WITH cuentas AS (
          SELECT u.programa_id AS tenant_id, u.id, u.ultimo_acceso
          FROM usuarios u WHERE u.activo AND u.programa_id IS NOT NULL
          UNION
          SELECT m.tenant_id, u.id, u.ultimo_acceso
          FROM usuario_programa_rol m JOIN usuarios u ON u.id = m.usuario_id
          WHERE m.activo AND u.activo
        ),
        uso_usuarios AS (
          SELECT tenant_id, count(DISTINCT id)::int AS usuarios, max(ultimo_acceso) AS ultimo_acceso
          FROM cuentas GROUP BY tenant_id
        ),
        uso_proyectos AS (
          SELECT tenant_id, count(*)::int AS proyectos FROM proyectos GROUP BY tenant_id
        )
        SELECT o.id, o.nombre, p.codigo, o.plan, o.estado, p.es_demo, p.activo,
               o.created_at AS creada_en,
               coalesce(uu.usuarios, 0) AS usuarios,
               coalesce(up.proyectos, 0) AS proyectos,
               uu.ultimo_acceso
        FROM organizaciones o
        JOIN programas p ON p.id = o.id
        LEFT JOIN uso_usuarios uu ON uu.tenant_id = o.id
        LEFT JOIN uso_proyectos up ON up.tenant_id = o.id
      `),
    );
    return armarListado(
      filas.map((f) => this.mapear(f)),
      filtros,
    );
  }

  private mapear(f: FilaOrganizacion): OrganizacionListado {
    return {
      id: f.id,
      nombre: f.nombre,
      codigo: f.codigo,
      plan: f.plan,
      estado: f.estado,
      tipo: f.es_demo ? 'demo' : 'real',
      visibleEnSelector: f.activo,
      creadaEn: aIso(f.creada_en),
      uso: {
        usuarios: Number(f.usuarios),
        cupoUsuarios: cupoDelPlan(f.plan),
        proyectos: Number(f.proyectos),
        ultimoAcceso: f.ultimo_acceso ? aIso(f.ultimo_acceso) : null,
      },
    };
  }
}

/** Un LIMITES_USUARIOS_POR_PLAN mal escrito no debe tumbar el listado entero. */
function cupoDelPlan(plan: string): number | null {
  try {
    return limiteConfigurado(plan) ?? null;
  } catch {
    return null;
  }
}

function aIso(valor: string | Date): string {
  return valor instanceof Date
    ? valor.toISOString()
    : new Date(valor).toISOString();
}
