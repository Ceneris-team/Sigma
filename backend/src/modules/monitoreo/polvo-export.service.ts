import { nombreAgenteDeFicha } from '../agentes/definicion-ficha.sql';
import { optionalUploadPath } from '../../common/upload-path';
import { Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as ExcelJS from 'exceljs';
import { existsSync, readFileSync } from 'fs';
import { join } from 'path';
import * as schema from '../../db/schema';
import { fichaFotos, fichasMonitoreo } from '../../db/schema/monitoreo';
import { agentesMonitoreo, clientes, proyectos, sedesMineras } from '../../db/schema/proyectos';
import { personal } from '../../db/schema/auth';
import { DB } from '../../db/tokens';
import { anclaNativa } from './ancla-imagen.util';
/**
 * Exporta la cadena de Polvo Respirable y Sílice con plantilla Excel en el formato
 * oficial CEN.DS-01.1. A diferencia de Dosimetría/Vibración, el layout real del
 * cliente **cambia de columnas** según si el colaborador opera un equipo de
 * línea amarilla/pesado ("ESTADO DEL EQUIPO...", más ancho) o no
 * ("VERIFICACIÓN DE CONTROLES IMPLEMENTADOS...", más angosto) — no es solo un
 * cambio de texto como en Dosimetría, son dos plantillas .xlsx distintas
 * (`cadena-polvo-plantilla-equipo.xlsx` / `cadena-polvo-plantilla-sin-equipo.xlsx`),
 * derivadas celda por celda de 3 Excel reales del cliente
 * (20.07_PRYSI-01/-05, 02.01_PRYSI-02) vaciando solo las celdas de dato y
 * conservando encabezados/fusiones/estilos.
 *
 * La condición para elegir plantilla es "¿tiene número de equipo?", igual que
 * en Dosimetría — se deriva de `numeroEquipo`, no de un flag aparte.
 */

type Ancla = { tl: { col: number; row: number }; br: { col: number; row: number } };

interface LayoutPolvo {
  plantilla: string;
  sheetIndex: number;
  celdas: {
    codigoCadena: string;
    superintendencia: string;
    supervisor: string;
    temperatura: string;
    presion: string;
    humedad: string;
    clima: string;
    tipoProtector: string;
    marcaModeloProtector: string;
    filtrosUsados: string;
    puestoSap: string;
    numeroEquipo: string | null; // solo existe en el layout "equipo"
    seg: string;
    nombreColaborador: string;
    nRegistro: string;
    fecha: string;
    jornadaLaboral: string;
    regimen: string;
    bombaModelo: string;
    numeroSerieBomba: string;
    calibrador: string;
    precalibracion: string;
    postcalibracion: string;
    promedioCalibracion: string;
    metodologiaMuestreo: string;
    medioMuestreo: string;
    ciclon: string;
    flujoEvaluacion: string;
    leo: string;
    periodoEvaluacion: string;
    estatusOperacion: string;
    estrategiaMuestreo: string;
    horaInicio: string;
    horaFin: string;
    tiempoTotalTexto: string;
    tiempoTotalMinCassette: string;
    codigoFiltro: string;
    descripcionActividades: string;
    observaciones: string;
    fuentesExposicion: string;
    tituloEstadoEquipo: string; // "ESTADO DEL EQUIPO..." / "VERIFICACIÓN DE CONTROLES..."
    estadoEquipoFilas: { campo: string; bueno: string; deficiente: string; detalles: string }[];
    otros: string;
    comentariosAdicionales: string;
    zonasTrabajo: string;
    tiempoTotalMin: string;
    volumenAire: string;
    actividadMayorInfluencia: string;
    fuenteExposicionAsociada: string;
    consideraciones: string[];
    responsableEvaluacion: string;
    supervisorResponsable: string;
    responsableRevision: string;
  };
  imagenes: {
    /**
     * "REGISTRO FOTOGRÁFICO" de la sección A. El formato del cliente admite
     * **una o dos** fotos del puesto, y la caja se reparte según cuántas haya
     * (confirmado con dos cadenas reales: `..._Op. Cisterna_70802` sale con
     * dos lado a lado, `..._Op. Cuarto Control Moly_67130` con una sola
     * ocupando todo el recuadro).
     */
    registroFotografico: { una: Ancla; dos: [Ancla, Ancla] };
    precalibracion: Ancla;
    postcalibracion: Ancla;
    // `leyenda: null` = este layout no tiene celda de pie de foto (ver ⚠ del
    // layout "sin equipo": su fila de pie es un único merge a todo lo ancho).
    ambiente: (Ancla & { leyenda: string | null })[];
  };
}

/**
 * Anclas y direcciones extraídas celda por celda de los 3 Excel reales
 * (verificadas contra `ws.getImages()` y `sheet.model.merges` del archivo
 * original, no adivinadas).
 */
const LAYOUT_EQUIPO: LayoutPolvo = {
  plantilla: 'cadena-polvo-plantilla-equipo.xlsx',
  sheetIndex: 0,
  celdas: {
    codigoCadena: 'H4',
    superintendencia: 'A7',
    supervisor: 'H7',
    temperatura: 'AR7',
    presion: 'AR11',
    humedad: 'AR13',
    clima: 'AR15',
    tipoProtector: 'AR19',
    marcaModeloProtector: 'AR21',
    filtrosUsados: 'AR23',
    puestoSap: 'A12',
    numeroEquipo: 'E12',
    seg: 'H12',
    nombreColaborador: 'A16',
    nRegistro: 'H16',
    fecha: 'A18',
    jornadaLaboral: 'A22',
    regimen: 'H24',
    bombaModelo: 'A31',
    numeroSerieBomba: 'C31',
    calibrador: 'I31',
    precalibracion: 'S32',
    postcalibracion: 'AC32',
    promedioCalibracion: 'AO36',
    metodologiaMuestreo: 'A37',
    medioMuestreo: 'C37',
    ciclon: 'I37',
    flujoEvaluacion: 'M37',
    leo: 'M40',
    periodoEvaluacion: 'A41',
    estatusOperacion: 'C41',
    estrategiaMuestreo: 'I41',
    horaInicio: 'A46',
    horaFin: 'B46',
    tiempoTotalTexto: 'G46',
    tiempoTotalMinCassette: 'J46',
    codigoFiltro: 'K46',
    descripcionActividades: 'O46',
    observaciones: 'X46',
    fuentesExposicion: 'X51',
    tituloEstadoEquipo: 'AG45',
    estadoEquipoFilas: [
      { campo: 'AG46', bueno: 'AM46', deficiente: 'AQ46', detalles: 'AT46' },
      { campo: 'AG47', bueno: 'AM47', deficiente: 'AQ47', detalles: 'AT47' },
      { campo: 'AG48', bueno: 'AM48', deficiente: 'AQ48', detalles: 'AT48' },
      { campo: 'AG50', bueno: 'AM50', deficiente: 'AQ50', detalles: 'AT50' },
    ],
    otros: 'AM51',
    comentariosAdicionales: 'AM52',
    zonasTrabajo: 'AM53',
    tiempoTotalMin: 'A56',
    volumenAire: 'G56',
    actividadMayorInfluencia: 'O56',
    fuenteExposicionAsociada: 'Y56',
    consideraciones: ['AG56', 'AG57', 'AG58', 'AG59'],
    responsableEvaluacion: 'F68',
    supervisorResponsable: 'W68',
    responsableRevision: 'AP68',
  },
  imagenes: {
    /**
     * Dos merges contiguos del ancho de media caja cada uno — `R9:Y25` (249.0 pt
     * visibles) y `Z9:AG25` (250.5 pt): el corte natural cae justo entre Y y Z.
     * Con una sola foto se usa la caja entera (`R9:AG25`).
     */
    registroFotografico: {
      una: { tl: { col: 17, row: 8 }, br: { col: 33, row: 25 } },
      dos: [
        { tl: { col: 17, row: 8 }, br: { col: 25, row: 25 } },
        { tl: { col: 25, row: 8 }, br: { col: 33, row: 25 } },
      ],
    },
    precalibracion: { tl: { col: 20, row: 34 }, br: { col: 26, row: 41 } },
    postcalibracion: { tl: { col: 29, row: 34 }, br: { col: 37, row: 41 } },
    ambiente: [
      { tl: { col: 3, row: 61 }, br: { col: 11, row: 62 }, leyenda: 'D64' },
      { tl: { col: 21, row: 61 }, br: { col: 27, row: 62 }, leyenda: 'V64' },
      { tl: { col: 34, row: 61 }, br: { col: 44, row: 62 }, leyenda: 'AI64' },
    ],
  },
};

const LAYOUT_SIN_EQUIPO: LayoutPolvo = {
  plantilla: 'cadena-polvo-plantilla-sin-equipo.xlsx',
  sheetIndex: 0,
  celdas: {
    codigoCadena: 'G4',
    superintendencia: 'A7',
    supervisor: 'G7',
    temperatura: 'AL7',
    presion: 'AL11',
    humedad: 'AL13',
    clima: 'AL15',
    tipoProtector: 'AL19',
    marcaModeloProtector: 'AL21',
    filtrosUsados: 'AL23',
    puestoSap: 'A12',
    numeroEquipo: null,
    seg: 'G12',
    nombreColaborador: 'A16',
    nRegistro: 'G16',
    fecha: 'A18',
    jornadaLaboral: 'A22',
    regimen: 'G24',
    bombaModelo: 'A30',
    numeroSerieBomba: 'D30',
    calibrador: 'H30',
    precalibracion: 'P31',
    postcalibracion: 'X31',
    promedioCalibracion: 'AI35',
    metodologiaMuestreo: 'A36',
    medioMuestreo: 'D36',
    ciclon: 'H36',
    flujoEvaluacion: 'K36',
    leo: 'K39',
    periodoEvaluacion: 'A40',
    estatusOperacion: 'D40',
    estrategiaMuestreo: 'H40',
    horaInicio: 'A45',
    horaFin: 'B45',
    tiempoTotalTexto: 'F45',
    tiempoTotalMinCassette: 'I45',
    codigoFiltro: 'J45',
    descripcionActividades: 'M45',
    observaciones: 'U45',
    fuentesExposicion: 'U50',
    tituloEstadoEquipo: 'AC44',
    estadoEquipoFilas: [
      { campo: 'AC45', bueno: 'AG45', deficiente: 'AK45', detalles: 'AM45' },
      { campo: 'AC46', bueno: 'AG46', deficiente: 'AK46', detalles: 'AM46' },
      { campo: 'AC47', bueno: 'AG47', deficiente: 'AK47', detalles: 'AM47' },
      { campo: 'AC49', bueno: 'AG49', deficiente: 'AK49', detalles: 'AM49' },
    ],
    otros: 'AG50',
    comentariosAdicionales: 'AG51',
    zonasTrabajo: 'AG52',
    tiempoTotalMin: 'A55',
    volumenAire: 'F55',
    actividadMayorInfluencia: 'M55',
    fuenteExposicionAsociada: 'V55',
    consideraciones: ['AC55', 'AC56', 'AC57', 'AC58'],
    responsableEvaluacion: 'F63',
    supervisorResponsable: 'T63',
    responsableRevision: 'AJ63',
  },
  imagenes: {
    /**
     * Aquí la caja es **un solo merge** `S9:Y24` (272.3 pt visibles), no dos
     * como en el layout "equipo" — así sale en el Excel real del cliente, con
     * una única foto ocupándola entera.
     *
     * Con dos fotos se parte por la mitad *por ancho visible*, no por número
     * de columnas: la columna U está oculta (0 pt) y la V mide 112.5 pt ella
     * sola, así que un corte "a mitad de columnas" dejaría 65%/35%. El corte
     * parejo cae dentro de V, en `21.643` (S+T = 63.8 pt, faltan 72.3 de los
     * 112.5 de V para llegar a los 136.1 de media caja).
     *
     * ⚠ Las anclas fraccionarias solo caen donde dicen si se escriben con
     * `anclaNativa()` (ver `ancla-imagen.util.ts`): pasarlas crudas a
     * `ws.addImage` las guarda en una unidad interna de ExcelJS que el .xlsx
     * interpreta como EMU, y el corte sale desplazado.
     *
     * ⚠ El reparto en dos es geometría **derivada**, no copiada: ningún Excel
     * real "sin equipo" disponible trae las dos fotos. Se mantiene dentro del
     * merge verificado para no invadir celdas vecinas.
     */
    registroFotografico: {
      una: { tl: { col: 18, row: 8 }, br: { col: 25, row: 24 } },
      dos: [
        { tl: { col: 18, row: 8 }, br: { col: 21.643, row: 24 } },
        { tl: { col: 21.643, row: 8 }, br: { col: 25, row: 24 } },
      ],
    },
    precalibracion: { tl: { col: 17, row: 33 }, br: { col: 22, row: 40 } },
    postcalibracion: { tl: { col: 24, row: 33 }, br: { col: 31, row: 40 } },
    /**
     * Bloque D. La fila de las fotos es la **60** (0-indexado 59 → 60 como
     * límite exclusivo): es la única alta de la zona (h=258.6 en el Excel real
     * del cliente), entre el encabezado "D. REGISTRO FOTOGRÁFICO" de la 59 y
     * la banda de aviso de la 61.
     *
     * ⚠ Antes apuntaban a la fila 61 (h=23.85), así que las tres fotos salían
     * como tiras aplastadas de ~24 pt sobre el texto de esa banda.
     *
     * `leyenda: null` a propósito: este layout **no tiene pie de foto**. Su
     * fila 61 es un único merge `A61:AM61` a todo lo ancho (el aviso "No se
     * cuenta con registro fotográfico"), no tres celdas como en el layout
     * "equipo". Las direcciones que había aquí (`D63`/`R63`/`AE63`) caían
     * sobre la fila de responsables (`A63:D63`, `L63:S63`, `AA63:AI63`) y
     * **pisaban las etiquetas** "Responsable de la Evaluación (Monitorista)",
     * "Supervisor Responsable" y "Responsable de la revisión" con el nombre de
     * la foto.
     *
     * Las **columnas** siguen siendo una estimación proporcional al layout
     * "equipo": los Excel reales "sin equipo" disponibles no traen fotos de
     * ambiente. Ajustar con el primero que sí las traiga.
     */
    ambiente: [
      { tl: { col: 3, row: 59 }, br: { col: 9, row: 60 }, leyenda: null },
      { tl: { col: 17, row: 59 }, br: { col: 23, row: 60 }, leyenda: null },
      { tl: { col: 30, row: 59 }, br: { col: 37, row: 60 }, leyenda: null },
    ],
  },
};

@Injectable()
export class PolvoExportService {
  private readonly logger = new Logger(PolvoExportService.name);

  constructor(@Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>) {}

  private plantillaPath(nombre: string): string {
    const candidatos = [
      join(process.cwd(), 'templates', nombre),
      join(__dirname, '..', '..', '..', 'templates', nombre),
    ];
    const encontrada = candidatos.find((p) => existsSync(p));
    if (!encontrada) {
      throw new NotFoundException(`No se encontró la plantilla Excel CEN.DS-01.1 (${nombre}).`);
    }
    return encontrada;
  }

  private async obtenerDatos(fichaId: string) {
    const [row] = await this.db
      .select({
        ficha: fichasMonitoreo,
        proyectoNombre: proyectos.nombre,
        clienteRazonSocial: clientes.razonSocial,
        sedeNombre: sedesMineras.nombre,
        agenteNombre: nombreAgenteDeFicha,
        codSap: personal.codSap,
      })
      .from(fichasMonitoreo)
      .innerJoin(proyectos, eq(fichasMonitoreo.proyectoId, proyectos.id))
      .leftJoin(clientes, eq(proyectos.clienteId, clientes.id))
      .leftJoin(sedesMineras, eq(proyectos.sedeMineraId, sedesMineras.id))
      .innerJoin(agentesMonitoreo, eq(fichasMonitoreo.agenteId, agentesMonitoreo.id))
      .leftJoin(personal, eq(fichasMonitoreo.personalId, personal.id))
      .where(eq(fichasMonitoreo.id, fichaId))
      .limit(1);

    if (!row) throw new NotFoundException('Ficha no encontrada.');

    const fotos = await this.db
      .select({
        fotoUrl: fichaFotos.fotoUrl,
        fotoNombre: fichaFotos.fotoNombre,
        orden: fichaFotos.orden,
      })
      .from(fichaFotos)
      .where(eq(fichaFotos.fichaId, fichaId))
      .orderBy(fichaFotos.orden, fichaFotos.createdAt);

    return { ...row, fotos };
  }

  private fmtFecha(v: unknown): string {
    const s = String(v ?? '').slice(0, 10);
    const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
    return m ? `${m[3]}/${m[2]}/${m[1]}` : s;
  }

  private hhmm(v: unknown): string {
    const s = String(v ?? '');
    return /^\d{2}:\d{2}/.test(s) ? s.slice(0, 5) : s;
  }

  /** "510" (minutos) -> "08:30", igual al formato de los 3 Excel reales. */
  private fmtDuracion(minutos: number | null): string {
    if (minutos == null || Number.isNaN(minutos)) return '';
    const h = Math.floor(minutos / 60);
    const m = Math.round(minutos % 60);
    return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
  }

  private calcularMinutos(horaInicio: string, horaFin: string): number | null {
    if (!/^\d{2}:\d{2}/.test(horaInicio) || !/^\d{2}:\d{2}/.test(horaFin)) return null;
    const [hi, mi] = horaInicio.slice(0, 5).split(':').map(Number);
    const [hf, mf] = horaFin.slice(0, 5).split(':').map(Number);
    const total = hf * 60 + mf - (hi * 60 + mi);
    return total > 0 ? total : null;
  }

  async generarExcel(fichaId: string): Promise<{ buffer: Buffer; nombreArchivo: string }> {
    const { wb, nombreBase } = await this.construirWorkbook(fichaId);
    const buffer = Buffer.from(await wb.xlsx.writeBuffer());
    return { buffer, nombreArchivo: `${nombreBase}.xlsx` };
  }

  async construirWorkbook(
    fichaId: string,
  ): Promise<{ wb: ExcelJS.Workbook; nombreBase: string; operaEquipo: boolean }> {
    const d = await this.obtenerDatos(fichaId);
    const f = d.ficha;
    const da = (f.datosAgente ?? {}) as Record<string, any>;

    const operaEquipo = !!String(da.numeroEquipo ?? '').trim();
    const layout = operaEquipo ? LAYOUT_EQUIPO : LAYOUT_SIN_EQUIPO;
    const c = layout.celdas;

    const wb = new ExcelJS.Workbook();
    await wb.xlsx.readFile(this.plantillaPath(layout.plantilla));
    const ws = wb.worksheets[layout.sheetIndex];

    const set = (addr: string | null, valor: unknown) => {
      if (!addr) return;
      if (valor === null || valor === undefined || valor === '') return;
      ws.getCell(addr).value = valor as ExcelJS.CellValue;
    };
    const num = (v: unknown): number | string => {
      if (v === null || v === undefined || v === '') return '';
      const n = Number(v);
      return Number.isNaN(n) ? String(v) : n;
    };

    const condiciones = (da.condicionesAmbientales ?? {}) as Record<string, unknown>;
    const protector = (da.protectorRespiratorio ?? {}) as Record<string, unknown>;

    // ── A. Datos del puesto y personal evaluado ────────────────────────────
    set(c.codigoCadena, f.codigoCadena);
    set(c.superintendencia, da.superintendencia);
    set(c.supervisor, da.supervisor);
    set(c.temperatura, condiciones.temperatura != null ? `${condiciones.temperatura} °C` : null);
    set(c.presion, condiciones.presion != null ? `${condiciones.presion} hPa` : null);
    set(c.humedad, condiciones.humedad != null ? `${condiciones.humedad} %` : null);
    set(c.clima, condiciones.clima);
    set(c.tipoProtector, protector.tipo);
    set(c.marcaModeloProtector, protector.marcaModelo);
    set(c.filtrosUsados, protector.filtrosUsados);
    set(c.puestoSap, f.puestoEvaluado);
    set(c.numeroEquipo, da.numeroEquipo);
    set(c.seg, da.seg);
    set(c.nombreColaborador, f.nombreEvaluado);
    set(c.nRegistro, d.codSap);
    set(c.fecha, this.fmtFecha(f.fechaCampo));
    set(c.jornadaLaboral, da.jornadaLaboral);
    set(c.regimen, da.regimen);

    // ── B. Información técnica ──────────────────────────────────────────────
    set(c.bombaModelo, da.bombaModelo);
    set(c.numeroSerieBomba, da.numeroSerieBomba);
    set(c.calibrador, da.calibrador);
    const pre = num(da.precalibracion);
    const post = num(da.postcalibracion);
    set(c.precalibracion, pre);
    set(c.postcalibracion, post);
    if (typeof pre === 'number' && typeof post === 'number') {
      set(c.promedioCalibracion, Math.round(((pre + post) / 2) * 10000) / 10000);
    }
    set(c.metodologiaMuestreo, da.metodologiaMuestreo);
    set(c.medioMuestreo, da.medioMuestreo);
    set(c.ciclon, da.ciclon);
    set(c.flujoEvaluacion, num(da.flujoEvaluacion));
    set(c.leo, da.leo);
    set(c.periodoEvaluacion, da.periodoEvaluacion);
    set(c.estatusOperacion, da.estatusOperacion);
    set(c.estrategiaMuestreo, da.estrategiaMuestreo);

    // ── C. Resultados de evaluación ─────────────────────────────────────────
    const muestreo: any[] = Array.isArray(da.muestreo) ? da.muestreo : [];
    const primera = muestreo[0];
    if (primera) {
      set(c.horaInicio, this.hhmm(primera.horaInicio));
      set(c.horaFin, this.hhmm(primera.horaFin));
      const minutos =
        typeof primera.tiempoTotalMin === 'number'
          ? primera.tiempoTotalMin
          : this.calcularMinutos(primera.horaInicio, primera.horaFin);
      set(c.tiempoTotalTexto, this.fmtDuracion(minutos));
      set(c.tiempoTotalMinCassette, minutos);
      set(c.codigoFiltro, primera.codigoFiltro);
      set(c.descripcionActividades, primera.descripcionActividades);
      set(c.observaciones, primera.observaciones);
    }
    set(c.fuentesExposicion, da.fuentesExposicion);

    ws.getCell(c.tituloEstadoEquipo).value = operaEquipo
      ? 'ESTADO DEL EQUIPO LINEA AMARILLA O PESADO'
      : 'VERIFICACIÓN DE CONTROLES IMPLEMENTADOS';

    const estados: any[] = Array.isArray(da.estadoEquipo) ? da.estadoEquipo : [];
    c.estadoEquipoFilas.forEach((fila, i) => {
      const e = estados[i];
      if (!e) return;
      set(fila.campo, e.campo);
      if (e.bueno) set(fila.bueno, 'X');
      if (e.deficiente) set(fila.deficiente, 'X');
      set(fila.detalles, e.detalles);
    });
    set(c.otros, da.otrosEquipo);
    set(c.comentariosAdicionales, da.comentariosAdicionales);
    set(c.zonasTrabajo, da.zonasTrabajo);

    set(c.tiempoTotalMin, num(da.tiempoTotalMin));
    set(c.volumenAire, num(da.volumenAire));
    set(c.actividadMayorInfluencia, da.actividadMayorInfluencia);
    set(c.fuenteExposicionAsociada, da.fuenteExposicionAsociada);
    const consideraciones: string[] = Array.isArray(da.consideracionesAdicionales) ? da.consideracionesAdicionales : [];
    c.consideraciones.forEach((addr, i) => set(addr, consideraciones[i]));

    // ── D. Responsables ─────────────────────────────────────────────────────
    set(c.responsableEvaluacion, da.responsableEvaluacion);
    set(c.supervisorResponsable, da.supervisorResponsable);
    set(c.responsableRevision, da.responsableRevision);

    // ── Imágenes ─────────────────────────────────────────────────────────────
    this.insertarImagenes(wb, ws, layout, d.fotos);

    const nombreBase = (f.codigoCadena || `polvo-${fichaId}`).replace(/[\\/:*?"<>|]/g, '_');
    return { wb, nombreBase, operaEquipo };
  }

  private insertarImagenes(
    wb: ExcelJS.Workbook,
    ws: ExcelJS.Worksheet,
    layout: LayoutPolvo,
    fotos: { fotoUrl: string; fotoNombre: string | null; orden: number | null }[],
  ) {
    const agregar = (ruta: string, ancla: Ancla) => {
      const abs = optionalUploadPath(ruta);
      if (!existsSync(abs)) {
        this.logger.warn(`Foto no disponible en almacenamiento: ${ruta}`);
        return false;
      }
      const ext = abs.toLowerCase().endsWith('.png') ? 'png' : 'jpeg';
      const imageId = wb.addImage({ buffer: readFileSync(abs) as any, extension: ext });
      ws.addImage(imageId, anclaNativa(ws, ancla) as any);
      return true;
    };
    const set = (addr: string, valor: unknown) => {
      if (valor === null || valor === undefined || valor === '') return;
      ws.getCell(addr).value = valor as ExcelJS.CellValue;
    };

    const usadas = new Set<number>();

    // Registro fotográfico de la sección A: el formato admite una o dos fotos
    // del puesto. Con una sola ocupa todo el recuadro; con las dos, se reparten
    // en mitades. Se decide por cuántas trae la ficha, no por el layout.
    const indicesPuesto: number[] = [];
    for (const nombre of ['Fotografía 1', 'Fotografía 2']) {
      const idx = fotos.findIndex(
        (ft, i) => !indicesPuesto.includes(i) && ft.fotoNombre === nombre,
      );
      if (idx >= 0) indicesPuesto.push(idx);
    }
    const anclasPuesto: Ancla[] =
      indicesPuesto.length >= 2
        ? layout.imagenes.registroFotografico.dos
        : [layout.imagenes.registroFotografico.una];
    indicesPuesto.forEach((idx, i) => {
      const ancla = anclasPuesto[i];
      if (ancla && agregar(fotos[idx].fotoUrl, ancla)) usadas.add(idx);
    });

    const nombresFijos: [string, Ancla][] = [
      ['Foto de precalibración', layout.imagenes.precalibracion],
      ['Foto de postcalibración', layout.imagenes.postcalibracion],
    ];
    for (const [nombre, ancla] of nombresFijos) {
      const idx = fotos.findIndex((ft, i) => !usadas.has(i) && ft.fotoNombre === nombre);
      if (idx >= 0 && agregar(fotos[idx].fotoUrl, ancla)) usadas.add(idx);
    }

    const restantes = fotos.filter((_, i) => !usadas.has(i));
    layout.imagenes.ambiente.forEach((ancla, i) => {
      const ft = restantes[i];
      if (!ft) return;
      if (agregar(ft.fotoUrl, ancla) && ancla.leyenda) set(ancla.leyenda, ft.fotoNombre ?? '');
    });
    if (restantes.length > layout.imagenes.ambiente.length) {
      const sobran = restantes.slice(layout.imagenes.ambiente.length).map((f) => f.fotoNombre ?? '(sin nombre)');
      this.logger.warn(
        `La ficha tiene ${restantes.length} fotos de ambiente y el formato solo admite ` +
          `${layout.imagenes.ambiente.length}. No se exportaron: ${sobran.join(', ')}`,
      );
    }
  }
}
