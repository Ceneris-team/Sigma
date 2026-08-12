import { Inject, Injectable } from '@nestjs/common';
import { and, eq, inArray } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as ExcelJS from 'exceljs';
import * as schema from '../../db/schema';
import { fichasMonitoreo } from '../../db/schema/monitoreo';
import { agentesMonitoreo, programas, proyectos } from '../../db/schema/proyectos';
import { personalSap } from '../../db/schema/personal';
import { DB } from '../../db/tokens';
import { AGENTES_POLVO_RESPIRABLE, COLUMNAS_BASE_DATOS, mapearFichaABaseDatos } from './base-datos.util';

export interface FilaBaseDatos {
  /** Identificador único de la FILA (para listas/keys) — normalmente igual a
   *  `fichaId`, salvo Polvo Respirable y Sílice, que sale como dos filas por
   *  ficha (ver `AGENTES_POLVO_RESPIRABLE`). */
  filaId: string;
  fichaId: string;
  agenteNombre: string;
  columnas: Record<string, string>;
}

@Injectable()
export class BaseDatosService {
  constructor(@Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>) {}

  private async obtenerFilas(): Promise<FilaBaseDatos[]> {
    const fichas = await this.db
      .select({
        fichaId: fichasMonitoreo.id,
        fechaCampo: fichasMonitoreo.fechaCampo,
        horaInicio: fichasMonitoreo.horaInicio,
        horaFin: fichasMonitoreo.horaFin,
        dniEvaluado: fichasMonitoreo.dniEvaluado,
        nombreEvaluado: fichasMonitoreo.nombreEvaluado,
        puestoEvaluado: fichasMonitoreo.puestoEvaluado,
        valorMin: fichasMonitoreo.valorMin,
        valorMax: fichasMonitoreo.valorMax,
        valorPico: fichasMonitoreo.valorPico,
        valorTwa: fichasMonitoreo.valorTwa,
        datosAgente: fichasMonitoreo.datosAgente,
        baseDatosOverrides: fichasMonitoreo.baseDatosOverrides,
        agenteNombre: agentesMonitoreo.nombre,
        fechaOrden: fichasMonitoreo.fechaCampo,
      })
      .from(fichasMonitoreo)
      .innerJoin(proyectos, eq(fichasMonitoreo.proyectoId, proyectos.id))
      .innerJoin(programas, eq(proyectos.programaId, programas.id))
      .innerJoin(agentesMonitoreo, eq(fichasMonitoreo.agenteId, agentesMonitoreo.id))
      .where(and(eq(fichasMonitoreo.estado, 'aprobada'), eq(programas.codigo, 'CV')))
      .orderBy(fichasMonitoreo.fechaCampo);

    if (fichas.length === 0) return [];

    const codSaps = [...new Set(fichas.map((f) => f.dniEvaluado).filter((v): v is string => !!v))];
    const sapPorCodigo = new Map<string, { gerenciaGeneral: string | null; gerencia: string | null }>();
    if (codSaps.length > 0) {
      const filas = await this.db
        .select({ codSap: personalSap.codSap, gerenciaGeneral: personalSap.gerenciaGeneral, gerencia: personalSap.gerencia })
        .from(personalSap)
        .where(inArray(personalSap.codSap, codSaps));
      for (const r of filas) sapPorCodigo.set(r.codSap, r);
    }

    return fichas.flatMap((f) => {
      const sap = f.dniEvaluado ? sapPorCodigo.get(f.dniEvaluado) : undefined;
      const columnas = mapearFichaABaseDatos({
        fechaCampo: f.fechaCampo,
        horaInicio: f.horaInicio,
        horaFin: f.horaFin,
        dniEvaluado: f.dniEvaluado,
        nombreEvaluado: f.nombreEvaluado,
        puestoEvaluado: f.puestoEvaluado,
        agenteNombre: f.agenteNombre,
        valorMin: f.valorMin,
        valorMax: f.valorMax,
        valorPico: f.valorPico,
        valorTwa: f.valorTwa,
        datosAgente: (f.datosAgente ?? {}) as Record<string, unknown>,
        baseDatosOverrides: (f.baseDatosOverrides ?? null) as Record<string, string> | null,
        gerenciaGeneralSap: sap?.gerenciaGeneral ?? null,
        gerenciaSap: sap?.gerencia ?? null,
      });

      // Verificado contra el Excel real del cliente: una sola ficha de Polvo
      // Respirable y Sílice sale como DOS filas idénticas salvo la columna
      // "AGENTE" ("Polvo" / "Sílice") — nunca combinadas en una sola. El
      // "agente" de cada mitad es estructural, no editable vía override.
      if (AGENTES_POLVO_RESPIRABLE.has(f.agenteNombre)) {
        return [
          { filaId: `${f.fichaId}:polvo`, fichaId: f.fichaId, agenteNombre: f.agenteNombre, columnas: { ...columnas, agente: 'Polvo' } },
          { filaId: `${f.fichaId}:silice`, fichaId: f.fichaId, agenteNombre: f.agenteNombre, columnas: { ...columnas, agente: 'Sílice' } },
        ];
      }
      return [{ filaId: f.fichaId, fichaId: f.fichaId, agenteNombre: f.agenteNombre, columnas }];
    });
  }

  async listar(): Promise<FilaBaseDatos[]> {
    return this.obtenerFilas();
  }

  /** Devuelve todas las filas ligadas a esa ficha (1, o 2 para Polvo
   *  Respirable y Sílice) ya con el override aplicado, para que el frontend
   *  pueda refrescar ambas mitades tras editar una. */
  async actualizarOverride(fichaId: string, codigo: string, valor: string): Promise<FilaBaseDatos[]> {
    const [fila] = await this.db
      .select({ overrides: fichasMonitoreo.baseDatosOverrides })
      .from(fichasMonitoreo)
      .where(eq(fichasMonitoreo.id, fichaId))
      .limit(1);
    const overrides = { ...((fila?.overrides ?? {}) as Record<string, string>), [codigo]: valor };
    await this.db
      .update(fichasMonitoreo)
      .set({ baseDatosOverrides: overrides, updatedAt: new Date().toISOString() })
      .where(eq(fichasMonitoreo.id, fichaId));

    const filas = await this.obtenerFilas();
    return filas.filter((f) => f.fichaId === fichaId);
  }

  /** Excel con el mismo layout de 2 filas de encabezado (grupo + columna) que
   *  el archivo auditado del cliente — orden y nombres exactos. */
  async exportarExcel(): Promise<Buffer> {
    const filas = await this.obtenerFilas();

    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Base de Datos');

    // Fila 1: títulos de grupo (solo en la primera columna del grupo, como el
    // archivo del cliente). Fila 2: encabezado de columna.
    COLUMNAS_BASE_DATOS.forEach((col, i) => {
      const colNum = i + 1;
      const encCell = ws.getRow(2).getCell(colNum);
      encCell.value = col.encabezado;
      encCell.font = { bold: true };
      if (col.grupo) {
        const grupoCell = ws.getRow(1).getCell(colNum);
        grupoCell.value = col.grupo;
        grupoCell.font = { bold: true };
      }
    });

    filas.forEach((fila, filaIdx) => {
      const rowNum = 3 + filaIdx;
      COLUMNAS_BASE_DATOS.forEach((col, colIdx) => {
        ws.getRow(rowNum).getCell(colIdx + 1).value = fila.columnas[col.codigo] ?? '';
      });
    });

    COLUMNAS_BASE_DATOS.forEach((_, i) => {
      ws.getColumn(i + 1).width = 16;
    });

    const buffer = await wb.xlsx.writeBuffer();
    return Buffer.from(buffer);
  }
}
