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
import { filtroPrograma } from '../../common/programa-contexto';

export type EstadoAvanceMonitorista = 'en_progreso' | 'retrasado' | 'completado';

export interface MonitoristaAvanceItem {
  personalId: string;
  nombres: string;
  apellidos: string;
  dni: string | null;
  rolEnProyecto: string | null;
  actividadesCompletadas: number;
  actividadesPlanificadas: number;
  fichasBorrador: number;
  fichasObservadas: number;
  fichasCompletas: number;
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
const FICHA_CON_AVANCE = ['borrador', 'completa', 'sincronizada', 'aprobada', 'observado'] as const;

interface DesgloseEstado {
  borradores: number;
  observadas: number;
  completadas: number;
}

/** Una persona del equipo, ya unificada: `personalIds`/`dnis` traen todas las
 *  filas de `personal` que resultaron ser la misma persona (ver
 *  `_agruparPersonasRepetidas`). */
interface MonitoristaAsignado {
  personalId: string;
  personalIds: string[];
  dnis: string[];
  nombres: string;
  apellidos: string;
  dni: string | null;
  rolEnProyecto: string | null;
}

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
      // Isla por programa: un demo no lista los proyectos de los programas reales ni al revés.
      .where(and(inArray(proyectos.estado, [...ESTADOS_EJECUCION]), filtroPrograma(proyectos.programaId)))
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

    const asignados = await this.db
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

    const monitoristas = this._agruparPersonasRepetidas(asignados);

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

    const mapaDesglose = await this._contarFichasPorEstadoYMonitorista(
      proyectoId,
      monitoristas,
    );

    const items: MonitoristaAvanceItem[] = monitoristas.map((m) => {
      const desglose = mapaDesglose.get(m.personalId) ?? { borradores: 0, observadas: 0, completadas: 0 };
      const totalConAvance = desglose.borradores + desglose.observadas + desglose.completadas;
      const planificadas = planificadoPorMonitorista;
      const porcentajeAvance =
        planificadas > 0
          ? Math.min(100, Math.round((totalConAvance / planificadas) * 100))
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
        actividadesCompletadas: totalConAvance,
        actividadesPlanificadas: planificadas,
        fichasBorrador: desglose.borradores,
        fichasObservadas: desglose.observadas,
        fichasCompletas: desglose.completadas,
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

  /**
   * Unifica las filas que son la misma persona registrada dos veces en
   * `personal` (se la volvió a dar de alta con otro DNI, o con los nombres y
   * apellidos invertidos) y que quedó asignada dos veces al proyecto: el
   * desglose la mostraba como dos monitoristas con el mismo nombre y las fichas
   * repartidas entre ambos, y además inflaba el divisor de lo planificado.
   *
   * Se agrupa por el conjunto de palabras del nombre completo, así que
   * "Curipuri / Israel" e "Israel / Curipuri," caen en el mismo grupo. Se
   * conserva como canónica la primera fila del orden alfabético; las demás
   * viajan en `personalIds`/`dnis` para que sus fichas se sumen a la misma
   * persona.
   */
  private _agruparPersonasRepetidas(
    filas: Array<{
      personalId: string;
      nombres: string;
      apellidos: string;
      dni: string | null;
      rolEnProyecto: string | null;
    }>,
  ): MonitoristaAsignado[] {
    const grupos = new Map<string, MonitoristaAsignado>();

    for (const fila of filas) {
      const tokens = this._tokensNombre(`${fila.apellidos} ${fila.nombres}`);
      // Sin tokens utilizables (nombre vacío o de una sola letra) no hay forma
      // segura de decidir que es la misma persona: se deja como grupo propio.
      const clave = tokens.length ? [...tokens].sort().join(' ') : `id:${fila.personalId}`;

      const grupo = grupos.get(clave);
      if (!grupo) {
        grupos.set(clave, {
          personalId: fila.personalId,
          personalIds: [fila.personalId],
          dnis: fila.dni ? [fila.dni] : [],
          nombres: fila.nombres,
          apellidos: fila.apellidos,
          dni: fila.dni,
          rolEnProyecto: fila.rolEnProyecto,
        });
        continue;
      }

      grupo.personalIds.push(fila.personalId);
      if (fila.dni) grupo.dnis.push(fila.dni);
      grupo.rolEnProyecto ??= fila.rolEnProyecto;
    }

    return [...grupos.values()];
  }

  private async _contarFichasPorEstadoYMonitorista(
    proyectoId: string,
    monitoristas: MonitoristaAsignado[],
  ): Promise<Map<string, DesgloseEstado>> {
    const desglose = new Map<string, DesgloseEstado>(
      monitoristas.map((m) => [m.personalId, { borradores: 0, observadas: 0, completadas: 0 }]),
    );
    // Cualquiera de los `personal` duplicados de una persona suma en su fila.
    const idsMonitoristas = new Map<string, string>(
      monitoristas.flatMap((m) => m.personalIds.map((id) => [id, m.personalId] as const)),
    );

    const fichas = await this.db
      .select({
        fichaId: fichasMonitoreo.id,
        estado: fichasMonitoreo.estado,
        dniEvaluado: fichasMonitoreo.dniEvaluado,
        creadorPersonalId: usuarios.personalId,
        datosAgente: fichasMonitoreo.datosAgente,
      })
      .from(fichasMonitoreo)
      .leftJoin(usuarios, eq(fichasMonitoreo.creadoPor, usuarios.id))
      .where(
        and(
          eq(fichasMonitoreo.proyectoId, proyectoId),
          inArray(fichasMonitoreo.estado, [...FICHA_CON_AVANCE]),
        ),
      );

    if (fichas.length === 0) return desglose;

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
          inArray(fichasMonitoreo.estado, [...FICHA_CON_AVANCE]),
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
        personalId = idsMonitoristas.get(monitoristaPersonalId)!;
      } else if (
        ficha.creadorPersonalId &&
        idsMonitoristas.has(ficha.creadorPersonalId)
      ) {
        personalId = idsMonitoristas.get(ficha.creadorPersonalId)!;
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
          const evaluadoEsMonitorista = monitoristas.find((m) =>
            m.dnis.includes(ficha.dniEvaluado!),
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
        const d = desglose.get(personalId)!;
        const est = ficha.estado as string;
        if (est === 'borrador') {
          d.borradores += 1;
        } else if (est === 'observado') {
          d.observadas += 1;
        } else {
          d.completadas += 1;
        }
      }
    }

    return desglose;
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
