import { nombreAgenteDeFicha } from '../agentes/definicion-ficha.sql';
/* eslint-disable @typescript-eslint/no-unsafe-member-access, @typescript-eslint/no-unsafe-assignment, @typescript-eslint/no-unsafe-return -- el lint con tipos resuelve como `any` las tablas de Drizzle de schema/proyectos y schema/auth (programas, agentes, personal), aunque tsc las tipa bien; mismo caso que el resto de servicios que las consultan. */
import { Inject, Injectable } from '@nestjs/common';
import {
  esProgramaDeLaPeticion,
  filtroPrograma,
} from '../../common/programa-contexto';
import { and, eq, gte, inArray, lte, type SQL } from 'drizzle-orm';
import { estadoFicha } from '../../db/schema/enums';
import { normalizarNombre } from './exportacion-excel.util';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as ExcelJS from 'exceljs';
import * as schema from '../../db/schema';
import { fichasMonitoreo } from '../../db/schema/monitoreo';
import {
  agentesMonitoreo,
  programas,
  proyectos,
} from '../../db/schema/proyectos';
import { personal } from '../../db/schema/auth';
import { personalSap } from '../../db/schema/personal';
import { DB } from '../../db/tokens';
import {
  AGENTES_POLVO_RESPIRABLE,
  AGENTES_POR_PUNTO,
  COLUMNAS_BASE_DATOS,
  mapearFichaABaseDatos,
  puntosDeSonometria,
} from './base-datos.util';

/**
 * Colores de encabezado (filas 1 y 2) del Excel auditado del cliente, uno por
 * bloque de columnas — verificado celda por celda contra las dos filas de
 * encabezado del archivo real (`v3. Base de datos de monitoreos realizados
 * CENERIS - Julio 29.07.2026.xlsx`), resolviendo los colores de tema con el
 * mismo algoritmo de tint que ya usa `HojaExcelPdfService` para los PDF de
 * cadena. Cada bloque tiene su propio color — no es solo un azul genérico:
 * "DATOS DE RUIDO" sale gris, "DATOS DE VIBRACION" amarillo pálido, "DATOS DE
 * POLVO DE ÁREA" azul medio, "DATOS DE ILUMINACIÓN" (+ el bloque del ANEXO
 * Nº 37 que sigue, mismo color aunque tiene su propio texto de grupo) sale
 * naranja, "DATOS DE GASES CO Y CO2" verde, y el desglose CASSETTE 1-3 más
 * "N° ORDEN" al final llevan morado/dorado — pero **solo en la fila 2**, no
 * tienen banda de grupo en la fila 1 (el archivo real tampoco la tiene ahí).
 *
 * `desde` marca dónde empieza cada banda (se extiende hasta la siguiente),
 * igual que `grupo` en `COLUMNAS_BASE_DATOS` — pero las fronteras no
 * coinciden siempre: el bloque de color de Iluminación cubre dos `grupo`
 * distintos (el título de sección y el título del ANEXO Nº 37), así que esto
 * vive separado, no reaprovecha `grupo`.
 */
const BANDAS_COLOR: { desde: string; fila1: string | null; fila2: string }[] = [
  { desde: 'fecha', fila1: '8FAADC', fila2: 'B4C7E7' },
  { desde: 'lmax', fila1: 'D9D9D9', fila2: 'D9D9D9' },
  { desde: 'ejeX', fila1: 'FFF2CC', fila2: 'FFF2CC' },
  { desde: 'polvoAreaAvg', fila1: '5B9BD5', fila2: '5B9BD5' },
  { desde: 'iluminacionMax', fila1: 'ED7D31', fila2: 'ED7D31' },
  { desde: 'gasesNivelBaseSinGente', fila1: '70AD47', fila2: '70AD47' },
  { desde: 'cassette1HoraInicio', fila1: null, fila2: '7030A0' },
  { desde: 'numeroOrden', fila1: null, fila2: 'FFD966' },
];

/** Único caso donde una celda individual rompe el color de su banda: "TIPO"
 *  (columna común, banda azul) sale con relleno dorado sólido en la fila 2,
 *  sin ningún motivo aparente en el archivo real más que resaltarla — se
 *  replica tal cual, no se "corrige". La fila 1 en esa columna sigue azul. */
const EXCEPCION_COLOR_FILA2: Record<string, string> = { tipo: 'FFC000' };

/** Color de fondo (fila1/fila2) para cada columna, según en qué banda cae. */
function coloresDeColumna(
  codigo: string,
  indice: number,
): { fila1: string | null; fila2: string } {
  let banda = BANDAS_COLOR[0];
  for (const b of BANDAS_COLOR) {
    if (COLUMNAS_BASE_DATOS.findIndex((c) => c.codigo === b.desde) <= indice)
      banda = b;
  }
  return {
    fila1: banda.fila1,
    fila2: EXCEPCION_COLOR_FILA2[codigo] ?? banda.fila2,
  };
}

/**
 * Semáforo de "% Medicion" — verificado contra la única regla de formato
 * condicional real que cubre esa columna en el archivo del cliente:
 * `cellIs greaterThan 0.7` → verde (`#C6EFCE` fondo / `#006100` texto),
 * `cellIs lessThan 0.7` → rojo (`#FFC7CE` fondo / `#9C0006` texto) — los
 * mismos colores "Good"/"Bad" que Excel trae de fábrica.
 *
 * Las filas de Vibración traen el texto literal "N.A." en esta columna (ver
 * `base-datos.util.ts`) y en el archivo real salen en VERDE — no porque haya
 * una regla para "N.A." específicamente, sino porque Excel compara texto
 * como "siempre mayor" que cualquier número, así que `"N.A." > 0.7` da
 * verdadero. Se replica el resultado visual (verde) sin replicar esa rareza
 * de comparación de tipos.
 */
function colorPorcentajeMedicion(
  valor: string,
): { fondo: string; texto: string } | null {
  const VERDE = { fondo: 'C6EFCE', texto: '006100' };
  const ROJO = { fondo: 'FFC7CE', texto: '9C0006' };
  if (valor === 'N.A.') return VERDE;
  const numero = Number.parseFloat(valor.replace('%', ''));
  if (Number.isNaN(numero)) return null;
  if (numero > 70) return VERDE;
  if (numero < 70) return ROJO;
  return null;
}

/** HU-35: filtros de la exportación. Sin `estados` se exportan solo las
 *  fichas aprobadas, que es lo que la Base de Datos ha mostrado siempre. */
export interface FiltrosBaseDatos {
  agenteId?: string;
  estados?: EstadoFicha[];
  /** AAAA-MM-DD, inclusive, sobre `fecha_campo`. */
  fechaDesde?: string;
  fechaHasta?: string;
  sedeId?: string;
  /** Nombre del monitorista responsable, tal como sale en su columna. */
  monitorista?: string;
}

export type EstadoFicha = (typeof estadoFicha.enumValues)[number];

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
  constructor(
    @Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>,
  ) {}

  async obtenerFilas(filtros: FiltrosBaseDatos = {}): Promise<FilaBaseDatos[]> {
    const condiciones: SQL[] = [
      filtros.estados?.length
        ? inArray(fichasMonitoreo.estado, filtros.estados)
        : eq(fichasMonitoreo.estado, 'aprobada'),
      esProgramaDeLaPeticion(programas.id),
    ];
    if (filtros.agenteId)
      condiciones.push(eq(fichasMonitoreo.agenteId, filtros.agenteId));
    if (filtros.fechaDesde)
      condiciones.push(gte(fichasMonitoreo.fechaCampo, filtros.fechaDesde));
    if (filtros.fechaHasta)
      condiciones.push(lte(fichasMonitoreo.fechaCampo, filtros.fechaHasta));
    if (filtros.sedeId)
      condiciones.push(eq(proyectos.sedeMineraId, filtros.sedeId));

    const filas = await this.consultarFilas(condiciones);
    if (!filtros.monitorista) return filas;
    const buscado = normalizarNombre(filtros.monitorista);
    return filas.filter(
      (f) => normalizarNombre(f.columnas.monitoristaResponsable) === buscado,
    );
  }

  private async consultarFilas(condiciones: SQL[]): Promise<FilaBaseDatos[]> {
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
        agenteNombre: nombreAgenteDeFicha,
        fechaOrden: fichasMonitoreo.fechaCampo,
        // Código SAP REAL del colaborador. Es la clave correcta contra
        // `personal_sap`; ver el comentario de `codSaps` más abajo.
        codSapPersonal: personal.codSap,
      })
      .from(fichasMonitoreo)
      .innerJoin(proyectos, eq(fichasMonitoreo.proyectoId, proyectos.id))
      .innerJoin(programas, eq(proyectos.programaId, programas.id))
      .innerJoin(
        agentesMonitoreo,
        eq(fichasMonitoreo.agenteId, agentesMonitoreo.id),
      )
      .leftJoin(personal, eq(fichasMonitoreo.personalId, personal.id))
      .where(and(...condiciones))
      .orderBy(fichasMonitoreo.fechaCampo);

    if (fichas.length === 0) return [];

    /**
     * Código con el que se busca "Gerencia General"/"Gerencia" en el listado SAP.
     *
     * Se prefiere `personal.cod_sap` y solo se cae a `dniEvaluado` como respaldo.
     * Antes se usaba únicamente `dniEvaluado`, lo cual funciona **por
     * casualidad**: al importar el Excel de RRHH el colaborador se crea con
     * `personal.dni = código SAP` (no trae DNI real), así que ahí coinciden. Pero
     * en cuanto alguien registrado a mano —con su DNI real— tiene además su
     * código SAP cargado, las dos columnas dejan de coincidir y el cruce fallaba
     * en silencio: la fila salía con Gerencia en blanco aunque el dato estuviera
     * disponible. Hoy hay 121 personas en esa situación.
     */
    const codigoSap = (f: {
      codSapPersonal: string | null;
      dniEvaluado: string | null;
    }) => f.codSapPersonal?.trim() || f.dniEvaluado || null;

    const codSaps = [
      ...new Set(fichas.map(codigoSap).filter((v): v is string => !!v)),
    ];
    const sapPorCodigo = new Map<
      string,
      { gerenciaGeneral: string | null; gerencia: string | null }
    >();
    if (codSaps.length > 0) {
      const filas = await this.db
        .select({
          codSap: personalSap.codSap,
          gerenciaGeneral: personalSap.gerenciaGeneral,
          gerencia: personalSap.gerencia,
        })
        .from(personalSap)
        .where(
          and(
            inArray(personalSap.codSap, codSaps),
            filtroPrograma(personalSap.tenantId),
          ),
        );
      for (const r of filas) sapPorCodigo.set(r.codSap, r);
    }

    return fichas.flatMap((f) => {
      const cod = codigoSap(f);
      const sap = cod ? sapPorCodigo.get(cod) : undefined;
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
        baseDatosOverrides: (f.baseDatosOverrides ?? null) as Record<
          string,
          string
        > | null,
        gerenciaGeneralSap: sap?.gerenciaGeneral ?? null,
        gerenciaSap: sap?.gerencia ?? null,
      });

      // Verificado contra el Excel real del cliente: una sola ficha de Polvo
      // Respirable y Sílice sale como DOS filas idénticas salvo la columna
      // "AGENTE" ("Polvo" / "Sílice") — nunca combinadas en una sola. El
      // "agente" de cada mitad es estructural, no editable vía override.
      if (AGENTES_POLVO_RESPIRABLE.has(f.agenteNombre)) {
        return [
          {
            filaId: `${f.fichaId}:polvo`,
            fichaId: f.fichaId,
            agenteNombre: f.agenteNombre,
            columnas: { ...columnas, agente: 'Polvo' },
          },
          {
            filaId: `${f.fichaId}:silice`,
            fichaId: f.fichaId,
            agenteNombre: f.agenteNombre,
            columnas: { ...columnas, agente: 'Sílice' },
          },
        ];
      }

      // Sonometría: una fila por PUNTO de medición, con su propio Lmax/Lmin/
      // Lpico/Leq. Todo lo demás (fecha, horas, gerencias, supervisor, equipo,
      // calibrador) se repite igual en cada fila — verificado contra el Excel
      // auditado real del cliente. Ver `AGENTES_POR_PUNTO`.
      if (AGENTES_POR_PUNTO.has(f.agenteNombre)) {
        const puntos = puntosDeSonometria(
          (f.datosAgente ?? {}) as Record<string, unknown>,
        );
        // Sin puntos capturados se conserva la fila única de siempre, para no
        // hacer desaparecer del consolidado una cadena ya aprobada.
        if (puntos.length > 0) {
          return puntos.map((p, i) => ({
            filaId: `${f.fichaId}:punto${i}`,
            fichaId: f.fichaId,
            agenteNombre: f.agenteNombre,
            // OJO: estas cinco columnas se escriben DESPUÉS de los overrides,
            // así que una corrección manual sobre ellas no tiene efecto en este
            // agente. Es deliberado: el override se guarda por FICHA, no por
            // fila, y aplicarlo pisaría el mismo valor en todos los puntos de la
            // cadena — que es justo lo que las distingue. Un Lmax equivocado se
            // corrige en la ficha de Sonometría, no aquí.
            columnas: {
              ...columnas,
              // El punto evaluado es lo que identifica la fila: en el Excel del
              // cliente cada una nombra su ubicación exacta ("Frente a
              // chancadora CR001"), no al colaborador — estas cadenas son de
              // área y no tienen trabajador.
              nombreTrabajador: p.zonaEvaluacion,
              lmax: p.lmax,
              lmin: p.lmin,
              lpico: p.lpico,
              leq: p.leq,
            },
          }));
        }
      }

      return [
        {
          filaId: f.fichaId,
          fichaId: f.fichaId,
          agenteNombre: f.agenteNombre,
          columnas,
        },
      ];
    });
  }

  async listar(): Promise<FilaBaseDatos[]> {
    return this.obtenerFilas();
  }

  /** Devuelve todas las filas ligadas a esa ficha (1, o 2 para Polvo
   *  Respirable y Sílice) ya con el override aplicado, para que el frontend
   *  pueda refrescar ambas mitades tras editar una. */
  async actualizarOverride(
    fichaId: string,
    codigo: string,
    valor: string,
  ): Promise<FilaBaseDatos[]> {
    const [fila] = await this.db
      .select({ overrides: fichasMonitoreo.baseDatosOverrides })
      .from(fichasMonitoreo)
      .where(eq(fichasMonitoreo.id, fichaId))
      .limit(1);
    const overrides = {
      ...((fila?.overrides ?? {}) as Record<string, string>),
      [codigo]: valor,
    };
    await this.db
      .update(fichasMonitoreo)
      .set({
        baseDatosOverrides: overrides,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(fichasMonitoreo.id, fichaId));

    const filas = await this.obtenerFilas();
    return filas.filter((f) => f.fichaId === fichaId);
  }

  /** Excel con el mismo layout de 2 filas de encabezado (grupo + columna) que
   *  el archivo auditado del cliente — orden y nombres exactos.
   *
   *  La columna A sale siempre en blanco, igual que en el archivo real: los
   *  datos empiezan en la B (`DESPLAZAMIENTO_COLUMNA = 1`). No se modeló como
   *  una columna más de `COLUMNAS_BASE_DATOS` porque no tiene dato ni
   *  `codigo` — es puro espaciado del archivo del cliente. */
  async exportarExcel(): Promise<Buffer> {
    return this.construirExcelAuditado(await this.obtenerFilas());
  }

  /**
   * HU-35: Excel con las columnas elegidas para un agente, en su orden. Una
   * sola fila de encabezado (el agrupado de dos filas solo tiene sentido con
   * el layout completo); conserva el color del bloque de cada columna, el gris
   * de las celdas vacías y el semáforo de "% Medicion" del archivo auditado.
   */
  async construirExcelColumnas(
    filas: FilaBaseDatos[],
    codigos: string[],
  ): Promise<Buffer> {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Base de Datos');
    const relleno = (hex: string): ExcelJS.Fill => ({
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: `FF${hex}` },
    });

    codigos.forEach((codigo, i) => {
      const indiceOriginal = COLUMNAS_BASE_DATOS.findIndex(
        (c) => c.codigo === codigo,
      );
      const col = COLUMNAS_BASE_DATOS[indiceOriginal];
      const celda = ws.getRow(1).getCell(i + 1);
      celda.value = col.encabezado;
      celda.font = { bold: true };
      celda.fill = relleno(coloresDeColumna(codigo, indiceOriginal).fila2);
      ws.getColumn(i + 1).width = 18;
    });

    filas.forEach((fila, filaIdx) => {
      codigos.forEach((codigo, colIdx) => {
        const cell = ws.getRow(2 + filaIdx).getCell(colIdx + 1);
        const valor = fila.columnas[codigo] ?? '';
        cell.value = valor;
        if (!valor) {
          cell.fill = relleno('E7E6E6');
        } else if (codigo === 'porcentajeMedicion') {
          const semaforo = colorPorcentajeMedicion(valor);
          if (semaforo) {
            cell.fill = relleno(semaforo.fondo);
            cell.font = { color: { argb: `FF${semaforo.texto}` } };
          }
        }
      });
    });
    ws.views = [{ state: 'frozen', ySplit: 1 }];

    return Buffer.from(await wb.xlsx.writeBuffer());
  }

  /** El layout completo auditado (2 filas de encabezado, columna A vacía). */
  async construirExcelAuditado(filas: FilaBaseDatos[]): Promise<Buffer> {
    const DESPLAZAMIENTO_COLUMNA = 1;

    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Base de Datos');

    // Fila 1: títulos de grupo (solo en la primera columna del grupo, como el
    // archivo del cliente). Fila 2: encabezado de columna. Los colores de
    // fondo van por banda (ver `BANDAS_COLOR`), no columna por columna.
    const relleno = (hex: string): ExcelJS.Fill => ({
      type: 'pattern',
      pattern: 'solid',
      fgColor: { argb: `FF${hex}` },
    });
    COLUMNAS_BASE_DATOS.forEach((col, i) => {
      const colNum = DESPLAZAMIENTO_COLUMNA + i + 1;
      const { fila1, fila2 } = coloresDeColumna(col.codigo, i);

      const encCell = ws.getRow(2).getCell(colNum);
      encCell.value = col.encabezado;
      encCell.font = { bold: true };
      encCell.fill = relleno(fila2);

      const grupoCell = ws.getRow(1).getCell(colNum);
      if (col.grupo) grupoCell.value = col.grupo;
      grupoCell.font = { bold: true };
      if (fila1) grupoCell.fill = relleno(fila1);
    });

    // Celdas de dato: en blanco se sombrean de gris, igual que el archivo
    // real — es la forma en que el cliente distingue "no aplica para este
    // agente" de "se le olvidó llenarlo a alguien". "% Medicion" además lleva
    // el mismo semáforo verde/rojo de formato condicional que trae el Excel
    // real sobre esa columna (`cellIs > 0.7` / `< 0.7`, ver `colorPorcentajeMedicion`).
    filas.forEach((fila, filaIdx) => {
      const rowNum = 3 + filaIdx;
      COLUMNAS_BASE_DATOS.forEach((col, colIdx) => {
        const cell = ws
          .getRow(rowNum)
          .getCell(DESPLAZAMIENTO_COLUMNA + colIdx + 1);
        const valor = fila.columnas[col.codigo] ?? '';
        cell.value = valor;
        if (!valor) {
          cell.fill = relleno('E7E6E6');
        } else if (col.codigo === 'porcentajeMedicion') {
          const semaforo = colorPorcentajeMedicion(valor);
          if (semaforo) {
            cell.fill = relleno(semaforo.fondo);
            cell.font = { color: { argb: `FF${semaforo.texto}` } };
          }
        }
      });
    });

    ws.getColumn(1).width = 3;
    COLUMNAS_BASE_DATOS.forEach((_, i) => {
      ws.getColumn(DESPLAZAMIENTO_COLUMNA + i + 1).width = 16;
    });

    const buffer = await wb.xlsx.writeBuffer();
    return Buffer.from(buffer);
  }
}
