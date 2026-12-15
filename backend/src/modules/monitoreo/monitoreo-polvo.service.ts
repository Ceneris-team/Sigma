import { prepararCalculosFicha } from './calculos-ficha.util';
import {
  BadRequestException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { eq } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '../../db/schema';
import { fichasMonitoreo, historialFicha } from '../../db/schema/monitoreo';
import { agentesMonitoreo, programas, proyectos } from '../../db/schema/proyectos';
import { DB } from '../../db/tokens';
import { GuardarFichaPolvoDto } from './dto/guardar-ficha-polvo.dto';
import { validarTrabajadorEvaluadoSiPresente } from './monitoreo-validacion-trabajador.util';
import { CadenasCustodiaService } from '../cadenas-custodia/cadenas-custodia.service';
import { CodigosFichaService } from './codigos-ficha.service';
import { prefijoCadenaPorAgente } from './prefijo-cadena.util';
import { resolverSuperintendencia } from './superintendencia-sap.util';
import { construirSnapshotVersion } from './snapshot-version.util';
import { proyectoUsaPlantillaExcel } from '../../common/preset-programa';

/**
 * Agentes de plantilla Excel cuya cadena puede emitirse **sin colaborador**, como
 * monitoreo de punto/área. Confirmado por el cliente para Metales Pesados y
 * verificado contra su Excel emitido real
 * (`23.04_MT.A-01_C1 Produccion Segura_Patio Concentrado C1_01.xlsx`), donde
 * NOMBRE DEL COLABORADOR, N° REGISTRO y RÉGIMEN dicen "No aplica" y la columna
 * de resultados se titula "Descripción del área".
 *
 * Iluminación y Sonometría son igual de área/punto (no piden colaborador en
 * pantalla) y sus formatos oficiales tampoco tienen celda de DNI/nombre —
 * verificado contra Excel real emitido de cada uno (`14.05_IL-01_...xlsx` y
 * `28.01_SON-01_...xlsx`): ambos solo traen ÁREA/UBICACIÓN y "Responsable de
 * la Evaluación (Monitorista)" al pie, nunca un colaborador evaluado. Sin
 * Sonometría en este set, "Generar reporte" fallaba siempre con "DNI y
 * nombre del colaborador son obligatorios" (reportado por el cliente
 * 2026-08-19) — la pantalla de Sonometría nunca tuvo ese campo para empezar.
 *
 * Este DTO/servicio lo comparten siete agentes: la excepción se limita a los
 * de este set para no aflojar la validación de Polvo/Arsénico/Plomo/
 * H. Metálicos/Neblina Ácida, que sí son siempre de exposición personal.
 */
const AGENTES_CV_CADENA_DE_AREA = new Set(['Metales Pesados', 'Iluminación', 'Sonometría']);

/**
 * Subconjunto de `AGENTES_CV_CADENA_DE_AREA` cuyo código de cadena repite el
 * correlativo del día como 5º segmento (`..._{área}_{correlativo}`) — ver el
 * comentario de `CodigosFichaService.generarCodigoCadenaPorDia` para la
 * tabla comparativa contra los 3 Excel reales. Solo Metales Pesados lo hace;
 * Iluminación y Sonometría terminan en el área (4 segmentos), sin repetir.
 */
const AGENTES_CV_AREA_CON_CORRELATIVO_FINAL = new Set(['Metales Pesados']);

/** Ficha de Polvo Respirable y Sílice de plantilla Excel: reutiliza la tabla
 * genérica fichasMonitoreo (igual que Dosimetría y Vibración de plantilla Excel),
 * sin exigir un equipo registrado por FK — la bomba/calibrador se declaran
 * como texto libre dentro de datosAgente. */
@Injectable()
export class MonitoreoPolvoService {
  constructor(
    @Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>,
    private readonly cadenasService: CadenasCustodiaService,
    private readonly codigosFichaService: CodigosFichaService,
  ) {}

  private async obtenerNombreAgente(agenteId: string): Promise<string> {
    const [agente] = await this.db
      .select({ nombre: agentesMonitoreo.nombre })
      .from(agentesMonitoreo)
      .where(eq(agentesMonitoreo.id, agenteId))
      .limit(1);
    if (!agente) throw new NotFoundException('Agente de higiene no encontrado');
    return agente.nombre;
  }

  async generarCodigoCadena(
    proyectoId: string,
    agenteId: string,
    datosCadena?: {
      superintendencia?: string | null;
      seg?: string | null;
      puestoTrabajo?: string | null;
      personalId?: string | null;
      fechaCampo?: string | null;
    },
  ): Promise<{ codigoCadena: string }> {
    const nombreAgente = await this.obtenerNombreAgente(agenteId);

    const usaPlantillaExcel = await proyectoUsaPlantillaExcel(this.db, proyectoId);

    if (usaPlantillaExcel) {
      const codigoCadena = await this.codigosFichaService.generarCodigoCadenaPorDia(
        proyectoId,
        agenteId,
        prefijoCadenaPorAgente(nombreAgente),
        {
          ...datosCadena,
          admiteCadenaDeArea: AGENTES_CV_CADENA_DE_AREA.has(nombreAgente),
          repetirCorrelativoFinal: AGENTES_CV_AREA_CON_CORRELATIVO_FINAL.has(nombreAgente),
        },
      );
      return { codigoCadena };
    }

    const codigoCadena = await this.codigosFichaService.generarCodigo(
      proyectoId,
      agenteId,
      nombreAgente,
    );
    return { codigoCadena };
  }

  /**
   * `hora_inicio`/`hora_fin` son NOT NULL **y** la tabla tiene un CHECK
   * `hora_fin > hora_inicio`, pero un borrador puede llegar sin ninguna de las
   * dos: el monitorista abre la ficha al empezar el turno, cuando todavía no
   * cerró ningún cassette (ver el `ValidateIf` de `GuardarFichaPolvoDto`).
   *
   * Cuando falta alguna se guarda el par marcador `00:00`–`00:01`, que cumple
   * el CHECK. No se pierde nada: las horas reales de cada cassette viven en
   * `datosAgente.resultadosEvaluacion.muestreo` (que es de donde las relee la
   * pantalla al reabrir el borrador), y "Guardar y generar reporte" exige las
   * de verdad antes de dejar avanzar la ficha.
   *
   * ⚠ No basta con `|| '00:00'` en las dos: `00:00 > 00:00` es falso y el
   * insert revienta con un 500 de constraint (`fichas_monitoreo_check`).
   */
  private horasParaGuardar(
    horaInicio?: string,
    horaFin?: string,
  ): { horaInicio: string; horaFin: string } {
    if (horaInicio && horaFin) return { horaInicio, horaFin };
    return { horaInicio: '00:00', horaFin: '00:01' };
  }

  private validarHoras(horaInicio: string, horaFin: string) {
    if (horaFin <= horaInicio) {
      throw new BadRequestException(
        'La hora de fin debe ser posterior a la de inicio.',
      );
    }
  }

  /**
   * `nombreAgente` decide dos excepciones, ambas solo para los agentes de
   * `AGENTES_CV_CADENA_DE_AREA` (hoy, Metales Pesados):
   *
   * 1. **Cadena de área**: sin `personalId` ni DNI/SAP no se exige colaborador
   *    — es un monitoreo de punto, el formato oficial pone "No aplica" ahí.
   *    Si el monitorista sí eligió colaborador, se le exige completo, igual que
   *    a los otros cinco agentes que comparten este servicio.
   * 2. **Sin valor de concentración**: el formato de este agente **no tiene
   *    celda de resultado** (los metales los devuelve el laboratorio días
   *    después), así que exigir TWA/máx. hacía imposible generar la cadena —
   *    su pantalla ni siquiera manda esos campos.
   */
  private validarGenerar(dto: GuardarFichaPolvoDto, nombreAgente: string) {
    this.validarHoras(dto.horaInicio, dto.horaFin);

    const admiteArea = AGENTES_CV_CADENA_DE_AREA.has(nombreAgente);
    const sinColaborador = !dto.personalId && !dto.dniEvaluado?.trim();

    if (!(admiteArea && sinColaborador)) {
      if (!dto.dniEvaluado?.trim() || !dto.nombreEvaluado?.trim()) {
        throw new BadRequestException(
          'DNI y nombre del colaborador son obligatorios para generar la cadena.',
        );
      }
    }
    if (!admiteArea && dto.valorTwa == null && dto.valorMax == null) {
      throw new BadRequestException(
        'Ingrese al menos un valor de concentración (TWA o máx.) para generar el reporte.',
      );
    }
  }

  async guardar(dto: GuardarFichaPolvoDto, usuarioId?: string | null) {
    await validarTrabajadorEvaluadoSiPresente(this.db, {
      proyectoId: dto.proyectoId,
      personalId: dto.personalId,
      dniEvaluado: dto.dniEvaluado,
      fechaCampo: dto.fechaCampo,
    });

    const esEdicionRevision = dto.accion === 'editar_revision';
    const estricto = dto.accion === 'generar';
    // El monitorista de campo entrega su ~70% con "Pasar a revisión" (sin la
    // validación estricta de "generar"): la ficha pasa de 'borrador' (privada,
    // solo él la ve) a 'pendiente_oficina' (cola compartida en "Por completar").
    const pasandoARevision = dto.accion === 'pasar_revision';
    if (estricto) {
      this.validarGenerar(dto, await this.obtenerNombreAgente(dto.agenteId));
    } else if (dto.horaInicio && dto.horaFin) {
      this.validarHoras(dto.horaInicio, dto.horaFin);
    }

    // El código de cadena nunca se toma del DTO — ver el comentario largo en
    // el mismo punto de monitoreo-dosimetria.service.ts (un cliente con
    // estado obsoleto podría pisar el código real con uno inválido). Si la
    // ficha ya existe, se reutiliza el código que ya tiene en BD.
    let codigoCadenaExistente: string | null = null;
    let datosAgenteCampoExistente: unknown = null;
    if (dto.fichaId) {
      const [fila] = await this.db
        .select({
          codigoCadena: fichasMonitoreo.codigoCadena,
          datosAgenteCampo: fichasMonitoreo.datosAgenteCampo,
        })
        .from(fichasMonitoreo)
        .where(eq(fichasMonitoreo.id, dto.fichaId))
        .limit(1);
      if (!fila) throw new NotFoundException('Ficha no encontrada');
      codigoCadenaExistente = fila.codigoCadena;
      datosAgenteCampoExistente = fila.datosAgenteCampo;
    }
    // Red de seguridad para lo capturado sin conexión: si el navegador salió a
    // campo con una copia del roster anterior al autocompletado, la
    // superintendencia llega vacía y aquí se deduce desde el colaborador. Se
    // resuelve ANTES del código de cadena porque ese código la lleva dentro
    // como tercer segmento.
    const superintendenciaSap = await resolverSuperintendencia(
      this.db,
      dto.personalId,
      dto.datosAgente?.['superintendencia'],
    );

    const codigoCadena =
      codigoCadenaExistente?.trim() ||
      (
        await this.generarCodigoCadena(dto.proyectoId, dto.agenteId, {
          superintendencia: superintendenciaSap,
          // El 4º segmento del código es el SEG de la sección A, no el puesto
          // SAP (ver la tabla de evidencia en CodigosFichaService). El puesto
          // queda de respaldo para fichas viejas sin `seg` en datosAgente.
          seg:
            typeof dto.datosAgente?.['seg'] === 'string'
              ? (dto.datosAgente['seg'] as string)
              : null,
          puestoTrabajo: dto.puestoEvaluado ?? null,
          personalId: dto.personalId ?? null,
          fechaCampo: dto.fechaCampo,
        })
      ).codigoCadena;

    // Independiente de si `generarCodigoCadena` se llegó a invocar arriba (se
    // salta cuando la ficha ya trae código propio): hace falta saber si el
    // proyecto usa plantilla Excel para decidir más abajo si corresponde generar
    // la cadena de custodia de San Martín.
    const usaPlantillaExcel = await proyectoUsaPlantillaExcel(this.db, dto.proyectoId);

    // Se persiste la deducida: sin esto, una ficha sincronizada desde campo
    // saldría con SUPERINTENDENCIA en blanco en el PDF y el Excel.
    const datosCapturados = {
      ...dto.datosAgente,
      ...(superintendenciaSap ? { superintendencia: superintendenciaSap } : {}),
    };
    const { datosAgente, agenteVersionId } = await prepararCalculosFicha(
      this.db,
      {
        fichaId: dto.fichaId,
        agenteId: dto.agenteId,
        proyectoId: dto.proyectoId,
        datosAgente: datosCapturados,
      },
    );

    const lmpFromDatos = datosAgente['lmp'] ?? datosAgente['leo'];
    const limiteNum =
      dto.limitePermisible ??
      (typeof lmpFromDatos === 'number'
        ? lmpFromDatos
        : typeof lmpFromDatos === 'string'
          ? Number(lmpFromDatos)
          : undefined);

    let superaLimite = dto.superaLimite ?? false;
    const valorRef = dto.valorTwa ?? dto.valorMax;
    if (
      limiteNum != null &&
      !Number.isNaN(limiteNum) &&
      valorRef != null &&
      valorRef > limiteNum
    ) {
      superaLimite = true;
    }

    const estado: 'completa' | 'pendiente_oficina' | 'borrador' = estricto
      ? 'completa'
      : pasandoARevision
        ? 'pendiente_oficina'
        : 'borrador';
    // Se congela la primera vez que la cadena sale de 'borrador' (al pasarla a
    // revisión, o si alguien la genera de un tirón sin pasar por ese paso).
    // Una vez fijada, nunca se vuelve a tocar — es "lo que dejó campo".
    const primeraSalidaDeBorrador = (pasandoARevision || estricto) && !datosAgenteCampoExistente;
    const valoresFila = {
      // En edición de revisión el estado NO se toca: la ficha sigue donde estaba
      // (completa/observado/aprobada) y solo cambian los datos corregidos.
      ...(esEdicionRevision ? {} : { estado }),
      proyectoId: dto.proyectoId,
      personalId: dto.personalId ?? null,
      vinculacionTipo: 'trabajador' as const,
      datosAgente,
      agenteVersionId,
      equipoId: null,
      agenteId: dto.agenteId,
      fechaCampo: dto.fechaCampo,
      ...this.horasParaGuardar(dto.horaInicio, dto.horaFin),
      dniEvaluado: dto.dniEvaluado ?? null,
      nombreEvaluado: (dto.nombreEvaluado ?? '').trim() || null,
      puestoEvaluado: dto.puestoEvaluado ?? null,
      areaEvaluado: dto.areaEvaluado ?? null,
      valorMin: dto.valorMin?.toString() ?? null,
      valorMax: dto.valorMax?.toString() ?? null,
      valorPico: dto.valorPico?.toString() ?? null,
      valorTwa: dto.valorTwa?.toString() ?? null,
      unidad: 'mg/m3',
      limitePermisible:
        limiteNum != null && !Number.isNaN(limiteNum)
          ? String(limiteNum)
          : null,
      superaLimite,
      notasCampo: dto.notasCampo ?? null,
      codigoCadena,
      updatedAt: new Date().toISOString(),
    };
    // El snapshot de cada etapa lleva `datosAgente` MÁS las columnas de fila
    // que el formulario también rehidrata (fecha, horas, colaborador,
    // Min/Máx/Pico/TWA, notas). Sin ellas, "Versión de campo" mostraba en vivo
    // lo que oficina escribió después. Ver `snapshot-version-cv.util.ts`.
    const snapshotVersion = construirSnapshotVersion(datosAgente, valoresFila);
    const valores = {
      ...valoresFila,
      // Snapshot de "versión oficina": se congela cada vez que la cadena pasa
      // por "Generar reporte", sin importar si ediciones de revisión
      // posteriores del gabinete cambian datosAgente después.
      ...(estricto
        ? {
            datosAgenteOficina: snapshotVersion,
            completadoPor: usuarioId ?? null,
            fechaCompletado: new Date().toISOString(),
          }
        : {}),
      // Snapshot de "versión campo" (ver primeraSalidaDeBorrador arriba).
      ...(primeraSalidaDeBorrador ? { datosAgenteCampo: snapshotVersion } : {}),
    };

    let fichaId = dto.fichaId;
    let cadenaCustodiaIdExistente: string | null = null;
    let estadoFinal: string = estado;
    if (fichaId) {
      const [existente] = await this.db
        .select({
          id: fichasMonitoreo.id,
          cadenaCustodiaId: fichasMonitoreo.cadenaCustodiaId,
          estado: fichasMonitoreo.estado,
        })
        .from(fichasMonitoreo)
        .where(eq(fichasMonitoreo.id, fichaId))
        .limit(1);
      if (!existente) throw new NotFoundException('Ficha no encontrada');
      cadenaCustodiaIdExistente = existente.cadenaCustodiaId;
      // Un "Guardar borrador" sobre una ficha que ya avanzó de estado (completa,
      // observado, aprobada...) no debe retrocederla en silencio y sacarla de la
      // bandeja de revisión: solo "Guardar y generar reporte" (estricto) vuelve a
      // promoverla.
      const conservarEstadoActual =
        esEdicionRevision || (!estricto && existente.estado !== 'borrador');
      if (conservarEstadoActual) estadoFinal = existente.estado;
      const { estado: _estadoIgnorado, ...valoresSinEstado } = valores;
      await this.db
        .update(fichasMonitoreo)
        .set(conservarEstadoActual ? valoresSinEstado : valores)
        .where(eq(fichasMonitoreo.id, fichaId));
      if (esEdicionRevision) {
        await this.db.insert(historialFicha).values({
          fichaId,
          accion: 'editada',
          usuarioId: usuarioId ?? null,
          comentario: dto.comentarioEdicion?.trim() || null,
        });
      }
    } else {
      const [nueva] = await this.db
        .insert(fichasMonitoreo)
        .values({
          ...valores,
          creadoPor: usuarioId ?? null,
          pendienteOffline: false,
        })
        .returning({ id: fichasMonitoreo.id });
      fichaId = nueva.id;
    }

    // `cadenasCustodia` (con su propio PDF "ficha de campo") es exclusivo de
    // San Martín — Cerro Verde exporta con `PolvoExportService`/`PolvoPdfExportService`
    // a partir de `codigoCadena`, sin usar esta tabla en absoluto. Generarla para CV
    // no solo era trabajo desperdiciado: `CadenasCustodiaService.generarDesdeFicha`
    // usa `pdfService.generar()` (el motor de SM) para cualquier agente que no sea
    // Dosimetría, que revienta con el shape de datos de CV y tumbaba TODA la
    // respuesta de "Guardar y generar reporte" — el monitorista veía un error aunque
    // la ficha ya hubiera quedado `completa` en BD (verificado: quedaba huérfana,
    // visible para gabinete solo si sabía buscarla a mano, con `cadenas_custodia`
    // sin PDF).
    let cadena: Awaited<
      ReturnType<CadenasCustodiaService['generarDesdeFicha']>
    > | null = null;
    if (!usaPlantillaExcel) {
      if (fichaId && cadenaCustodiaIdExistente) {
        await this.cadenasService.regenerarPdfDesdeFicha(fichaId);
        cadena = await this.cadenasService.obtener(cadenaCustodiaIdExistente);
      } else if (estricto && fichaId) {
        cadena = await this.cadenasService.generarDesdeFicha(
          fichaId,
          usuarioId ?? '',
        );
        await this.db
          .update(fichasMonitoreo)
          .set({
            cadenaCustodiaId: cadena.id,
            updatedAt: new Date().toISOString(),
          })
          .where(eq(fichasMonitoreo.id, fichaId));
      }
    }

    return {
      fichaId,
      codigoCadena,
      estado: estadoFinal,
      cadena,
      siguientePaso: estricto
        ? 'firmas'
        : esEdicionRevision
          ? 'revision'
          : pasandoARevision
            ? 'pendiente_oficina'
            : 'borrador',
    };
  }
}
