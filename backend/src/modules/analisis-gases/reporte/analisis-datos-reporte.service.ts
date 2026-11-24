import { generarPdfRemoto } from '../../../pdf-worker/cliente';
import { enWorkerPdf } from '../../../pdf-worker/contexto';
import { Inject, Injectable } from '@nestjs/common';
import { eq, sql } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import PDFDocument from 'pdfkit';
import * as schema from '../../../db/schema';
import { gasUmbrales } from '../../../db/schema/monitoreo';
import { programas } from '../../../db/schema/proyectos';
import { DB } from '../../../db/tokens';
import {
  AnalisisDatosService,
  CierreAlarma,
  FilaAlarma,
  JornadaSeguridad,
  rangoFechas,
  sqlAlarmas,
} from '../analisis-datos.service';

/**
 * "Reporte técnico ejecutivo" de Análisis de datos: el PDF que
 * hoy se arma a mano y que la plataforma debe entregar.
 *
 * El formato lo fija el entregable que trajo la ing. Jenny Zarate —"REPORTE DE
 * ALARMAS DE EQUIPOS C1"—: portada, un bloque por equipo con la información
 * del monitoreo y la configuración de alarma, y la tabla minuto a minuto
 * alrededor de cada alarma. Ese reporte sale de detectores MSA ALTAIR 4X, otra
 * familia distinta de Blackline, así que se imita la estructura, no las
 * columnas: aquí los gases son los que traiga el export y no hay temperatura,
 * porque el detector no la reporta.
 *
 * Qué es una alarma aquí: lo mismo que en la pantalla, porque sale de la misma
 * consulta (`sqlAlarmas`).
 */

/** Minutos a cada lado del episodio que entran en la tabla minuto a minuto. */
const VENTANA_MIN = 10;
/** Topes para que un rango largo no produzca un PDF inmanejable. */
const MAX_EQUIPOS = 20;
const MAX_EPISODIOS = 40;
const MAX_FILAS_MINUTO = 60;

export interface ParamsReporte {
  /** Si no se indica, entra un bloque por cada equipo con lecturas en el rango. */
  equipo?: string;
  desde?: string;
  hasta?: string;
}

type CabeceraEquipo = {
  equipo: string;
  origen: string;
  usuario: string | null;
  organizacion: string | null;
  grupo: string | null;
  zona: string | null;
  desde: string;
  hasta: string;
  lecturas: number;
  gases: string[];
};

type ResumenGasDia = {
  fecha: string;
  gas: string;
  unidad: string;
  lecturas: number;
  minimo: number;
  /** Con las lecturas negativas en 0, igual que la pantalla (ver `negativas`). */
  promedio: number;
  maximo: number;
  /** Lecturas bajo cero: deriva del cero del sensor, no gas. */
  negativas: number;
};

/** Una alarma, con las horas en `YYYY-MM-DD HH:mm:ss`. */
type Episodio = {
  gas: string;
  unidad: string;
  nivel: 'alta' | 'baja';
  sentido: 'sobre' | 'bajo';
  umbral: number;
  inicio: string;
  fin: string;
  cierre: CierreAlarma;
  duracionSeg: number;
  lecturas: number;
  /** El peor valor del tramo y cuándo se dio. */
  pico: number;
  picoEn: string;
  /** Lo que anotó el propio detector de principio a fin del tramo. */
  eventos: string[] | null;
  /** Por qué se dio, escrito desde la pantalla. `null` = sin justificar. */
  justificacion: string | null;
};

interface FilaMinuto {
  minuto: string;
  /** gas → estadísticos de ese minuto. */
  porGas: Record<string, { minimo: number; promedio: number; maximo: number }>;
}

interface BloqueEquipo {
  cabecera: CabeceraEquipo;
  jornadas: JornadaSeguridad[];
  resumen: ResumenGasDia[];
  episodios: Episodio[];
  /** Filas minuto a minuto de cada episodio, en el mismo orden. */
  minutos: FilaMinuto[][];
}

// ── Geometría y estilo de la hoja ────────────────────────────────────────────

const PAGINA = { ancho: 595.28, alto: 841.89, margen: 36 };
const UTIL = PAGINA.ancho - PAGINA.margen * 2;
const PIE = 28;
const FONDO_BLOQUE = '#1f2933';
const FONDO_CABECERA = '#e4e7eb';
const CEBRA = '#f5f7fa';
const LINEA = '#c9cfd6';
const TEXTO_TENUE = '#52606d';
const ROJO = '#a61b1b';
const AMBAR = '#8a5a00';

interface Columna {
  titulo: string;
  ancho: number;
  alinear?: 'left' | 'right' | 'center';
}

interface FilaTabla {
  celdas: string[];
  color?: string;
  negrita?: boolean;
}

@Injectable()
export class AnalisisDatosReporteService {
  constructor(
    @Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>,
    private readonly analisis: AnalisisDatosService,
  ) {}

  async generarPdf(
    params: ParamsReporte,
  ): Promise<{ buffer: Buffer; nombreArchivo: string }> {
    const bloques = await this.reunirDatos(params);
    const buffer = await this.dibujar(
      bloques,
      params,
      await this.nombrePrograma(),
    );
    const sufijo = params.equipo ? `-${params.equipo}` : '';
    return {
      buffer,
      nombreArchivo: `reporte-tecnico-monitoreo-gases${sufijo}-${hoy()}.pdf`,
    };
  }

  // ── Datos ──────────────────────────────────────────────────────────────────

  private async reunirDatos(params: ParamsReporte): Promise<BloqueEquipo[]> {
    const programaId = await this.analisis.programaId();
    const { desde, hastaExcl } = rangoFechas(params.desde, params.hasta);
    const rango = (alias: string) => sql`
      ${sql.raw(alias)}.programa_id = ${programaId} AND NOT ${sql.raw(alias)}.es_prueba
      AND (${desde}::timestamp IS NULL OR ${sql.raw(alias)}.fecha_local >= ${desde}::timestamp)
      AND (${hastaExcl}::timestamp IS NULL OR ${sql.raw(alias)}.fecha_local < ${hastaExcl}::timestamp)
    `;

    const equipos = params.equipo?.trim()
      ? [params.equipo.trim()]
      : (
          await this.db.execute<{ equipo: string }>(sql`
            SELECT l.equipo FROM gas_lecturas l
            WHERE ${rango('l')}
            GROUP BY l.equipo ORDER BY COUNT(*) DESC LIMIT ${MAX_EQUIPOS}
          `)
        ).map((r) => r.equipo);

    const bloques: BloqueEquipo[] = [];
    for (const equipo of equipos) {
      const filtro = sql`${rango('l')} AND l.equipo = ${equipo}`;

      const [cabecera] = await this.db.execute<CabeceraEquipo>(sql`
        SELECT ${equipo}::text AS equipo,
               MIN(l.origen) AS origen,
               -- Un mismo detector puede ir cambiando de portador o de zona a lo
               -- largo del periodo: se informa el más frecuente, no el primero.
               MODE() WITHIN GROUP (ORDER BY l.usuario) AS usuario,
               MODE() WITHIN GROUP (ORDER BY l.organizacion) AS organizacion,
               MODE() WITHIN GROUP (ORDER BY l.grupo) AS grupo,
               MODE() WITHIN GROUP (ORDER BY l.zona) AS zona,
               to_char(MIN(l.fecha_local), 'YYYY-MM-DD HH24:MI') AS desde,
               to_char(MAX(l.fecha_local), 'YYYY-MM-DD HH24:MI') AS hasta,
               COUNT(*)::int AS lecturas,
               ARRAY_AGG(DISTINCT l.gas ORDER BY l.gas) AS gases
        FROM gas_lecturas l WHERE ${filtro}
      `);
      if (!cabecera || cabecera.lecturas === 0) continue;

      const resumen = await this.db.execute<ResumenGasDia>(sql`
        SELECT to_char(l.fecha_local::date, 'YYYY-MM-DD') AS fecha, l.gas, MIN(l.unidad) AS unidad,
               COUNT(*)::int AS lecturas,
               -- El mínimo va tal cual lo grabó el sensor; el promedio cuenta
               -- los negativos como 0, igual que el STEL y el TWA de la pantalla.
               MIN(l.valor)::float8 AS minimo, AVG(GREATEST(l.valor, 0))::float8 AS promedio, MAX(l.valor)::float8 AS maximo,
               COUNT(*) FILTER (WHERE l.valor < 0)::int AS negativas
        FROM gas_lecturas l WHERE ${filtro}
        GROUP BY 1, 2 ORDER BY 1, 2
      `);

      // La misma consulta que la pantalla (ver sqlAlarmas): el informe no puede
      // contar otras alarmas, ni otras horas, que las que se justificaron ahí.
      const alarmas = await this.db.execute<
        FilaAlarma & { justificacion: string | null }
      >(sql`
        SELECT a.*,
               -- Lo escrito desde la pantalla para esta misma alarma: se casa
               -- por el instante de la primera lectura que cruzó, que es lo
               -- único estable de un tramo que se recalcula en cada consulta.
               (
                 SELECT jx.texto FROM gas_alarma_justificaciones jx
                 WHERE jx.programa_id = ${programaId} AND jx.equipo = ${equipo}
                   AND jx.gas = a.gas AND jx.nivel = a.nivel
                   AND jx.sentido = a.sentido AND jx.inicio = a.inicio::timestamp
               ) AS justificacion
        FROM (${sqlAlarmas(filtro)}) a
        ORDER BY a.inicio
        LIMIT ${MAX_EPISODIOS}
      `);
      // El PDF escribe las horas con espacio, igual que las filas minuto a
      // minuto con las que se comparan para resaltar el tramo.
      const conEspacio = (t: string) => t.replace('T', ' ');
      const episodios: Episodio[] = alarmas.map((a) => ({
        gas: a.gas,
        unidad: a.unidad,
        nivel: a.nivel,
        sentido: a.sentido,
        umbral: Number(a.umbral),
        inicio: conEspacio(a.inicio),
        fin: conEspacio(a.fin),
        cierre: a.cierre,
        duracionSeg: a.duracion_seg,
        lecturas: a.lecturas,
        pico: Number(a.pico),
        picoEn: conEspacio(a.pico_en),
        eventos: a.eventos,
        justificacion: a.justificacion,
      }));

      const minutos =
        episodios.length > 0
          ? await this.minutosDeEpisodios(filtro, episodios)
          : [];
      bloques.push({
        cabecera: { ...cabecera, equipo },
        jornadas: await this.analisis.seguridad({
          equipo,
          desde: params.desde,
          hasta: params.hasta,
        }),
        resumen,
        episodios,
        minutos,
      });
    }
    return bloques;
  }

  /**
   * Las filas minuto a minuto de todas las ventanas en una sola consulta: se
   * unen las lecturas contra la lista de ventanas y se agrega por minuto.
   */
  private async minutosDeEpisodios(
    filtro: ReturnType<typeof sql>,
    episodios: Episodio[],
  ): Promise<FilaMinuto[][]> {
    const ventanas = episodios.map(
      (e, i) =>
        sql`(${i}::int, ${e.inicio}::timestamp - make_interval(mins => ${VENTANA_MIN}), ${e.fin}::timestamp + make_interval(mins => ${VENTANA_MIN}))`,
    );
    const filas = await this.db.execute<{
      ep: number;
      minuto: string;
      gas: string;
      minimo: number;
      promedio: number;
      maximo: number;
    }>(sql`
      WITH ventanas(ep, ini, fin) AS (VALUES ${sql.join(ventanas, sql`, `)})
      SELECT v.ep, to_char(date_trunc('minute', l.fecha_local), 'YYYY-MM-DD HH24:MI') AS minuto, l.gas,
             MIN(l.valor)::float8 AS minimo, AVG(GREATEST(l.valor, 0))::float8 AS promedio, MAX(l.valor)::float8 AS maximo
      FROM ventanas v
      JOIN gas_lecturas l ON l.fecha_local >= v.ini AND l.fecha_local <= v.fin
      WHERE ${filtro}
      GROUP BY v.ep, 2, l.gas
      ORDER BY v.ep, 2, l.gas
    `);

    const porEpisodio: FilaMinuto[][] = episodios.map(() => []);
    const indice = new Map<string, FilaMinuto>();
    for (const f of filas) {
      const clave = `${f.ep}|${f.minuto}`;
      let fila = indice.get(clave);
      if (!fila) {
        fila = { minuto: f.minuto, porGas: {} };
        indice.set(clave, fila);
        porEpisodio[f.ep]?.push(fila);
      }
      fila.porGas[f.gas] = {
        minimo: f.minimo,
        promedio: f.promedio,
        maximo: f.maximo,
      };
    }
    return porEpisodio.map((filas) => filas.slice(0, MAX_FILAS_MINUTO));
  }

  // ── Dibujo ─────────────────────────────────────────────────────────────────

  /** Nombre del programa del espacio, para el pie de página. */
  private async nombrePrograma(): Promise<string> {
    const [fila] = await this.db
      .select({ nombre: programas.nombre })
      .from(programas)
      .where(eq(programas.id, await this.analisis.programaId()))
      .limit(1);
    return fila?.nombre ?? '';
  }

  private async dibujar(
    bloques: BloqueEquipo[],
    params: ParamsReporte,
    nombrePrograma: string,
  ): Promise<Buffer> {
    const umbrales = await this.db
      .select()
      .from(gasUmbrales)
      .where(eq(gasUmbrales.programaId, await this.analisis.programaId()))
      .orderBy(gasUmbrales.gas);

    return generarPdfRemoto('reporte-gases', 'renderizarDatos', [bloques, params, nombrePrograma, umbrales]);
  }

  async renderizarDatos(bloques: BloqueEquipo[], params: ParamsReporte, nombrePrograma: string, umbrales: (typeof gasUmbrales.$inferSelect)[]): Promise<Buffer> {
    if (!enWorkerPdf()) return generarPdfRemoto('reporte-gases', 'renderizarDatos', [bloques, params, nombrePrograma, umbrales]);
    const doc = new PDFDocument({
      size: [PAGINA.ancho, PAGINA.alto],
      margin: PAGINA.margen,
      bufferPages: true,
      info: { Title: 'Reporte tecnico ejecutivo - Monitoreo de gases' },
    });
    const trozos: Buffer[] = [];
    doc.on('data', (t: Buffer) => trozos.push(t));
    const cerrado = new Promise<void>((resolve) =>
      doc.on('end', () => resolve()),
    );

    this.portada(doc, bloques, params);
    bloques.forEach((bloque, i) =>
      this.bloqueEquipo(doc, bloque, umbrales, i === 0),
    );
    this.numerarPaginas(doc, nombrePrograma);

    doc.end();
    await cerrado;
    return Buffer.concat(trozos);
  }

  private portada(
    doc: PDFKit.PDFDocument,
    bloques: BloqueEquipo[],
    params: ParamsReporte,
  ) {
    doc.rect(0, 0, PAGINA.ancho, 92).fill(FONDO_BLOQUE);
    doc
      .fillColor('#ffffff')
      .font('Helvetica-Bold')
      .fontSize(18)
      .text('REPORTE TECNICO EJECUTIVO', PAGINA.margen, 26, { width: UTIL });
    doc
      .fontSize(12)
      .font('Helvetica')
      .text('Monitoreo de gases con detectores personales', { width: UTIL });
    doc
      .fontSize(9)
      .text(`Emitido el ${fechaLarga(new Date())}`, { width: UTIL });
    doc.fillColor('#000000').y = 110;

    const periodo =
      params.desde || params.hasta
        ? `${params.desde ? fechaCorta(params.desde) : 'inicio'} a ${params.hasta ? fechaCorta(params.hasta) : 'fin'}`
        : 'todo lo importado';
    this.campos(doc, [
      ['Periodo', periodo],
      [
        'Equipos',
        params.equipo
          ? params.equipo
          : `${bloques.length} con lecturas en el periodo`,
      ],
      [
        'Origen del dato',
        'Exports de los detectores importados en Analisis de gases',
      ],
    ]);

    doc.moveDown(0.8);
    this.franja(doc, 'RESUMEN DEL PERIODO');
    const anchos = [0.22, 0.13, 0.13, 0.22, 0.15, 0.15].map((p) => p * UTIL);
    this.tabla(
      doc,
      [
        { titulo: 'Equipo', ancho: anchos[0] },
        { titulo: 'Jornadas', ancho: anchos[1], alinear: 'right' },
        { titulo: 'Lecturas', ancho: anchos[2], alinear: 'right' },
        { titulo: 'Gases', ancho: anchos[3] },
        { titulo: 'Alarmas altas', ancho: anchos[4], alinear: 'right' },
        { titulo: 'Alarmas bajas', ancho: anchos[5], alinear: 'right' },
      ],
      bloques.map((b) => {
        const altas = b.episodios.filter((e) => e.nivel === 'alta').length;
        const bajas = b.episodios.filter((e) => e.nivel === 'baja').length;
        return {
          celdas: [
            b.cabecera.equipo,
            String(b.jornadas.length),
            entero(b.cabecera.lecturas),
            b.cabecera.gases.join(', '),
            String(altas),
            String(bajas),
          ],
          color: altas > 0 ? ROJO : bajas > 0 ? AMBAR : undefined,
        };
      }),
    );

    doc.moveDown(0.8);
    this.nota(
      doc,
      'Los niveles de alarma se calculan con los limites vigentes configurados para este programa. ' +
        'La alarma baja indica el primer cruce y la alarma alta el nivel de evacuacion configurado. ' +
        'Los limites declarados en el export del detector se conservan aparte para comparar y no reemplazan los del programa. ' +
        'Verifique la fuente de cada limite antes de usar este reporte para decisiones operativas.',
    );
    doc.moveDown(0.4);
    this.nota(
      doc,
      'Las filas de calibracion (gas patron soplado al sensor) quedan fuera de todo el reporte: no son atmosfera del area.',
    );
  }

  private bloqueEquipo(
    doc: PDFKit.PDFDocument,
    bloque: BloqueEquipo,
    umbrales: Array<typeof gasUmbrales.$inferSelect>,
    primero: boolean,
  ) {
    const { cabecera, jornadas, resumen, episodios, minutos } = bloque;
    // El primer equipo sigue en la hoja de la portada si le queda sitio: con un
    // solo equipo y sin alarmas el reporte entero cabe en una hoja. Los demas
    // abren hoja propia, como en el reporte de alarmas que se imita.
    if (primero) {
      doc.moveDown(0.8);
      this.saltoSiNoCabe(doc, 170);
    } else {
      doc.addPage();
    }

    this.franja(doc, `INFORMACION DEL MONITOREO  ·  EQUIPO ${cabecera.equipo}`);
    this.campos(doc, [
      ['Detector', `${cabecera.equipo} (${cabecera.origen})`],
      ['Personal', cabecera.usuario ?? 'no declarado en el export'],
      ['Empresa', cabecera.organizacion ?? 'no declarada en el export'],
      ['Grupo', cabecera.grupo ?? '—'],
      ['Zona', cabecera.zona ?? '—'],
      ['Periodo medido', `${cabecera.desde} a ${cabecera.hasta}`],
      [
        'Lecturas',
        `${entero(cabecera.lecturas)} en ${jornadas.length} ${jornadas.length === 1 ? 'jornada' : 'jornadas'}`,
      ],
      ['Gases', cabecera.gases.join(', ')],
    ]);

    // Configuracion de alarma: solo los gases que este equipo mide.
    doc.moveDown(0.6);
    this.franja(doc, 'CONFIGURACION DE ALARMA');
    const delEquipo = umbrales.filter((u) => cabecera.gases.includes(u.gas));
    const anchoCfg = [0.12, 0.12, 0.16, 0.16, 0.14, 0.14, 0.16].map(
      (p) => p * UTIL,
    );
    this.tabla(
      doc,
      [
        { titulo: 'Gas', ancho: anchoCfg[0] },
        { titulo: 'Unidad', ancho: anchoCfg[1] },
        { titulo: 'Alarma baja', ancho: anchoCfg[2], alinear: 'right' },
        { titulo: 'Alarma alta', ancho: anchoCfg[3], alinear: 'right' },
        { titulo: 'STEL', ancho: anchoCfg[4], alinear: 'right' },
        { titulo: 'TWA', ancho: anchoCfg[5], alinear: 'right' },
        { titulo: 'Procedencia', ancho: anchoCfg[6] },
      ],
      delEquipo.map((u) => ({
        celdas: [
          u.gas,
          u.unidad,
          // Con mínimo y máximo (el O2) van los dos, como en la pantalla: con
          // solo "19.5 (min.)" el 23.5 no aparecía en ningún lado del informe.
          u.limiteInferior !== null
            ? u.limiteSuperior !== null
              ? `${valor(u.limiteInferior)} a ${valor(u.limiteSuperior)}`
              : `${valor(u.limiteInferior)} (min.)`
            : valor(u.limiteSuperior),
          valor(u.evacuacion),
          valor(u.stel),
          valor(u.twa),
          u.fuenteNorma ?? 'ajustado a mano',
        ],
      })),
    );

    doc.moveDown(0.6);
    this.franja(doc, 'JORNADAS');
    const anchoJor = [0.13, 0.12, 0.15, 0.15, 0.2, 0.25].map((p) => p * UTIL);
    this.tabla(
      doc,
      [
        { titulo: 'Fecha', ancho: anchoJor[0] },
        { titulo: 'Estado', ancho: anchoJor[1] },
        { titulo: 'Jornada', ancho: anchoJor[2] },
        { titulo: 'Medido', ancho: anchoJor[3] },
        { titulo: 'Trabajador', ancho: anchoJor[4] },
        { titulo: 'Evacuacion', ancho: anchoJor[5] },
      ],
      jornadas.map((j) => {
        const r = j.registro;
        const hayAlta = j.alarmas.some((a) => a.nivel === 'alta');
        const evacuacion = r?.evacuacion
          ? `Si${r.evacuacionHora ? ` ${r.evacuacionHora}` : ''}${r.comunicadoA ? ` · ${r.comunicadoA}` : ''}`
          : hayAlta
            ? 'PENDIENTE de registrar'
            : 'no aplica';
        // Quien llevo el detector; el acompanante, cuando lo hubo, va detras
        // entre parentesis. Antes esta columna solo tenia al acompanante, que
        // en Cerro Verde no existe: el reporte salia sin nombre de persona.
        const personas = r?.monitorista
          ? r.acompanante
            ? `${r.monitorista} (con ${r.acompanante})`
            : r.monitorista
          : 'sin declarar';
        return {
          celdas: [
            fechaCorta(j.fecha),
            r?.estado === 'cerrada' ? 'CERRADA' : 'BORRADOR',
            r?.horaInicio && r?.horaFin
              ? `${r.horaInicio}-${r.horaFin}`
              : 'sin declarar',
            `${j.primeraLectura}-${j.ultimaLectura}`,
            personas,
            evacuacion,
          ],
          color: r?.evacuacion ? undefined : hayAlta ? ROJO : undefined,
        };
      }),
    );
    // Las observaciones son texto libre y no caben en una celda de alto fijo:
    // van debajo, una línea por día, solo de los días que las tienen.
    const conObservaciones = jornadas.filter((j) =>
      j.registro?.observaciones?.trim(),
    );
    if (conObservaciones.length > 0) {
      doc.moveDown(0.4);
      this.saltoSiNoCabe(doc, 28);
      doc
        .font('Helvetica-Bold')
        .fontSize(8)
        .fillColor('#000000')
        .text('Observaciones', PAGINA.margen, doc.y, { width: UTIL });
      for (const j of conObservaciones) {
        this.saltoSiNoCabe(doc, 14);
        doc
          .font('Helvetica-Bold')
          .fontSize(8)
          .fillColor('#000000')
          .text(`${fechaCorta(j.fecha)}: `, PAGINA.margen, doc.y, {
            width: UTIL,
            continued: true,
          })
          .font('Helvetica')
          .text(j.registro!.observaciones!.trim().replace(/\s*\n\s*/g, ' '));
      }
    }
    doc.moveDown(0.3);
    this.nota(
      doc,
      '"Jornada" es el horario declarado por quien monitoreo; "Medido" es la primera y la ' +
        'ultima lectura del detector, que no son lo mismo: se enciende antes de empezar y se apaga despues de terminar. ' +
        '"Monitorista" es quien llevo puesto el detector; si ademas hubo acompanante, va entre parentesis.',
    );

    doc.moveDown(0.6);
    this.franja(doc, 'RESUMEN POR DIA Y GAS');
    const anchoRes = [0.18, 0.12, 0.14, 0.14, 0.14, 0.14, 0.14].map(
      (p) => p * UTIL,
    );
    this.tabla(
      doc,
      [
        { titulo: 'Fecha', ancho: anchoRes[0] },
        { titulo: 'Gas', ancho: anchoRes[1] },
        { titulo: 'Lecturas', ancho: anchoRes[2], alinear: 'right' },
        { titulo: 'Minimo', ancho: anchoRes[3], alinear: 'right' },
        { titulo: 'Promedio', ancho: anchoRes[4], alinear: 'right' },
        { titulo: 'Maximo', ancho: anchoRes[5], alinear: 'right' },
        { titulo: 'Unidad', ancho: anchoRes[6] },
      ],
      resumen.map((r) => ({
        celdas: [
          fechaCorta(r.fecha),
          r.gas,
          entero(r.lecturas),
          numero(r.minimo),
          numero(r.promedio),
          numero(r.maximo),
          r.unidad,
        ],
      })),
    );
    // Un minimo negativo sin explicar se lee como un error del reporte.
    const conNegativas = resumen.filter((r) => r.negativas > 0);
    if (conNegativas.length > 0) {
      doc.moveDown(0.2);
      this.nota(
        doc,
        conNegativas
          .map(
            (r) =>
              `${r.gas} del ${fechaCorta(r.fecha)}: ${entero(r.negativas)} lectura${r.negativas === 1 ? '' : 's'} bajo cero (minimo ${numero(r.minimo)} ${r.unidad})`,
          )
          .join('; ') +
          '. Es deriva del cero del sensor, no gas: en el promedio, el STEL y el TWA cuentan como 0.',
      );
    }

    doc.moveDown(0.6);
    this.franja(doc, 'ALARMAS');
    if (episodios.length === 0) {
      doc.moveDown(0.3);
      this.nota(
        doc,
        'Sin cruces de alarma en el periodo: ninguna lectura salio de los niveles configurados arriba.',
      );
      return;
    }

    episodios.forEach((e, i) => {
      this.episodio(doc, e, minutos[i] ?? [], bloque.cabecera.gases);
    });
    if (episodios.length === MAX_EPISODIOS) {
      doc.moveDown(0.3);
      this.nota(
        doc,
        `El reporte corta en ${MAX_EPISODIOS} alarmas por equipo. Acota el rango de fechas para ver el resto.`,
      );
    }
  }

  private episodio(
    doc: PDFKit.PDFDocument,
    e: Episodio,
    filas: FilaMinuto[],
    gases: string[],
  ) {
    this.saltoSiNoCabe(doc, 120);
    doc.moveDown(0.6);
    const color = e.nivel === 'alta' ? ROJO : AMBAR;
    const titulo =
      `${e.gas} · ALARMA ${e.nivel === 'alta' ? 'ALTA (evacuacion)' : 'BAJA (punto de ajuste)'} · ` +
      `${e.sentido === 'bajo' ? 'por debajo de' : 'por encima de'} ${numero(e.umbral)} ${e.unidad}`;
    doc
      .font('Helvetica-Bold')
      .fontSize(9)
      .fillColor(color)
      .text(titulo, PAGINA.margen, doc.y, { width: UTIL });
    doc
      .font('Helvetica')
      .fontSize(8)
      .fillColor(TEXTO_TENUE)
      .text(
        // Con segundos: una alarma puede durar menos de un minuto.
        `Desde ${horaSeg(e.inicio)} hasta ${e.fin.slice(0, 10) === e.inicio.slice(0, 10) ? soloHora(e.fin) : horaSeg(e.fin)} ` +
          `(${duracion(e.duracionSeg, e.cierre)}, ${entero(e.lecturas)} lecturas fuera de nivel) · ` +
          `pico ${numero(e.pico)} ${e.unidad} a las ${soloHora(e.picoEn)}` +
          (e.eventos && e.eventos.length > 0
            ? ` · el detector anoto: ${e.eventos.join(', ')}`
            : ''),
        { width: UTIL },
      );

    // La justificacion es lo que sustenta la alarma ante quien recibe el
    // informe: va pegada al tramo, no al final del reporte. Cuando falta se
    // dice, porque un hueco en blanco se lee como que no hizo falta explicarla.
    doc.moveDown(0.2);
    if (e.justificacion) {
      doc
        .font('Helvetica-Bold')
        .fontSize(8)
        .fillColor('#000000')
        .text('Justificacion: ', { width: UTIL, continued: true })
        .font('Helvetica')
        .text(e.justificacion, { width: UTIL });
    } else {
      doc
        .font('Helvetica-Oblique')
        .fontSize(8)
        .fillColor(ROJO)
        .text('Justificacion: PENDIENTE de registrar.', { width: UTIL });
    }
    doc.font('Helvetica').fillColor('#000000').moveDown(0.3);

    // Una columna por estadistico y gas, como en el reporte en papel. El O2 lleva
    // ademas el minimo, que es por donde se sale.
    const columnas: Columna[] = [{ titulo: 'Minuto', ancho: 0 }];
    const llaves: Array<{
      gas: string;
      stat: 'minimo' | 'promedio' | 'maximo';
    }> = [];
    for (const g of gases) {
      if (g === 'O2') {
        columnas.push({ titulo: `Min ${g}`, ancho: 0, alinear: 'right' });
        llaves.push({ gas: g, stat: 'minimo' });
      }
      columnas.push({ titulo: `Prom ${g}`, ancho: 0, alinear: 'right' });
      llaves.push({ gas: g, stat: 'promedio' });
      columnas.push({ titulo: `Max ${g}`, ancho: 0, alinear: 'right' });
      llaves.push({ gas: g, stat: 'maximo' });
    }
    const anchoMinuto = 76;
    const resto = (UTIL - anchoMinuto) / (columnas.length - 1);
    columnas[0].ancho = anchoMinuto;
    for (let i = 1; i < columnas.length; i++) columnas[i].ancho = resto;

    this.tabla(
      doc,
      columnas,
      filas.map((f) => ({
        celdas: [
          f.minuto.slice(11),
          ...llaves.map((k) => {
            const v = f.porGas[k.gas];
            return v ? numero(v[k.stat]) : '—';
          }),
        ],
        // Resalta los minutos dentro del episodio, frente a los de contexto.
        negrita:
          f.minuto >= e.inicio.slice(0, 16) && f.minuto <= e.fin.slice(0, 16),
      })),
      7,
    );
    doc.moveDown(0.2);
    this.nota(
      doc,
      `Minutos de ${hora(`${filas[0]?.minuto ?? e.inicio}`)} en adelante, con ${VENTANA_MIN} min de contexto a cada lado; ` +
        'en negrita, los minutos con lecturas fuera de nivel. Cada fila resume las lecturas de ese minuto, que durante ' +
        'una alarma son muchas: el detector baja a cadencia de segundos. El export no trae temperatura, asi que no hay ' +
        'columna de grados.',
    );
  }

  // ── Piezas de dibujo ───────────────────────────────────────────────────────

  private franja(doc: PDFKit.PDFDocument, texto: string) {
    this.saltoSiNoCabe(doc, 40);
    const alto = 16;
    // `text()` con posición explícita deja `doc.y` al final del texto, así que
    // la altura de cada banda se fija a mano: si no, la hoja avanza dos veces.
    const y = doc.y;
    doc.rect(PAGINA.margen, y, UTIL, alto).fill(FONDO_BLOQUE);
    doc
      .fillColor('#ffffff')
      .font('Helvetica-Bold')
      .fontSize(8.5)
      .text(texto, PAGINA.margen + 6, y + 4.5, {
        width: UTIL - 12,
        lineBreak: false,
      });
    doc.fillColor('#000000');
    doc.y = y + alto + 6;
  }

  private campos(doc: PDFKit.PDFDocument, pares: Array<[string, string]>) {
    doc.moveDown(0.3);
    const anchoEtiqueta = 96;
    for (const [etiqueta, valorTexto] of pares) {
      this.saltoSiNoCabe(doc, 16);
      const y = doc.y;
      doc
        .font('Helvetica-Bold')
        .fontSize(8)
        .fillColor(TEXTO_TENUE)
        .text(`${etiqueta}`, PAGINA.margen, y, { width: anchoEtiqueta });
      doc
        .font('Helvetica')
        .fontSize(8.5)
        .fillColor('#000000')
        .text(valorTexto, PAGINA.margen + anchoEtiqueta, y, {
          width: UTIL - anchoEtiqueta,
        });
      doc.y = Math.max(doc.y, y + 12);
    }
  }

  private nota(doc: PDFKit.PDFDocument, texto: string) {
    this.saltoSiNoCabe(doc, 30);
    doc
      .font('Helvetica')
      .fontSize(7.5)
      .fillColor(TEXTO_TENUE)
      .text(texto, PAGINA.margen, doc.y, { width: UTIL });
    doc.fillColor('#000000');
  }

  /** Tabla con cabecera gris, cebra y salto de pagina que repite la cabecera. */
  private tabla(
    doc: PDFKit.PDFDocument,
    columnas: Columna[],
    filas: FilaTabla[],
    tamano = 8,
  ) {
    if (filas.length === 0) {
      this.nota(doc, 'Sin datos.');
      return;
    }
    const altoFila = tamano + 6;
    const cabecera = () => {
      const y = doc.y;
      doc.rect(PAGINA.margen, y, UTIL, altoFila).fill(FONDO_CABECERA);
      let x = PAGINA.margen;
      doc
        .font('Helvetica-Bold')
        .fontSize(tamano - 0.5)
        .fillColor('#000000');
      for (const c of columnas) {
        doc.text(c.titulo, x + 3, y + 3.5, {
          width: c.ancho - 6,
          align: c.alinear ?? 'left',
          lineBreak: false,
        });
        x += c.ancho;
      }
      doc.y = y + altoFila;
    };
    cabecera();

    filas.forEach((fila, i) => {
      if (doc.y + altoFila > PAGINA.alto - PAGINA.margen - PIE) {
        doc.addPage();
        cabecera();
      }
      const y = doc.y;
      if (i % 2 === 1) doc.rect(PAGINA.margen, y, UTIL, altoFila).fill(CEBRA);
      let x = PAGINA.margen;
      doc
        .font(fila.negrita ? 'Helvetica-Bold' : 'Helvetica')
        .fontSize(tamano)
        .fillColor(fila.color ?? '#000000');
      fila.celdas.forEach((celda, j) => {
        const c = columnas[j];
        doc.text(celda, x + 3, y + 3.5, {
          width: c.ancho - 6,
          align: c.alinear ?? 'left',
          lineBreak: false,
          ellipsis: true,
        });
        x += c.ancho;
      });
      doc.y = y + altoFila;
    });

    doc
      .moveTo(PAGINA.margen, doc.y)
      .lineTo(PAGINA.margen + UTIL, doc.y)
      .lineWidth(0.5)
      .strokeColor(LINEA)
      .stroke();
    doc.fillColor('#000000').y += 2;
  }

  private saltoSiNoCabe(doc: PDFKit.PDFDocument, alto: number) {
    if (doc.y + alto > PAGINA.alto - PAGINA.margen - PIE) doc.addPage();
  }

  private numerarPaginas(doc: PDFKit.PDFDocument, nombrePrograma: string) {
    const rango = doc.bufferedPageRange();
    for (let i = 0; i < rango.count; i++) {
      doc.switchToPage(rango.start + i);
      // Escribir dentro del margen inferior haría que pdfkit abriera otra
      // página por desbordamiento, y cada pie crearía una hoja en blanco.
      const margenInferior = doc.page.margins.bottom;
      doc.page.margins.bottom = 0;
      doc
        .font('Helvetica')
        .fontSize(7.5)
        .fillColor(TEXTO_TENUE)
        .text(
          `Analisis de gases · ${nombrePrograma} · pagina ${i + 1} de ${rango.count}`,
          PAGINA.margen,
          PAGINA.alto - PAGINA.margen - 8,
          { width: UTIL, align: 'center', lineBreak: false },
        );
      doc.page.margins.bottom = margenInferior;
    }
  }
}

// ── Formato ──────────────────────────────────────────────────────────────────

function entero(n: number): string {
  return n.toLocaleString('es-PE');
}

function numero(v: number | null): string {
  if (v === null || !Number.isFinite(v)) return '—';
  return v.toLocaleString('es-PE', {
    minimumFractionDigits: 0,
    maximumFractionDigits: 2,
  });
}

/** Numerico de la base (viene como texto en las columnas `numeric`). */
function valor(v: string | null): string {
  return v === null ? '—' : numero(Number(v));
}

function hoy(): string {
  return new Date().toISOString().slice(0, 10);
}

function fechaLarga(d: Date): string {
  return d.toLocaleDateString('es-PE', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  });
}

/** `YYYY-MM-DD` → `DD/MM/YYYY`, sin pasar por Date (son wall-clock del detector). */
function fechaCorta(iso: string): string {
  const [a, m, d] = iso.slice(0, 10).split('-');
  if (!d) return iso;
  // Con hora (filtro al segundo) se muestra también: "24/08/2026 05:35:23".
  const h = iso.length > 10 ? ` ${iso.slice(11, 19)}` : '';
  return `${d}/${m}/${a}${h}`;
}

/** `YYYY-MM-DD HH:MM:SS` → `DD/MM HH:MM`. */
function hora(t: string): string {
  return `${t.slice(8, 10)}/${t.slice(5, 7)} ${t.slice(11, 16)}`;
}

function soloHora(t: string): string {
  return t.slice(11, 19);
}

/** `dd/mm HH:mm:ss`. */
function horaSeg(t: string): string {
  return `${hora(t)}${t.slice(16, 19)}`;
}

/**
 * Lo que duró una alarma, con segundos: redondeada a minutos, la del
 * 2026-08-24 (14 s) salía como "0 min". Con cierre aproximado es un máximo y
 * sin lectura de vuelta, un mínimo (ver `CierreAlarma`).
 */
function duracion(seg: number, cierre: CierreAlarma): string {
  if (cierre === 'sin-lectura' && seg <= 0) return 'sin lectura de vuelta';
  const min = Math.floor(seg / 60);
  const texto =
    seg < 60
      ? `${seg} s`
      : min < 60
        ? seg % 60
          ? `${min} min ${seg % 60} s`
          : `${min} min`
        : `${Math.floor(min / 60)} h ${min % 60} min`;
  if (cierre === 'aproximado') return `hasta ${texto}`;
  if (cierre === 'sin-lectura') return `${texto} o mas`;
  return texto;
}
