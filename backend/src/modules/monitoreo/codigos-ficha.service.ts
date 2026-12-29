import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { and, asc, eq, sql } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '../../db/schema';
import {
  contadoresCodigoFicha,
  fichasMonitoreo,
} from '../../db/schema/monitoreo';
import { proyectos } from '../../db/schema/proyectos';
import { personal } from '../../db/schema/auth';
import { DB } from '../../db/tokens';
import { numeroAgente } from '../cadenas-custodia/codigo-informe.constants';

@Injectable()
export class CodigosFichaService {
  private readonly logger = new Logger(CodigosFichaService.name);

  constructor(
    @Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>,
  ) {}

  /**
   * Número de proyecto (2 dígitos) según el orden de creación de los proyectos.
   * El primer proyecto creado es 01, el segundo 02, etc.
   */
  async numeroProyecto(proyectoId: string, db = this.db): Promise<string> {
    const todos = await db
      .select({ id: proyectos.id })
      .from(proyectos)
      .orderBy(asc(proyectos.createdAt));

    const indice = todos.findIndex((p) => p.id === proyectoId);
    const posicion = indice >= 0 ? indice + 1 : 1;
    return String(posicion).padStart(2, '0');
  }

  async generarCodigo(
    proyectoId: string,
    agenteId: string,
    agenteNombre: string,
    subtipo = '',
    db = this.db,
  ): Promise<string> {
    const [proy] = await db
      .select({ codigo: proyectos.codigo })
      .from(proyectos)
      .where(eq(proyectos.id, proyectoId))
      .limit(1);
    if (!proy) throw new NotFoundException('Proyecto no encontrado');

    const [{ contador }] = await db
      .insert(contadoresCodigoFicha)
      .values({ proyectoId, agenteId, subtipo, contador: 1 })
      .onConflictDoUpdate({
        target: [
          contadoresCodigoFicha.proyectoId,
          contadoresCodigoFicha.agenteId,
          contadoresCodigoFicha.subtipo,
        ],
        set: {
          contador: sql`${contadoresCodigoFicha.contador} + 1`,
          actualizadoEn: sql`now()`,
        },
      })
      .returning({ contador: contadoresCodigoFicha.contador });

    const numProy = await this.numeroProyecto(proyectoId, db);
    const numAgente = numeroAgente(agenteNombre);
    const yy = String(new Date().getFullYear()).slice(-2);
    const correlativo = String(contador).padStart(3, '0');

    if (subtipo) {
      return `GLO.SM.${numProy}-${numAgente}-${yy}-${subtipo}-${correlativo}`;
    }
    return `GLO.SM.${numProy}-${numAgente}-${yy}-${correlativo}`;
  }

  /**
   * Código que debe conservar una ficha al guardarse; vacío si le toca uno
   * nuevo (alta, ficha sin código o cambio de proyecto). El que envía el cliente
   * no se usa: puede venir de otro proyecto o repetirse en dos envíos.
   */
  async codigoDeFicha(
    fichaId: string | null | undefined,
    proyectoId: string,
  ): Promise<string> {
    if (!fichaId) return '';
    const [ficha] = await this.db
      .select({
        proyectoId: fichasMonitoreo.proyectoId,
        codigoCadena: fichasMonitoreo.codigoCadena,
      })
      .from(fichasMonitoreo)
      .where(eq(fichasMonitoreo.id, fichaId))
      .limit(1);
    if (!ficha) throw new NotFoundException('Ficha no encontrada');
    return ficha.proyectoId === proyectoId
      ? (ficha.codigoCadena?.trim() ?? '')
      : '';
  }

  /** Sube el contador hasta `minimo` para que no repita códigos dados por posición. */
  async asegurarContador(
    proyectoId: string,
    agenteId: string,
    subtipo: string,
    minimo: number,
    db = this.db,
  ): Promise<void> {
    await db
      .insert(contadoresCodigoFicha)
      .values({ proyectoId, agenteId, subtipo, contador: minimo })
      .onConflictDoUpdate({
        target: [
          contadoresCodigoFicha.proyectoId,
          contadoresCodigoFicha.agenteId,
          contadoresCodigoFicha.subtipo,
        ],
        set: {
          contador: sql`greatest(${contadoresCodigoFicha.contador}, excluded.contador)`,
          actualizadoEn: sql`now()`,
        },
      });
  }

  /**
   * Código de cadena por día (motor excel_plantilla): `{DD.MM}_{prefijo}-{correlativo del día}_{superintendencia}_{SEG}_{código SAP del colaborador}`.
   * El correlativo se cuenta sobre las fichas ya guardadas ese mismo día para
   * el proyecto/agente (no un contador persistente): reinicia solo cada día.
   * Compartido por todos los agentes de la familia (Dosimetría, Vibración,
   * familia de Polvo) — el prefijo es lo único que cambia entre ellos.
   *
   * ⚠ El 4º segmento es el **SEG**, no el "PUESTO DE TRABAJO (Posición SAP)".
   * Son campos distintos de la sección A y en la práctica casi nunca coinciden.
   * Verificado contra 4 cadenas emitidas reales del cliente — en las 3 en que
   * difieren, el código lleva siempre el SEG:
   *
   * | Cadena real                | SEG (usado en el código) | Puesto SAP                            |
   * |----------------------------|--------------------------|---------------------------------------|
   * | `25.06_AS-01_..._68562`    | Tecnico Metalurgia       | Tecnico III Metalurgia                |
   * | `02.01_PRYSI-02_..._67130` | Op. Cuarto Control Moly  | Asistente Supervisor Ops Concentradora|
   * | `02.01_DOS-01_..._73135`   | Op. Celdas Columnas Moly | Tecnico III Operaciones Concentradora |
   * | `23.05_PB-01_..._67894`    | Controlador Calidad Ventas (ambos iguales)                       |
   *
   * `puestoTrabajo` queda solo como respaldo para fichas cuyo `datosAgente` no
   * traiga `seg` (borradores viejos), para no degradar a `SIN-PUESTO`.
   *
   * ## Cadenas de área (sin colaborador)
   *
   * Metales Pesados, Iluminación y Sonometría admiten cadenas **de punto/área**,
   * sin trabajador evaluado (`admiteCadenaDeArea`). Ahí no hay código SAP que
   * poner al final, así que el 4º segmento pasa a ser el **PUESTO DE
   * TRABAJO** (el área) en vez del SEG. Pero el **5º segmento no es igual
   * para los tres** — verificado contra los tres Excel reales emitidos:
   *
   * | Agente          | Excel real                                                              | ¿Repite correlativo al final? |
   * |-----------------|--------------------------------------------------------------------------|--------------------------------|
   * | Metales Pesados | `23.04_MT.A-01_C1 Produccion Segura_Patio Concentrado C1_01`             | **Sí** — 5 segmentos           |
   * | Iluminación     | `14.05_IL-01_C1 Produccion Segura_Laboratorio Metalúrgico C1`            | No — 4 segmentos               |
   * | Sonometría      | `28.01_SON-01_C2 Produccion Segura Area Seca_Chancado Secundario - Nivel Superior Túnel CV023` | No — 4 segmentos |
   *
   * Por eso `repetirCorrelativoFinal` es una bandera aparte de
   * `admiteCadenaDeArea`, no implícita en ella — antes del 2026-08-20 los
   * tres agentes salían con 5 segmentos, y el cliente confirmó (mostrando
   * las cadenas reales de Iluminación y Sonometría) que solo Metales Pesados
   * lleva el correlativo repetido.
   *
   * Ambas banderas solo cambian el resultado cuando además **no hay código
   * SAP**: una cadena de estos tres agentes con colaborador elegido sale
   * igual que los demás agentes.
   */
  async generarCodigoCadenaPorDia(
    proyectoId: string,
    agenteId: string,
    prefijo: string,
    datos?: {
      superintendencia?: string | null;
      seg?: string | null;
      puestoTrabajo?: string | null;
      personalId?: string | null;
      fechaCampo?: string | null;
      admiteCadenaDeArea?: boolean;
      repetirCorrelativoFinal?: boolean;
    },
    db = this.db,
  ): Promise<string> {
    const fechaCampo =
      datos?.fechaCampo ?? new Date().toISOString().slice(0, 10);
    const [, mes, dia] = fechaCampo.split('-');
    const fechaCodigo = `${dia}.${mes}`;

    const [{ total }] = await db
      .select({ total: sql<number>`count(*)::int` })
      .from(fichasMonitoreo)
      .where(
        and(
          eq(fichasMonitoreo.proyectoId, proyectoId),
          eq(fichasMonitoreo.agenteId, agenteId),
          eq(fichasMonitoreo.fechaCampo, fechaCampo),
        ),
      );
    const correlativo = String((total ?? 0) + 1).padStart(2, '0');

    let codigoSap = 'SINSAP';
    if (datos?.personalId) {
      const [p] = await db
        .select({ codSap: personal.codSap })
        .from(personal)
        .where(eq(personal.id, datos.personalId))
        .limit(1);
      if (p?.codSap?.trim()) codigoSap = p.codSap.trim();
    }

    const superintendencia =
      datos?.superintendencia?.trim() || 'SIN-SUPERINTENDENCIA';

    if (datos?.admiteCadenaDeArea && codigoSap === 'SINSAP') {
      const area =
        datos?.puestoTrabajo?.trim() || datos?.seg?.trim() || 'SIN-AREA';
      const base = `${fechaCodigo}_${prefijo}-${correlativo}_${superintendencia}_${area}`;
      return datos?.repetirCorrelativoFinal ? `${base}_${correlativo}` : base;
    }

    const seg =
      datos?.seg?.trim() || datos?.puestoTrabajo?.trim() || 'SIN-PUESTO';

    return `${fechaCodigo}_${prefijo}-${correlativo}_${superintendencia}_${seg}_${codigoSap}`;
  }
}
