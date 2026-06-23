import { Injectable, Inject, NotFoundException } from '@nestjs/common';
import { and, eq, inArray, isNull, sql, ilike } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '../../db/schema';
import { personal, usuarios } from '../../db/schema/auth';
import {
  clientes,
  proyectos,
  proyectoPersonal,
  proyectoMetasMonitoreo,
  sedesMineras,
} from '../../db/schema/proyectos';
import { fichasMonitoreo, fichaFirmas } from '../../db/schema/monitoreo';
import { DB } from '../../db/tokens';

export type EstadoAvanceMonitorista = 'en_progreso' | 'retrasado' | 'completado';

export interface MonitoristaAvanceItem {
  personalId: string;
  nombres: string;
  apellidos: string;
  dni: string | null;
  rolEnProyecto: string | null;
  actividadesCompletadas: number;
  actividadesPlanificadas: number;
  porcentajeAvance: number;
  estado: EstadoAvanceMonitorista;
  requiereAtencion: boolean;
}

export interface AvanceMonitoristasResponse {
  proyecto: {
    id: string;
    codigo: string | null;
    nombre: string;
    estado: string;
    fechaInicio: string;
    fechaFin: string;
    puntosTotalesProyecto: number | null;
    clienteRazonSocial: string;
    sedeNombre: string;
  };
  avanceEsperadoProyecto: number;
  monitoristas: MonitoristaAvanceItem[];
  mensajeVacio: string | null;
}

const ESTADOS_EJECUCION = ['activo', 'reprogramado'] as const;
const FICHA_COMPLETADA = ['completa', 'sincronizada', 'aprobada'] as const;

@Injectable()
export class ReportesCampoService {
  constructor(
    @Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>,
  ) {}

  async listarProyectosEnEjecucion() {
    const rows = await this.db
      .select({
        id: proyectos.id,
        codigo: proyectos.codigo,
        nombre: proyectos.nombre,
        estado: proyectos.estado,
        fechaInicio: proyectos.fechaInicio,
        fechaFin: proyectos.fechaFin,
        clienteRazonSocial: clientes.razonSocial,
        sedeNombre: sedesMineras.nombre,
      })
      .from(proyectos)
      .innerJoin(clientes, eq(proyectos.clienteId, clientes.id))
      .innerJoin(sedesMineras, eq(proyectos.sedeMineraId, sedesMineras.id))
      .where(inArray(proyectos.estado, [...ESTADOS_EJECUCION]))
      .orderBy(proyectos.fechaInicio);

    return rows;
  }

  async obtenerAvanceMonitoristas(proyectoId: string): Promise<AvanceMonitoristasResponse> {
    const [proyecto] = await this.db
      .select({
        id: proyectos.id,
        codigo: proyectos.codigo,
        nombre: proyectos.nombre,
        estado: proyectos.estado,
        fechaInicio: proyectos.fechaInicio,
        fechaFin: proyectos.fechaFin,
        puntosTotalesMonitoreo: proyectos.puntosTotalesMonitoreo,
        clienteRazonSocial: clientes.razonSocial,
        sedeNombre: sedesMineras.nombre,
      })
      .from(proyectos)
      .innerJoin(clientes, eq(proyectos.clienteId, clientes.id))
      .innerJoin(sedesMineras, eq(proyectos.sedeMineraId, sedesMineras.id))
      .where(eq(proyectos.id, proyectoId))
      .limit(1);

    if (!proyecto) {
      throw new NotFoundException('Proyecto no encontrado.');
    }

    const monitoristas = await this.db
      .select({
        personalId: personal.id,
        nombres: personal.nombres,
        apellidos: personal.apellidos,
        dni: personal.dni,
        rolEnProyecto: proyectoPersonal.rolEnProyecto,
      })
      .from(proyectoPersonal)
      .innerJoin(personal, eq(proyectoPersonal.personalId, personal.id))
      .where(
        and(
          eq(proyectoPersonal.proyectoId, proyectoId),
          isNull(proyectoPersonal.fechaDesasignacion),
          ilike(proyectoPersonal.rolEnProyecto, '%monitorista%'),
        ),
      )
      .orderBy(personal.apellidos, personal.nombres);

    const avanceEsperadoProyecto = this._calcularAvanceEsperado(
      proyecto.fechaInicio,
      proyecto.fechaFin,
    );

    if (monitoristas.length === 0) {
      return {
        proyecto: {
          id: proyecto.id,
          codigo: proyecto.codigo,
          nombre: proyecto.nombre,
          estado: proyecto.estado,
          fechaInicio: proyecto.fechaInicio,
          fechaFin: proyecto.fechaFin,
          puntosTotalesProyecto: proyecto.puntosTotalesMonitoreo,
          clienteRazonSocial: proyecto.clienteRazonSocial,
          sedeNombre: proyecto.sedeNombre,
        },
        avanceEsperadoProyecto,
        monitoristas: [],
        mensajeVacio: 'No hay monitoristas asignados a este proyecto',
      };
    }

    const planificadoTotal = await this._resolverPlanificadoTotal(
      proyectoId,
      proyecto.puntosTotalesMonitoreo,
    );
    const planificadoPorMonitorista =
      planificadoTotal > 0
        ? Math.max(1, Math.ceil(planificadoTotal / monitoristas.length))
        : 0;

    const mapaCompletadas = await this._contarFichasCompletadasPorMonitorista(
      proyectoId,
      monitoristas,
    );

    const items: MonitoristaAvanceItem[] = monitoristas.map((m) => {
      const completadas = mapaCompletadas.get(m.personalId) ?? 0;
      const planificadas = planificadoPorMonitorista;
      const porcentajeAvance =
        planificadas > 0
          ? Math.min(100, Math.round((completadas / planificadas) * 100))
          : 0;

      const estado = this._resolverEstado(porcentajeAvance, avanceEsperadoProyecto);
      const requiereAtencion =
        estado === 'retrasado' ||
        (porcentajeAvance === 0 && avanceEsperadoProyecto > 15);

      return {
        personalId: m.personalId,
        nombres: m.nombres,
        apellidos: m.apellidos,
        dni: m.dni,
        rolEnProyecto: m.rolEnProyecto,
        actividadesCompletadas: completadas,
        actividadesPlanificadas: planificadas,
        porcentajeAvance,
        estado,
        requiereAtencion,
      };
    });

    return {
      proyecto: {
        id: proyecto.id,
        codigo: proyecto.codigo,
        nombre: proyecto.nombre,
        estado: proyecto.estado,
        fechaInicio: proyecto.fechaInicio,
        fechaFin: proyecto.fechaFin,
        puntosTotalesProyecto: proyecto.puntosTotalesMonitoreo,
        clienteRazonSocial: proyecto.clienteRazonSocial,
        sedeNombre: proyecto.sedeNombre,
      },
      avanceEsperadoProyecto,
      monitoristas: items,
      mensajeVacio: null,
    };
  }

  private async _contarFichasCompletadasPorMonitorista(
    proyectoId: string,
    monitoristas: Array<{
      personalId: string;
      nombres: string;
      apellidos: string;
      dni: string | null;
    }>,
  ): Promise<Map<string, number>> {
    const conteo = new Map<string, number>(
      monitoristas.map((m) => [m.personalId, 0]),
    );
    const idsMonitoristas = new Set(monitoristas.map((m) => m.personalId));

    const fichas = await this.db
      .select({
        fichaId: fichasMonitoreo.id,
        dniEvaluado: fichasMonitoreo.dniEvaluado,
        creadorPersonalId: usuarios.personalId,
        datosAgente: fichasMonitoreo.datosAgente,
      })
      .from(fichasMonitoreo)
      .leftJoin(usuarios, eq(fichasMonitoreo.creadoPor, usuarios.id))
      .where(
        and(
          eq(fichasMonitoreo.proyectoId, proyectoId),
          inArray(fichasMonitoreo.estado, [...FICHA_COMPLETADA]),
        ),
      );

    if (fichas.length === 0) return conteo;

    const firmas = await this.db
      .select({
        fichaId: fichaFirmas.fichaId,
        nombreFirmante: fichaFirmas.nombreFirmante,
      })
      .from(fichaFirmas)
      .innerJoin(fichasMonitoreo, eq(fichaFirmas.fichaId, fichasMonitoreo.id))
      .where(
        and(
          eq(fichasMonitoreo.proyectoId, proyectoId),
          inArray(fichasMonitoreo.estado, [...FICHA_COMPLETADA]),
          eq(fichaFirmas.rolFirmante, 'monitorista'),
          eq(fichaFirmas.estadoFirma, 'capturada'),
        ),
      );

    const firmasPorFicha = new Map<string, string[]>();
    for (const firma of firmas) {
      if (!firma.nombreFirmante) continue;
      const lista = firmasPorFicha.get(firma.fichaId) ?? [];
      lista.push(firma.nombreFirmante);
      firmasPorFicha.set(firma.fichaId, lista);
    }

    for (const ficha of fichas) {
      let personalId: string | null = null;

      const datos = ficha.datosAgente as Record<string, unknown> | null;
      const monitoristaPersonalId = datos?.['monitoristaPersonalId'];
      if (
        typeof monitoristaPersonalId === 'string' &&
        idsMonitoristas.has(monitoristaPersonalId)
      ) {
        personalId = monitoristaPersonalId;
      } else if (
        ficha.creadorPersonalId &&
        idsMonitoristas.has(ficha.creadorPersonalId)
      ) {
        personalId = ficha.creadorPersonalId;
      } else {
        const candidatos: string[] = [];
        const monitoristaJson = datos?.['monitorista'];
        if (typeof monitoristaJson === 'string' && monitoristaJson.trim()) {
          candidatos.push(monitoristaJson.trim());
        }
        candidatos.push(...(firmasPorFicha.get(ficha.fichaId) ?? []));

        for (const m of monitoristas) {
          if (
            candidatos.some((nombre) =>
              this._nombreCoincideConMonitorista(nombre, m.nombres, m.apellidos),
            )
          ) {
            personalId = m.personalId;
            break;
          }
        }

        if (!personalId && ficha.dniEvaluado) {
          const evaluadoEsMonitorista = monitoristas.find(
            (m) => m.dni && m.dni === ficha.dniEvaluado,
          );
          if (evaluadoEsMonitorista) {
            const firmaEsOtroDelEquipo = candidatos.some((nombre) =>
              monitoristas.some(
                (m) =>
                  m.personalId !== evaluadoEsMonitorista.personalId &&
                  this._nombreCoincideConMonitorista(nombre, m.nombres, m.apellidos),
              ),
            );
            if (!firmaEsOtroDelEquipo) {
              personalId = evaluadoEsMonitorista.personalId;
            }
          }
        }
      }

      if (personalId) {
        conteo.set(personalId, (conteo.get(personalId) ?? 0) + 1);
      }
    }

    return conteo;
  }

  private _normalizarNombre(texto: string): string {
    return texto
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9\s]/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
  }

  private _tokensNombre(texto: string): string[] {
    return this._normalizarNombre(texto)
      .split(' ')
      .filter((t) => t.length >= 3);
  }

  private _nombreCoincideConMonitorista(
    texto: string,
    nombres: string,
    apellidos: string,
  ): boolean {
    const firmante = this._normalizarNombre(texto);
    if (!firmante || firmante.includes('administrador sistema')) return false;
    if (firmante.includes('responsable monitorista')) return false;

    const tokensFirmante = this._tokensNombre(texto);
    const tokensMonitorista = [
      ...this._tokensNombre(nombres),
      ...this._tokensNombre(apellidos),
    ];
    if (tokensFirmante.length === 0 || tokensMonitorista.length === 0) {
      return false;
    }

    const coincidencias = tokensMonitorista.filter((token) =>
      tokensFirmante.some(
        (f) => f === token || f.startsWith(token.slice(0, 5)) || token.startsWith(f.slice(0, 5)),
      ),
    );

    if (coincidencias.length >= 2) return true;

    const apellidoPrincipal = this._tokensNombre(apellidos)[0];
    const nombrePrincipal = this._tokensNombre(nombres)[0];
    if (!apellidoPrincipal) return false;

    const tieneApellido = tokensFirmante.some(
      (f) =>
        f === apellidoPrincipal ||
        f.startsWith(apellidoPrincipal.slice(0, 5)) ||
        apellidoPrincipal.startsWith(f.slice(0, 5)),
    );
    const tieneNombre =
      !nombrePrincipal ||
      tokensFirmante.some(
        (f) =>
          f === nombrePrincipal ||
          f.startsWith(nombrePrincipal.slice(0, 4)) ||
          nombrePrincipal.startsWith(f.slice(0, 4)),
      );

    return tieneApellido && tieneNombre;
  }

  private async _resolverPlanificadoTotal(
    proyectoId: string,
    puntosTotalesMonitoreo: number | null,
  ): Promise<number> {
    if (puntosTotalesMonitoreo != null && puntosTotalesMonitoreo > 0) {
      return puntosTotalesMonitoreo;
    }

    const [metaRow] = await this.db
      .select({
        total: sql<number>`coalesce(sum(${proyectoMetasMonitoreo.puntosRequeridos}), 0)::int`,
      })
      .from(proyectoMetasMonitoreo)
      .where(eq(proyectoMetasMonitoreo.proyectoId, proyectoId));

    return metaRow?.total ?? 0;
  }

  private _calcularAvanceEsperado(fechaInicio: string, fechaFin: string): number {
    const hoy = new Date();
    hoy.setHours(0, 0, 0, 0);
    const inicio = new Date(fechaInicio + 'T00:00:00');
    const fin = new Date(fechaFin + 'T00:00:00');

    if (hoy <= inicio) return 0;
    if (hoy >= fin) return 100;

    const totalMs = fin.getTime() - inicio.getTime();
    const transcurridoMs = hoy.getTime() - inicio.getTime();
    if (totalMs <= 0) return 100;

    return Math.round((transcurridoMs / totalMs) * 100);
  }

  private _resolverEstado(
    porcentajeAvance: number,
    avanceEsperadoProyecto: number,
  ): EstadoAvanceMonitorista {
    if (porcentajeAvance >= 100) return 'completado';
    if (porcentajeAvance < avanceEsperadoProyecto - 10) return 'retrasado';
    return 'en_progreso';
  }
}
