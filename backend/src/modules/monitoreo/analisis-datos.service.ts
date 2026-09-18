import { Inject, Injectable } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '../../db/schema';
import { usuarios } from '../../db/schema/auth';
import { fichasMonitoreo } from '../../db/schema/monitoreo';
import { agentesMonitoreo, programas, proyectos } from '../../db/schema/proyectos';
import { DB } from '../../db/tokens';
import { codigoProgramaEfectivo } from '../../common/programa-contexto';

/**
 * Módulo "Análisis de datos" (Cerro Verde): agregados sobre TODAS las cadenas
 * del espacio activo (no solo las aprobadas, como "Base de Datos"), listos
 * para graficar. Se calcula en memoria: el volumen de cadenas de un espacio
 * de CV (y con más razón de un demo) no amerita agregación en SQL todavía.
 *
 * Como el resto de pantallas de CV, lleva el código cableado y
 * `codigoProgramaEfectivo` lo traduce al demo cuando se está dentro de uno,
 * así cada isla analiza únicamente sus propios datos.
 */

export interface ConteoPorClave {
  clave: string;
  total: number;
}

export interface ConteoPorAgente {
  agente: string;
  total: number;
  aprobadas: number;
  /** Cadenas con `supera_limite = true`. */
  excedencias: number;
}

export interface ConteoPorMes {
  /** `YYYY-MM`. */
  mes: string;
  total: number;
  aprobadas: number;
}

export interface AnalisisDatos {
  totales: {
    cadenas: number;
    aprobadas: number;
    enRevision: number;
    observadas: number;
    borradores: number;
    anuladas: number;
    excedencias: number;
    trabajadores: number;
    agentes: number;
    proyectos: number;
  };
  porEstado: ConteoPorClave[];
  porAgente: ConteoPorAgente[];
  porMes: ConteoPorMes[];
  porSuperintendencia: ConteoPorClave[];
  porMonitorista: ConteoPorClave[];
  porProyecto: ConteoPorClave[];
  /** Fecha de campo más antigua y más reciente (`YYYY-MM-DD`) o null sin datos. */
  rango: { desde: string | null; hasta: string | null };
}

/** Estados que cuentan como "en revisión" (ya salieron de campo, aún no aprobadas). */
const ESTADOS_EN_REVISION = new Set(['completa', 'sincronizada', 'pendiente_oficina', 'con_incidencia']);

function texto(v: unknown): string {
  return typeof v === 'string' ? v.trim() : '';
}

function ordenarDesc<T extends { total: number }>(items: T[]): T[] {
  return [...items].sort((a, b) => b.total - a.total);
}

function contar(mapa: Map<string, number>): ConteoPorClave[] {
  return ordenarDesc([...mapa.entries()].map(([clave, total]) => ({ clave, total })));
}

function incrementar(mapa: Map<string, number>, clave: string): void {
  mapa.set(clave, (mapa.get(clave) ?? 0) + 1);
}

@Injectable()
export class AnalisisDatosService {
  constructor(@Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>) {}

  async obtener(): Promise<AnalisisDatos> {
    const filas = await this.db
      .select({
        estado: fichasMonitoreo.estado,
        fechaCampo: fichasMonitoreo.fechaCampo,
        dniEvaluado: fichasMonitoreo.dniEvaluado,
        nombreEvaluado: fichasMonitoreo.nombreEvaluado,
        superaLimite: fichasMonitoreo.superaLimite,
        datosAgente: fichasMonitoreo.datosAgente,
        agenteNombre: agentesMonitoreo.nombre,
        proyectoNombre: proyectos.nombre,
        monitoristaNombres: usuarios.nombres,
        monitoristaApellidos: usuarios.apellidos,
      })
      .from(fichasMonitoreo)
      .innerJoin(proyectos, eq(fichasMonitoreo.proyectoId, proyectos.id))
      .innerJoin(programas, eq(proyectos.programaId, programas.id))
      .innerJoin(agentesMonitoreo, eq(fichasMonitoreo.agenteId, agentesMonitoreo.id))
      .leftJoin(usuarios, eq(fichasMonitoreo.creadoPor, usuarios.id))
      .where(eq(programas.codigo, codigoProgramaEfectivo('CV')));

    const porEstado = new Map<string, number>();
    const porAgente = new Map<string, ConteoPorAgente>();
    const porMes = new Map<string, ConteoPorMes>();
    const porSuperintendencia = new Map<string, number>();
    const porMonitorista = new Map<string, number>();
    const porProyecto = new Map<string, number>();
    const trabajadores = new Set<string>();
    let excedencias = 0;
    let desde: string | null = null;
    let hasta: string | null = null;

    for (const f of filas) {
      const aprobada = f.estado === 'aprobada';
      incrementar(porEstado, f.estado);

      const agente = porAgente.get(f.agenteNombre) ?? {
        agente: f.agenteNombre,
        total: 0,
        aprobadas: 0,
        excedencias: 0,
      };
      agente.total += 1;
      if (aprobada) agente.aprobadas += 1;
      if (f.superaLimite) agente.excedencias += 1;
      porAgente.set(f.agenteNombre, agente);

      // `fecha_campo` es `date` en modo string: `YYYY-MM-DD`.
      const mes = f.fechaCampo.slice(0, 7);
      const m = porMes.get(mes) ?? { mes, total: 0, aprobadas: 0 };
      m.total += 1;
      if (aprobada) m.aprobadas += 1;
      porMes.set(mes, m);
      if (!desde || f.fechaCampo < desde) desde = f.fechaCampo;
      if (!hasta || f.fechaCampo > hasta) hasta = f.fechaCampo;

      const da = (f.datosAgente ?? {}) as Record<string, unknown>;
      const superintendencia = texto(da.superintendencia);
      if (superintendencia) incrementar(porSuperintendencia, superintendencia);

      const monitorista = `${f.monitoristaNombres ?? ''} ${f.monitoristaApellidos ?? ''}`.trim();
      if (monitorista) incrementar(porMonitorista, monitorista);

      incrementar(porProyecto, f.proyectoNombre);

      const trabajador = texto(f.dniEvaluado) || texto(f.nombreEvaluado);
      if (trabajador) trabajadores.add(trabajador);
      if (f.superaLimite) excedencias += 1;
    }

    const enRevision = [...porEstado.entries()]
      .filter(([estado]) => ESTADOS_EN_REVISION.has(estado))
      .reduce((acc, [, n]) => acc + n, 0);

    return {
      totales: {
        cadenas: filas.length,
        aprobadas: porEstado.get('aprobada') ?? 0,
        enRevision,
        observadas: porEstado.get('observado') ?? 0,
        borradores: porEstado.get('borrador') ?? 0,
        anuladas: porEstado.get('anulado') ?? 0,
        excedencias,
        trabajadores: trabajadores.size,
        agentes: porAgente.size,
        proyectos: porProyecto.size,
      },
      porEstado: contar(porEstado),
      porAgente: ordenarDesc([...porAgente.values()]),
      porMes: [...porMes.values()].sort((a, b) => a.mes.localeCompare(b.mes)),
      porSuperintendencia: contar(porSuperintendencia),
      porMonitorista: contar(porMonitorista),
      porProyecto: contar(porProyecto),
      rango: { desde, hasta },
    };
  }
}
