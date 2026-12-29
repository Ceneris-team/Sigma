import { programaActual } from '../../common/programa-contexto';
import {
  firmaPredefinidaPropia,
  imagenDeFicha,
} from '../upload/propiedad-upload';
import { IdentidadService } from '../identidad/identidad.service';
import {
  nombreAgenteDeFicha,
  nombreAgenteDeCadena,
} from '../agentes/definicion-ficha.sql';
import { conservarDefinicionEnArchivo } from '../monitoreo/version-agente-export.service';
import {
  Injectable,
  Inject,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { PlantillasEntregablesService } from '../plantillas-entregables/plantillas-entregables.service';
import {
  EntregablePdfService,
  datosCadena,
} from '../plantillas-entregables/entregable-pdf.service';
import { eq, and, asc, desc, sql, inArray, isNull } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as fs from 'fs/promises';
import { parsearArchivoEquipo } from '../monitoreo/equipo-data.parser';
import { generarGraficaExposicionSvg } from '../monitoreo/grafica-exposicion.util';
import * as path from 'path';
import * as schema from '../../db/schema';
import {
  cadenasCustodia,
  cadenaCustodiaItems,
  fichaArchivosEquipo,
  fichaFirmas,
  fichaFotos,
  fichasMonitoreo,
} from '../../db/schema/monitoreo';
import {
  clientes,
  proyectos,
  agentesMonitoreo,
  sedesMineras,
  programas,
} from '../../db/schema/proyectos';
import { equipos } from '../../db/schema/equipos';
import { personal, usuarios } from '../../db/schema/auth';
import { DB } from '../../db/tokens';
import { proyectoDelPrograma } from '../../common/programa-contexto';
import { optionalUploadPath, uploadPath } from '../../common/upload-path';
import { comoPlataforma } from '../../db/contexto-rls';
import {
  crearEnlaceVerificacion,
  incluirVerificacion,
  sha256,
} from './integridad-pdf';
import {
  CadenasCustodiaPdfService,
  type AgentesQuimicosFichaPdfData,
  type HumosMetalicosFichaPdfData,
  type GasesFichaPdfData,
  type BiologicosFichaPdfData,
  type BiologicosAireFichaPdfData,
  type EstresTermicoCalorFichaPdfData,
  type EstresTermicoFrioFichaPdfData,
  type DisergonomicosFichaPdfData,
  type UsoPantallasFichaPdfData,
  type FilaFactorDisergonomicoPdf,
  type PsicosocialFichaPdfData,
  type IluminacionFichaPdfData,
  type RadiacionUvFichaPdfData,
  type FilaResultadoIluminacionPdf,
  type FilaPuestoIluminacionPdf,
  type FilaTipoLuminariaPdf,
  type MedidaTermicaPdf,
  type ZonaMedicionesTermicasPdf,
  type ActividadEtPdf,
  type FilaMuestraBiologicosPdf,
  type FilaMuestraBiologicosAirePdf,
  type FilaAgenteGasesPdf,
  type TareaHumosMetalicosPdf,
  type DosimetriaFichaPdfData,
  type FlujoCalibracionPdf,
  type TareaMonitoreoPdf,
  type TareaQuimicoPdf,
  type SonometriaFichaPdfData,
  type FilaEvaluacionSonometriaPdf,
  type FilaFuenteSonometriaPdf,
  type VibracionManoBrazoFichaPdfData,
  type FilaTareaVibracionPdf,
  type FilaResultadoVibracionPdf,
  type EquipoVibracionPdf,
  type VibracionCuerpoCompletoFichaPdfData,
  type ResultadosCuerpoCompletoPdf,
  type EvidenciaVisualFotoPdf,
  type EppCatalogoItemPdf,
} from './cadenas-custodia-pdf.service';
import {
  FORMATO_CODIGO_VIGENTE,
  codigoInformePorAgente,
  numeroAgente,
  numeroProyectoDeCodigo,
  subtipoCodigoFicha,
} from './codigo-informe.constants';
import { plantillaFichaCampoPorAgente } from './ficha-campo-agentes.constants';
import { CodigosFichaService } from '../monitoreo/codigos-ficha.service';
import {
  FACTORES_DISERGONOMICOS,
  type RespuestaFactorDisergonomico,
} from '../monitoreo/disergonomicos-factores.constants';
import {
  APARTADO_1,
  APARTADO_2,
  APARTADO_3,
  APARTADO_4,
  APARTADO_5_DOMESTICO,
  APARTADO_6,
  type EscalaFrecuencia,
  type EscalaPreocupacion,
  type OpcionTrabajoDomestico,
} from '../monitoreo/psicosocial-cuestionario.constants';
import { TIPOS_LUMINARIA } from '../monitoreo/iluminacion.constants';
import { proyectoUsaPlantillaExcel } from '../../common/preset-programa';

const UPLOAD_DIR = path.resolve(process.cwd(), 'uploads', 'cadenas-custodia');

export interface GenerarCadenaCustodiaParams {
  proyectoId: string;
  agenteId: string;
  periodoInicio: string;
  periodoFin: string;
  usuarioId: string;
}

@Injectable()
export class CadenasCustodiaService {
  constructor(
    private readonly identidad: IdentidadService,
    @Inject(DB) private readonly db: PostgresJsDatabase<typeof schema>,
    private readonly pdfService: CadenasCustodiaPdfService,
    private readonly codigosFichaService: CodigosFichaService,
    private readonly plantillas: PlantillasEntregablesService,
    private readonly entregablePdf: EntregablePdfService,
  ) {}

  /**
   * Lee `datos.epp.labels` (guardado por el formulario) y arma las filas del catálogo
   * EPP para el PDF, sin que el backend necesite conocer el catálogo del frontend.
   */
  private _eppCatalogoDesdeDatos(
    datos: Record<string, unknown>,
    grupos: Array<{ grupo: string; titulo: string }>,
  ): EppCatalogoItemPdf[] {
    const epp = (datos['epp'] ?? {}) as { labels?: Record<string, string> };
    const labels = epp.labels ?? {};
    return grupos.map(({ grupo, titulo }) => ({
      titulo,
      label: labels[grupo],
    }));
  }

  private async _obtenerOGenerarCodigo(
    fichaId: string,
    codigoCadenaExistente: string | null,
    proyectoId: string,
    agenteId: string,
    subtipo = '',
  ): Promise<string> {
    const existente = codigoCadenaExistente?.trim();
    if (existente && FORMATO_CODIGO_VIGENTE.test(existente)) return existente;

    const [agente] = await this.db
      .select({ nombre: agentesMonitoreo.nombre })
      .from(agentesMonitoreo)
      .where(eq(agentesMonitoreo.id, agenteId))
      .limit(1);

    // Con código heredado de un formato antiguo (`SM-DOS-0020-2026`,
    // `DOS-SM-0020`…) se recalcula por POSICIÓN dentro del grupo en vez de usar
    // el contador atómico: así la ficha conserva el lugar que le corresponde y
    // exportar dos veces devuelve siempre el mismo código. El contador solo se
    // consume para fichas nuevas, donde sí hace falta protección ante carreras.
    const porPosicion = existente
      ? await this._codigoPorPosicion(
          fichaId,
          proyectoId,
          agenteId,
          agente?.nombre ?? '',
          subtipo,
        )
      : null;
    const codigo =
      porPosicion ??
      (await this.codigosFichaService.generarCodigo(
        proyectoId,
        agenteId,
        agente?.nombre ?? '',
        subtipo,
      ));

    await this.db
      .update(fichasMonitoreo)
      .set({ codigoCadena: codigo })
      .where(eq(fichasMonitoreo.id, fichaId));

    return codigo;
  }

  /**
   * Código de evaluación derivado de la posición de la ficha dentro de su grupo
   * (proyecto + agente + subtipo), ordenando por fecha de creación. Misma regla
   * que `regenerarFichasCampoPorAgente`, de modo que ambos caminos coinciden.
   * Devuelve `null` si otra ficha del grupo ya tiene ese código.
   */
  private async _codigoPorPosicion(
    fichaId: string,
    proyectoId: string,
    agenteId: string,
    agenteNombre: string,
    subtipo: string,
  ): Promise<string | null> {
    const hermanas = await this.db
      .select({
        id: fichasMonitoreo.id,
        fechaCampo: fichasMonitoreo.fechaCampo,
        datosAgente: fichasMonitoreo.datosAgente,
        codigoCadena: fichasMonitoreo.codigoCadena,
      })
      .from(fichasMonitoreo)
      .where(
        and(
          eq(fichasMonitoreo.proyectoId, proyectoId),
          eq(fichasMonitoreo.agenteId, agenteId),
        ),
      )
      .orderBy(asc(fichasMonitoreo.createdAt), asc(fichasMonitoreo.id));

    const grupo = hermanas.filter(
      (f) => subtipoCodigoFicha(agenteNombre, f.datosAgente) === subtipo,
    );
    const indice = grupo.findIndex((f) => f.id === fichaId);
    const posicion = indice >= 0 ? indice + 1 : grupo.length + 1;

    const numProy = await this.codigosFichaService.numeroProyecto(proyectoId);
    const numAgente = numeroAgente(agenteNombre);
    const yy = (
      String(grupo[indice]?.fechaCampo ?? '').slice(0, 4) ||
      String(new Date().getFullYear())
    ).slice(-2);
    const correlativo = String(posicion).padStart(3, '0');

    const codigo = subtipo
      ? `GLO.SM.${numProy}-${numAgente}-${yy}-${subtipo}-${correlativo}`
      : `GLO.SM.${numProy}-${numAgente}-${yy}-${correlativo}`;
    await this.codigosFichaService.asegurarContador(
      proyectoId,
      agenteId,
      subtipo,
      posicion,
    );
    return hermanas.some((f) => f.id !== fichaId && f.codigoCadena === codigo)
      ? null
      : codigo;
  }

  private async _generarCodigo(
    proyectoCodigo: string | null,
    agenteId: string,
  ): Promise<string> {
    const prefijo = `CC-${proyectoCodigo ?? 'SM'}-`;
    const existentes = await this.db
      .select({ codigo: cadenasCustodia.codigo })
      .from(cadenasCustodia);
    const nums = existentes
      .map((c) => c.codigo)
      .filter((c) => c.startsWith(prefijo))
      .map((c) => parseInt(c.replace(prefijo, ''), 10))
      .filter((n) => !isNaN(n));
    const siguiente = nums.length > 0 ? Math.max(...nums) + 1 : 1;
    return `${prefijo}${String(siguiente).padStart(4, '0')}`;
  }

  async listarPorProyecto(proyectoId: string) {
    return this.db
      .select({
        id: cadenasCustodia.id,
        codigo: cadenasCustodia.codigo,
        proyectoId: cadenasCustodia.proyectoId,
        agenteId: cadenasCustodia.agenteId,
        sedeId: cadenasCustodia.sedeId,
        periodoInicio: cadenasCustodia.periodoInicio,
        periodoFin: cadenasCustodia.periodoFin,
        totalFichas: cadenasCustodia.totalFichas,
        totalMuestras: cadenasCustodia.totalMuestras,
        estado: cadenasCustodia.estado,
        archivoPdfUrl: cadenasCustodia.archivoPdfUrl,
        archivoPdfNombre: cadenasCustodia.archivoPdfNombre,
        generadoEn: cadenasCustodia.generadoEn,
        firmadoEn: cadenasCustodia.firmadoEn,
        verificable: sql<boolean>`${cadenasCustodia.hashTokenVerificacion} IS NOT NULL AND ${cadenasCustodia.estado} = 'firmada'`,
        agenteNombre: nombreAgenteDeCadena,
      })
      .from(cadenasCustodia)
      .leftJoin(
        agentesMonitoreo,
        eq(cadenasCustodia.agenteId, agentesMonitoreo.id),
      )
      .where(
        and(
          eq(cadenasCustodia.proyectoId, proyectoId),
          proyectoDelPrograma(cadenasCustodia.proyectoId),
        ),
      )
      .orderBy(desc(cadenasCustodia.generadoEn));
  }

  async obtener(id: string) {
    const [cadena] = await this.db
      .select({
        id: cadenasCustodia.id,
        codigo: cadenasCustodia.codigo,
        proyectoId: cadenasCustodia.proyectoId,
        agenteId: cadenasCustodia.agenteId,
        sedeId: cadenasCustodia.sedeId,
        periodoInicio: cadenasCustodia.periodoInicio,
        periodoFin: cadenasCustodia.periodoFin,
        totalFichas: cadenasCustodia.totalFichas,
        totalMuestras: cadenasCustodia.totalMuestras,
        estado: cadenasCustodia.estado,
        archivoPdfUrl: cadenasCustodia.archivoPdfUrl,
        archivoPdfNombre: cadenasCustodia.archivoPdfNombre,
        generadoEn: cadenasCustodia.generadoEn,
        firmadoEn: cadenasCustodia.firmadoEn,
        hashDocumento: cadenasCustodia.hashDocumento,
        plantillaSnapshot: cadenasCustodia.plantillaSnapshot,
        updatedAt: cadenasCustodia.updatedAt,
        proyectoNombre: proyectos.nombre,
        proyectoCodigo: proyectos.codigo,
        sedeNombre: sedesMineras.nombre,
        agenteNombre: nombreAgenteDeCadena,
      })
      .from(cadenasCustodia)
      .leftJoin(proyectos, eq(cadenasCustodia.proyectoId, proyectos.id))
      .leftJoin(sedesMineras, eq(cadenasCustodia.sedeId, sedesMineras.id))
      .leftJoin(
        agentesMonitoreo,
        eq(cadenasCustodia.agenteId, agentesMonitoreo.id),
      )
      // Una cadena de un proyecto de otro programa no existe (HT-02).
      .where(
        and(
          eq(cadenasCustodia.id, id),
          proyectoDelPrograma(cadenasCustodia.proyectoId),
        ),
      )
      .limit(1);
    if (!cadena)
      throw new NotFoundException('Cadena de custodia no encontrada');

    const items = await this.db
      .select()
      .from(cadenaCustodiaItems)
      .where(eq(cadenaCustodiaItems.cadenaCustodiaId, id))
      .orderBy(cadenaCustodiaItems.numeroMuestra);

    return { ...cadena, items };
  }

  async generar(params: GenerarCadenaCustodiaParams) {
    const { proyectoId, agenteId, periodoInicio, periodoFin, usuarioId } =
      params;

    if (new Date(periodoFin) < new Date(periodoInicio)) {
      throw new BadRequestException(
        'La fecha fin no puede ser anterior a la fecha inicio.',
      );
    }

    const [proy] = await this.db
      .select({
        id: proyectos.id,
        codigo: proyectos.codigo,
        nombre: proyectos.nombre,
        sedeMineraId: proyectos.sedeMineraId,
      })
      .from(proyectos)
      .where(eq(proyectos.id, proyectoId))
      .limit(1);
    if (!proy) throw new NotFoundException('Proyecto no encontrado');

    const [agente] = await this.db
      .select({
        id: agentesMonitoreo.id,
        nombre: agentesMonitoreo.nombre,
        tipoReferencia: agentesMonitoreo.tipoReferencia,
      })
      .from(agentesMonitoreo)
      .where(eq(agentesMonitoreo.id, agenteId))
      .limit(1);
    if (!agente) throw new NotFoundException('Agente no encontrado');

    const fichas = await this.db
      .select({
        id: fichasMonitoreo.id,
        fechaCampo: fichasMonitoreo.fechaCampo,
        horaInicio: fichasMonitoreo.horaInicio,
        horaFin: fichasMonitoreo.horaFin,
        dniEvaluado: fichasMonitoreo.dniEvaluado,
        nombreEvaluado: fichasMonitoreo.nombreEvaluado,
        puestoEvaluado: fichasMonitoreo.puestoEvaluado,
        areaEvaluado: fichasMonitoreo.areaEvaluado,
        puntoMonitoreo: fichasMonitoreo.puntoMonitoreo,
        valorTwa: fichasMonitoreo.valorTwa,
        valorMax: fichasMonitoreo.valorMax,
        unidad: fichasMonitoreo.unidad,
        limitePermisible: fichasMonitoreo.limitePermisible,
        superaLimite: fichasMonitoreo.superaLimite,
        equipoId: fichasMonitoreo.equipoId,
      })
      .from(fichasMonitoreo)
      .where(
        and(
          eq(fichasMonitoreo.proyectoId, proyectoId),
          eq(fichasMonitoreo.agenteId, agenteId),
          sql`${fichasMonitoreo.fechaCampo} >= ${periodoInicio}`,
          sql`${fichasMonitoreo.fechaCampo} <= ${periodoFin}`,
        ),
      )
      .orderBy(fichasMonitoreo.fechaCampo);

    if (fichas.length === 0) {
      throw new BadRequestException(
        `No hay fichas para el agente ${agente.nombre} en el período seleccionado.`,
      );
    }

    const equipoIds = Array.from(
      new Set(fichas.map((f) => f.equipoId).filter(Boolean)),
    );
    let equiposMap = new Map<string, string>();
    if (equipoIds.length > 0) {
      const eqsRows = await this.db
        .select({ id: equipos.id, numeroSerie: equipos.numeroSerie })
        .from(equipos);
      equiposMap = new Map(eqsRows.map((e) => [e.id, e.numeroSerie]));
    }

    const codigo = await this._generarCodigo(proy.codigo, agenteId);

    const [cadena] = await this.db
      .insert(cadenasCustodia)
      .values({
        proyectoId,
        agenteId,
        sedeId: proy.sedeMineraId,
        periodoInicio,
        periodoFin,
        codigo,
        totalFichas: fichas.length,
        totalMuestras: fichas.length,
        estado: 'emitida',
        generadoPor: usuarioId,
      })
      .returning();

    const itemsValues = fichas.map((f, idx) => ({
      cadenaCustodiaId: cadena.id,
      fichaId: f.id,
      numeroMuestra: idx + 1,
      fechaMuestra: f.fechaCampo,
      horaMuestra: f.horaInicio,
      dniTrabajador: f.dniEvaluado,
      nombreTrabajador: f.nombreEvaluado,
      puestoTrabajador: f.puestoEvaluado,
      areaTrabajador: f.areaEvaluado,
      puntoMonitoreo: f.puntoMonitoreo,
      valorMedido: f.valorMax,
      valorTwa: f.valorTwa,
      unidad: f.unidad,
      limitePermisible: f.limitePermisible,
      superaLimite: f.superaLimite,
      numeroSerieEquipo: f.equipoId
        ? (equiposMap.get(f.equipoId) ?? null)
        : null,
    }));
    if (itemsValues.length > 0) {
      await this.db.insert(cadenaCustodiaItems).values(itemsValues);
    }

    await this.db
      .update(fichasMonitoreo)
      .set({ cadenaCustodiaId: cadena.id, codigoCadena: codigo })
      .where(
        inArray(
          fichasMonitoreo.id,
          fichas.map((f) => f.id),
        ),
      );

    const cadenaCompleta = await this.obtener(cadena.id);
    const pdfData = {
      ...cadenaCompleta,
      proyectoNombre: cadenaCompleta.proyectoNombre ?? '(sin nombre)',
      sedeNombre: cadenaCompleta.sedeNombre ?? null,
      agenteNombre: cadenaCompleta.agenteNombre ?? '(sin agente)',
    };
    const pdfBuffer = await this.pdfService.generar(pdfData as any);
    // Ruta común: aplica configuración efectiva y conserva su revisión en PDF y BD.
    await this._guardarPdfBuffer(cadena.id, codigo, pdfBuffer);
    return this.obtener(cadena.id);
  }

  async firmar(id: string, usuarioId: string) {
    const [cadena] = await this.db
      .select({
        estado: cadenasCustodia.estado,
        hashDocumento: cadenasCustodia.hashDocumento,
        updatedAt: cadenasCustodia.updatedAt,
      })
      .from(cadenasCustodia)
      .where(
        and(
          eq(cadenasCustodia.id, id),
          proyectoDelPrograma(cadenasCustodia.proyectoId),
        ),
      )
      .limit(1);
    if (!cadena)
      throw new NotFoundException('Cadena de custodia no encontrada');
    if (cadena.estado === 'firmada') {
      throw new BadRequestException('La cadena de custodia ya está firmada');
    }
    if (cadena.estado !== 'emitida') {
      throw new BadRequestException(
        'Solo se puede firmar una cadena de custodia emitida.',
      );
    }
    const original = await this.descargarPdf(id);
    if (
      cadena.hashDocumento &&
      sha256(original.buffer) !== cadena.hashDocumento
    ) {
      throw new ConflictException(
        'El PDF cambió después de generarse. Regenera la cadena antes de firmar.',
      );
    }

    const { token, enlace } = crearEnlaceVerificacion();
    const firmadoEn = new Date().toISOString();
    const pdfFirmado = await incluirVerificacion(
      original.buffer,
      enlace,
      firmadoEn,
    );
    const hashDocumento = sha256(pdfFirmado);
    const [firmada] = await this.db
      .update(cadenasCustodia)
      .set({
        estado: 'firmada',
        firmadoEn,
        firmadoPor: usuarioId,
        hashDocumento,
        pdfFirmado,
        hashTokenVerificacion: sha256(token),
        archivoPdfUrl: `/cadenas-custodia/${id}/descargar`,
        updatedAt: firmadoEn,
      })
      .where(
        and(
          eq(cadenasCustodia.id, id),
          proyectoDelPrograma(cadenasCustodia.proyectoId),
          eq(cadenasCustodia.estado, 'emitida'),
          eq(cadenasCustodia.updatedAt, cadena.updatedAt),
          cadena.hashDocumento === null
            ? isNull(cadenasCustodia.hashDocumento)
            : eq(cadenasCustodia.hashDocumento, cadena.hashDocumento),
        ),
      )
      .returning({ id: cadenasCustodia.id });
    if (!firmada)
      throw new ConflictException(
        'La cadena cambió mientras se firmaba. Vuelve a abrirla.',
      );
    return {
      id,
      estado: 'firmada',
      firmadoEn,
      hashDocumento,
      enlaceVerificacion: enlace,
    };
  }

  /** El código público solo autoriza a comprobar un hash, sin devolver datos de la cadena. */
  async verificarIntegridad(token: string, hash: string) {
    const [firma] = await comoPlataforma(
      'consulta pública de integridad por código aleatorio',
      () =>
        this.db
          .select({
            hashDocumento: cadenasCustodia.hashDocumento,
            firmadoEn: cadenasCustodia.firmadoEn,
          })
          .from(cadenasCustodia)
          .where(
            and(
              eq(cadenasCustodia.hashTokenVerificacion, sha256(token)),
              eq(cadenasCustodia.estado, 'firmada'),
            ),
          )
          .limit(1),
    );
    if (!firma?.hashDocumento || !firma.firmadoEn) {
      throw new NotFoundException(
        'El código de verificación no está disponible.',
      );
    }
    return {
      integro: firma.hashDocumento === hash.toLowerCase(),
      firmadoEn: firma.firmadoEn,
    };
  }

  /** Cadena de custodia individual desde una ficha Dosimetría (HU específica). */
  async generarDesdeFicha(fichaId: string, usuarioId: string) {
    const [ficha] = await this.db
      .select()
      .from(fichasMonitoreo)
      .where(eq(fichasMonitoreo.id, fichaId))
      .limit(1);
    if (!ficha) throw new NotFoundException('Ficha no encontrada');

    const [proy] = await this.db
      .select({
        id: proyectos.id,
        codigo: proyectos.codigo,
        nombre: proyectos.nombre,
        sedeMineraId: proyectos.sedeMineraId,
      })
      .from(proyectos)
      .where(eq(proyectos.id, ficha.proyectoId))
      .limit(1);
    if (!proy) throw new NotFoundException('Proyecto no encontrado');

    const [agente] = await this.db
      .select({ id: agentesMonitoreo.id, nombre: agentesMonitoreo.nombre })
      .from(agentesMonitoreo)
      .where(eq(agentesMonitoreo.id, ficha.agenteId))
      .limit(1);

    const codigo =
      ficha.codigoCadena ??
      (await this._generarCodigo(proy.codigo, ficha.agenteId));

    const [cadena] = await this.db
      .insert(cadenasCustodia)
      .values({
        proyectoId: ficha.proyectoId,
        agenteId: ficha.agenteId,
        sedeId: proy.sedeMineraId,
        periodoInicio: ficha.fechaCampo,
        periodoFin: ficha.fechaCampo,
        codigo,
        totalFichas: 1,
        totalMuestras: 1,
        estado: 'emitida',
        generadoPor: usuarioId || null,
      })
      .returning();

    const [eqRow] = ficha.equipoId
      ? await this.db
          .select({ numeroSerie: equipos.numeroSerie })
          .from(equipos)
          .where(eq(equipos.id, ficha.equipoId))
          .limit(1)
      : [];

    await this.db.insert(cadenaCustodiaItems).values({
      cadenaCustodiaId: cadena.id,
      fichaId: ficha.id,
      numeroMuestra: 1,
      fechaMuestra: ficha.fechaCampo,
      horaMuestra: ficha.horaInicio,
      dniTrabajador: ficha.dniEvaluado,
      nombreTrabajador: ficha.nombreEvaluado,
      puestoTrabajador: ficha.puestoEvaluado,
      areaTrabajador: ficha.areaEvaluado,
      puntoMonitoreo: ficha.puntoMonitoreo,
      valorMedido: ficha.valorMax,
      valorTwa: ficha.valorTwa,
      unidad: ficha.unidad,
      limitePermisible: ficha.limitePermisible,
      superaLimite: ficha.superaLimite,
      numeroSerieEquipo: eqRow?.numeroSerie ?? null,
    });

    const esDosimetria =
      (agente?.nombre ?? '').toLowerCase().includes('dosimet') ||
      (ficha.codigoCadena ?? '').toUpperCase().startsWith('DO-');
    if (esDosimetria) {
      const pdfPayload = await this._armarPdfDosimetria(fichaId);
      await this._escribirPdfCadena(cadena.id, codigo, pdfPayload);
    } else {
      const cadenaCompleta = await this.obtener(cadena.id);
      const pdfBuffer = await this.pdfService.generar(cadenaCompleta as any);
      await this._guardarPdfBuffer(cadena.id, codigo, pdfBuffer);
    }

    return this.obtener(cadena.id);
  }

  async regenerarFichasCampoPorAgente(
    proyectoId: string,
    agenteId: string,
    generadoPor?: string,
  ): Promise<{ regeneradas: number; errores: number }> {
    // Este renumerado masivo produce códigos con el formato de San Martín
    // (GLO.SM....). Cerro Verde tiene su propio esquema de código de cadena
    // ({DD.MM}_{prefijo}-{correlativo}_...), generado por
    // `CodigosFichaService.generarCodigoCadenaPorDia` al guardar cada
    // ficha — nunca debe pasar por aquí, o le pisa el código a fichas de CV
    // con el formato equivocado (ya pasó una vez, ver HANDOFF 2026-08-05).
    const usaPlantillaExcel = await proyectoUsaPlantillaExcel(
      this.db,
      proyectoId,
    );
    if (usaPlantillaExcel) {
      return { regeneradas: 0, errores: 0 };
    }

    const [agente] = await this.db
      .select({ nombre: agentesMonitoreo.nombre })
      .from(agentesMonitoreo)
      .where(eq(agentesMonitoreo.id, agenteId))
      .limit(1);

    const numProy = await this.codigosFichaService.numeroProyecto(proyectoId);
    const numAgente = numeroAgente(agente?.nombre ?? '');

    // El correlativo se deriva de la POSICIÓN de cada ficha dentro de su grupo
    // (proyecto + agente + subtipo), ordenando por fecha de creación. Así el
    // proceso es idempotente. Las fichas aprobadas o anuladas conservan su código,
    // que puede figurar en documentos entregados, y las demás saltan esos números.
    // Todo va en una transacción: a medias dejaría códigos repetidos, y el bloqueo
    // evita renumerar una ficha que se esté aprobando.
    return this.db.transaction(async (tx) => {
      const fichas = await tx
        .select({
          id: fichasMonitoreo.id,
          fechaCampo: fichasMonitoreo.fechaCampo,
          datosAgente: fichasMonitoreo.datosAgente,
          codigoCadena: fichasMonitoreo.codigoCadena,
          estado: fichasMonitoreo.estado,
          aprobadaInforme: fichasMonitoreo.aprobadaInforme,
        })
        .from(fichasMonitoreo)
        .where(
          and(
            eq(fichasMonitoreo.proyectoId, proyectoId),
            eq(fichasMonitoreo.agenteId, agenteId),
          ),
        )
        .orderBy(asc(fichasMonitoreo.createdAt), asc(fichasMonitoreo.id))
        .for('update');

      const conservaCodigo = (f: (typeof fichas)[number]) =>
        Boolean(f.codigoCadena?.trim()) &&
        (f.aprobadaInforme ||
          f.estado === 'aprobada' ||
          f.estado === 'anulado');

      // Por subtipo (biológicos separa AMB de SUP y disergonómicos, PVD; el resto
      // usa una sola serie con clave ''): última posición dada y mayor número en uso.
      const correlativos = new Map<string, number>();
      const maximos = new Map<string, number>();
      const anotarMaximo = (subtipo: string, numero: number) =>
        maximos.set(subtipo, Math.max(maximos.get(subtipo) ?? 0, numero));

      const ocupados = new Set<string>();
      for (const ficha of fichas.filter(conservaCodigo)) {
        const codigo = ficha.codigoCadena!.trim();
        ocupados.add(codigo);
        if (FORMATO_CODIGO_VIGENTE.test(codigo)) {
          const subtipo = subtipoCodigoFicha(
            agente?.nombre ?? '',
            ficha.datosAgente,
          );
          anotarMaximo(
            subtipo,
            Number(codigo.slice(codigo.lastIndexOf('-') + 1)),
          );
        }
      }

      let regeneradas = 0;
      for (const ficha of fichas) {
        if (conservaCodigo(ficha)) continue;
        const subtipo = subtipoCodigoFicha(
          agente?.nombre ?? '',
          ficha.datosAgente,
        );
        const yy = (
          String(ficha.fechaCampo ?? '').slice(0, 4) ||
          String(new Date().getFullYear())
        ).slice(-2);
        const prefijo = `GLO.SM.${numProy}-${numAgente}-${yy}-${subtipo ? `${subtipo}-` : ''}`;

        let posicion = correlativos.get(subtipo) ?? 0;
        let nuevoCodigo: string;
        do {
          posicion++;
          nuevoCodigo = `${prefijo}${String(posicion).padStart(3, '0')}`;
        } while (ocupados.has(nuevoCodigo));
        correlativos.set(subtipo, posicion);
        anotarMaximo(subtipo, posicion);

        // Basta con actualizar el código en BD: el PDF de la ficha de campo se
        // regenera on-demand en cada descarga y toma el código vigente.
        await tx
          .update(fichasMonitoreo)
          .set({ codigoCadena: nuevoCodigo })
          .where(eq(fichasMonitoreo.id, ficha.id));
        regeneradas++;
      }

      for (const [subtipo, numero] of maximos) {
        await this.codigosFichaService.asegurarContador(
          proyectoId,
          agenteId,
          subtipo,
          numero,
          tx,
        );
      }

      return { regeneradas, errores: 0 };
    });
  }

  /** Regenera el PDF de ficha dosimetría (p. ej. tras capturar firmas). */
  async regenerarPdfDesdeFicha(fichaId: string, generadoPor?: string) {
    const [ficha] = await this.db
      .select({
        cadenaCustodiaId: fichasMonitoreo.cadenaCustodiaId,
        codigoCadena: fichasMonitoreo.codigoCadena,
      })
      .from(fichasMonitoreo)
      .where(eq(fichasMonitoreo.id, fichaId))
      .limit(1);
    if (!ficha?.cadenaCustodiaId) return { actualizado: false };

    const [cadena] = await this.db
      .select({
        codigo: cadenasCustodia.codigo,
        estado: cadenasCustodia.estado,
      })
      .from(cadenasCustodia)
      .where(eq(cadenasCustodia.id, ficha.cadenaCustodiaId))
      .limit(1);
    if (!cadena || !['borrador', 'emitida'].includes(cadena.estado))
      return { actualizado: false };

    const pdfPayload = await this._armarPdfDosimetria(fichaId, generadoPor);
    await this._escribirPdfCadena(
      ficha.cadenaCustodiaId,
      cadena.codigo,
      pdfPayload,
    );
    const [actualizada] = await this.db
      .select({
        updatedAt: cadenasCustodia.updatedAt,
        archivoPdfUrl: cadenasCustodia.archivoPdfUrl,
      })
      .from(cadenasCustodia)
      .where(eq(cadenasCustodia.id, ficha.cadenaCustodiaId))
      .limit(1);
    return {
      actualizado: true,
      archivoPdfUrl:
        actualizada?.archivoPdfUrl ??
        `/uploads/cadenas-custodia/${cadena.codigo}.pdf`,
      updatedAt: actualizada?.updatedAt ?? new Date().toISOString(),
    };
  }

  private async _escribirPdfCadena(
    cadenaId: string,
    codigo: string,
    payload: DosimetriaFichaPdfData,
  ) {
    const pdfBuffer = await this.pdfService.generarDosimetria(payload);
    await this._guardarPdfBuffer(cadenaId, codigo, pdfBuffer);
  }

  private async _guardarPdfBuffer(
    cadenaId: string,
    codigo: string,
    pdfBuffer: Buffer,
  ) {
    const cadena = await this.obtener(cadenaId);
    if (!['borrador', 'emitida'].includes(cadena.estado)) return;
    const plantillaSnapshot =
      cadena.plantillaSnapshot ??
      (await this.plantillas.actual('cadena', cadena.agenteId));
    pdfBuffer =
      plantillaSnapshot.versionBase || plantillaSnapshot.versionAgente
        ? await this.entregablePdf.generar(
            plantillaSnapshot,
            datosCadena(cadena),
          )
        : await this.entregablePdf.registrarVersion(
            pdfBuffer,
            plantillaSnapshot,
          );
    const definiciones = await this.db.execute<{
      fichaId: string;
      definicion: Record<string, unknown>;
    }>(sql`SELECT f.id AS "fichaId", f.agente_definicion AS definicion
      FROM fichas_monitoreo f WHERE f.cadena_custodia_id=${cadenaId}
      OR EXISTS (SELECT 1 FROM cadena_custodia_items i WHERE i.cadena_custodia_id=${cadenaId} AND i.ficha_id=f.id)`);
    if (definiciones.length)
      pdfBuffer = await conservarDefinicionEnArchivo(pdfBuffer, 'cadena.pdf', {
        version: 'por-ficha',
        cadenaId,
        fichas: definiciones,
      });
    await fs.mkdir(UPLOAD_DIR, { recursive: true });
    const fileName = `${codigo}.pdf`;
    const archivo = `${cadenaId}.pdf`;
    const filePath = path.join(UPLOAD_DIR, archivo);
    pdfBuffer = await this.identidad.aplicar(pdfBuffer, 'cadena.pdf');
    await fs.writeFile(filePath, pdfBuffer);
    const hash = sha256(pdfBuffer);
    await this.db
      .update(cadenasCustodia)
      .set({
        archivoPdfUrl: `/uploads/cadenas-custodia/${archivo}`,
        archivoPdfNombre: fileName,
        hashDocumento: hash,
        plantillaSnapshot,
        updatedAt: new Date().toISOString(),
      })
      .where(
        and(
          eq(cadenasCustodia.id, cadenaId),
          inArray(cadenasCustodia.estado, ['borrador', 'emitida']),
        ),
      );
  }

  private async _armarPdfDosimetria(
    fichaId: string,
    generadoPor?: string,
  ): Promise<DosimetriaFichaPdfData> {
    const [ficha] = await this.db
      .select()
      .from(fichasMonitoreo)
      .where(eq(fichasMonitoreo.id, fichaId))
      .limit(1);
    if (!ficha) throw new NotFoundException('Ficha no encontrada');

    const [ctx] = await this.db
      .select({
        proyectoNombre: proyectos.nombre,
        proyectoCodigo: proyectos.codigo,
        cliente: clientes.razonSocial,
        sede: sedesMineras.nombre,
      })
      .from(proyectos)
      .innerJoin(clientes, eq(proyectos.clienteId, clientes.id))
      .innerJoin(sedesMineras, eq(proyectos.sedeMineraId, sedesMineras.id))
      .where(eq(proyectos.id, ficha.proyectoId))
      .limit(1);

    const datos = (ficha.datosAgente ?? {}) as Record<string, unknown>;

    const [dosimetro] = ficha.equipoId
      ? await this.db
          .select({
            marca: equipos.marca,
            modelo: equipos.nombreModelo,
            serie: equipos.numeroSerie,
          })
          .from(equipos)
          .where(eq(equipos.id, ficha.equipoId))
          .limit(1)
      : [];

    const calibradorId =
      (datos['calibradorEquipoId'] as string | undefined) ?? null;
    const [calibrador] = calibradorId
      ? await this.db
          .select({
            marca: equipos.marca,
            modelo: equipos.nombreModelo,
            serie: equipos.numeroSerie,
          })
          .from(equipos)
          .where(eq(equipos.id, calibradorId))
          .limit(1)
      : [];

    const firmasRows = await this.db
      .select({
        rolFirmante: fichaFirmas.rolFirmante,
        nombreFirmante: fichaFirmas.nombreFirmante,
        firmaImagenUrl: fichaFirmas.firmaImagenUrl,
      })
      .from(fichaFirmas)
      .where(eq(fichaFirmas.fichaId, fichaId));

    const [archivoOk] = await this.db
      .select({ id: fichaArchivosEquipo.id })
      .from(fichaArchivosEquipo)
      .where(
        and(
          eq(fichaArchivosEquipo.fichaId, fichaId),
          eq(fichaArchivosEquipo.extraccionOk, true),
        ),
      )
      .limit(1);

    const fmtHora = (h: string) => (h ? h.slice(0, 5) : '—');
    const horaIni = fmtHora(String(ficha.horaInicio));
    const horaFin = fmtHora(String(ficha.horaFin));

    const tasa = datos['tasaCambio'] ?? '—';
    const pond = datos['ponderacion'] ?? '—';
    const resp = datos['respuesta'] ?? '—';
    const zona =
      (datos['ubicacion'] as string | undefined) ?? ficha.puntoMonitoreo ?? '—';
    const horario = `${horaIni} – ${horaFin}`;

    const prot = (datos['proteccionAuditiva'] ?? {}) as Record<string, unknown>;
    const buildProteccionItem = (
      raw: unknown,
      legacyActiva: boolean,
    ): {
      descripcionUso: string;
      marca: string;
      modelo: string;
      nrr: string;
      usoConstante: boolean;
    } => {
      if (raw && typeof raw === 'object') {
        const r = raw as Record<string, unknown>;
        return {
          descripcionUso: String(r['descripcionUso'] ?? '—'),
          marca: String(r['marca'] ?? '—'),
          modelo: String(r['modelo'] ?? '—'),
          nrr: r['nrr'] != null ? `${r['nrr']} dB` : '—',
          usoConstante: Boolean(r['usoConstante']),
        };
      }
      if (!legacyActiva) {
        return {
          descripcionUso: '—',
          marca: '—',
          modelo: '—',
          nrr: '—',
          usoConstante: false,
        };
      }
      return {
        descripcionUso: String(
          prot['descripcionUso'] ?? datos['proteccionDescripcion'] ?? '—',
        ),
        marca: String(prot['marca'] ?? datos['proteccionMarca'] ?? '—'),
        modelo: String(prot['modelo'] ?? datos['proteccionModelo'] ?? '—'),
        nrr: prot['nrr'] != null ? `${prot['nrr']} dB` : '—',
        usoConstante: Boolean(
          prot['usoConstante'] ?? datos['proteccionUsoConstante'],
        ),
      };
    };

    const codigoEvaluacion = await this._obtenerOGenerarCodigo(
      fichaId,
      ficha.codigoCadena,
      ficha.proyectoId,
      ficha.agenteId,
    );

    // El bloque MONITORISTA del PDF debe salir con nombre tanto en borrador como
    // en ficha enviada a informes: firma capturada → dato guardado en la ficha →
    // usuario que la llenó en campo.
    const nombreMonitorista = await this._nombreMonitoristaFicha(
      firmasRows,
      datos,
      ficha.creadoPor,
    );

    return {
      codigoDocumento: codigoInformePorAgente(
        'Dosimetría',
        numeroProyectoDeCodigo(codigoEvaluacion),
      ),
      versionDocumento: '02',
      fechaDocumento: this._fechaDocumentoFicha(ficha),
      codigoEvaluacion,
      empresa: String(datos['empresa'] ?? 'San Martin Contratistas Generales'),
      sede: ctx?.sede ?? '—',
      fechaCampo: String(ficha.fechaCampo),
      puestoTrabajo: ficha.puestoEvaluado,
      dni: ficha.dniEvaluado,
      nombreColaborador: ficha.nombreEvaluado,
      area: ficha.areaEvaluado,
      horarioTrabajo: horario,
      zonaLabora: zona,
      horasExposicion:
        (datos['periodoEvaluacion'] as string | undefined) ??
        this._calcHorasExposicion(horaIni, horaFin),
      tiempoEvaluacion:
        (datos['estrategiaMuestreo'] as string | undefined) ?? '—',
      horaInicio: horaIni,
      horaFin,
      lmp:
        ficha.limitePermisible ??
        (datos['lmp'] != null ? String(datos['lmp']) : null),
      tasaPonderacionRespuesta: `${tasa} dB / ${pond} / ${resp}`,
      dosimetroMarcaModelo:
        [dosimetro?.marca, dosimetro?.modelo].filter(Boolean).join(' / ') ||
        '—',
      dosimetroSerie:
        dosimetro?.serie ?? String(datos['serieDosimetro'] ?? '—'),
      calibradorMarcaModelo:
        [calibrador?.marca, calibrador?.modelo].filter(Boolean).join(' / ') ||
        '—',
      calibradorSerie:
        calibrador?.serie ?? String(datos['serieCalibrador'] ?? '—'),
      tareas: this._armarTareasMonitoreo(datos, horario, zona),
      precalibracion:
        datos['precalibracionDb'] != null
          ? String(datos['precalibracionDb'])
          : '—',
      postcalibracion:
        datos['postcalibracionDb'] != null
          ? String(datos['postcalibracionDb'])
          : '—',
      valorMax: ficha.valorMax ? `${ficha.valorMax} dB(A)` : '—',
      valorMin: ficha.valorMin ? `${ficha.valorMin} dB(A)` : '—',
      valorPico: ficha.valorPico ? `${ficha.valorPico} dB(C)` : '—',
      dosis:
        datos['dosisPorcentaje'] != null
          ? `${datos['dosisPorcentaje']} %`
          : '—',
      leq: datos['lpAeqT'] != null ? `${datos['lpAeqT']} dB(A)` : '—',
      valorTwa: ficha.valorTwa ? `${ficha.valorTwa} dB(A)` : '—',
      twa12: datos['twa12DbA'] != null ? `${datos['twa12DbA']} dB(A)` : '—',
      proteccionAuditiva: {
        orejeras: buildProteccionItem(
          prot['orejeras'],
          Boolean(prot['orejeras'] ?? datos['proteccionOrejeras']),
        ),
        tapones: buildProteccionItem(
          prot['tapones'],
          Boolean(prot['tapones'] ?? datos['proteccionTapones']),
        ),
        ...(() => {
          // Formato nuevo (multi-selección): una fila por protector, con su detalle.
          if (Array.isArray(prot['items'])) {
            const items = (prot['items'] as Array<Record<string, unknown>>).map(
              (it) => {
                const tipo = String(it['tipo'] ?? '');
                const protector =
                  tipo === 'otros'
                    ? String(it['otrosDetalle'] ?? '').trim() || 'OTROS'
                    : String(
                        it['protector'] ??
                          (tipo === 'tapon' ? 'TAPONES' : 'OREJERAS'),
                      );
                return {
                  protector,
                  descripcionUso: String(it['descripcionUso'] ?? '—'),
                  marca: String(it['marca'] ?? '—'),
                  modelo: String(it['modelo'] ?? '—'),
                  nrr: it['nrr'] != null ? `${it['nrr']} dB` : '—',
                  usoConstante: Boolean(it['usoConstante']),
                };
              },
            );
            return {
              cuenta: prot['cuenta'] !== false && items.length > 0,
              items,
            };
          }
          // Formato heredado: selección única en `epp.seleccion.oidos`.
          const epp = datos['epp'] as
            | { seleccion?: Record<string, unknown> }
            | undefined;
          const oidosRaw = epp?.seleccion?.['oidos'];
          const oidos = Array.isArray(oidosRaw) ? oidosRaw[0] : oidosRaw;
          if (oidos === undefined) return {};
          const tipos: string[] = oidos
            ? [oidos === 'tapones_auditivo_cordon' ? 'tapon' : 'orejera']
            : [];
          return { cuenta: Boolean(oidos), tipos, otrosDetalle: '' };
        })(),
      },
      descripcionAmbiente:
        ficha.notasCampo ??
        String(datos['descripcionAmbiente'] ?? datos['observaciones'] ?? '—'),
      puestosLaboresConjuntas: String(datos['puestosLaboresConjuntas'] ?? '—'),
      informacionAdicional: String(
        datos['informacionAdicional'] ??
          datos['actividadesMedicion'] ??
          ficha.notasCampo ??
          '—',
      ),
      monitorista: nombreMonitorista,
      firmas: await this._aplicarFirmaPredefinidaMonitorista(
        firmasRows.map((f) => ({
          rol: f.rolFirmante,
          etiqueta:
            f.rolFirmante === 'trabajador_evaluado'
              ? 'Colaborador'
              : f.rolFirmante === 'monitorista'
                ? 'Monitorista'
                : 'Jefe SSOMAC / Representante SM',
          nombre: f.nombreFirmante,
          firmaImagenUrl: imagenDeFicha(f.firmaImagenUrl, fichaId, 'firma'),
        })),
        nombreMonitorista,
      ),
      fotos: await this._obtenerEvidenciaVisual(fichaId),
      graficaCsvUrl: await this._obtenerGraficaCsv(fichaId),
      valoresDesdeArchivo: !!archivoOk,
      generadoEn: new Date().toISOString(),
      generadoPor: generadoPor?.trim() || undefined,
    };
  }

  /** Firmas predefinidas de monitoristas (uploads/firmas_monitoristas), espejo de
   *  frontend/app/(dashboard)/campo/firmas-predefinidas.ts, usadas como respaldo en
   *  el PDF cuando la firma de monitorista aún no fue capturada/guardada en la ficha. */
  private static readonly MONITORISTAS_PREDEFINIDOS = [
    {
      archivo: 'Israel Curipuri.jpeg',
      nombres: 'Israel',
      apellidos: 'Curipuri',
    },
    { archivo: 'Jim Rodriguez.jpeg', nombres: 'Jim', apellidos: 'Rodriguez' },
    { archivo: 'Vladimir Puma.jpeg', nombres: 'Vladimir', apellidos: 'Puma' },
  ];

  /** Convierte un nombre en sus palabras normalizadas (sin tildes, mayúsculas,
   *  comas ni espacios duplicados). Comparar por palabras completas (en vez de
   *  por substring libre) evita que "Vladimir" empate por accidente con un
   *  "Vladimir" distinto que no comparte apellido, pero sigue reconociendo a
   *  la misma persona aunque en personal.apellidos le falte/sobre un segundo
   *  apellido (p. ej. "Puma" vs "Puma Sandoval"). */
  private _tokenizarNombrePersona(s: string): string[] {
    return s
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/,/g, ' ')
      .split(/\s+/)
      .filter(Boolean);
  }

  /** Wrapper público del resolver de firmas predefinidas: lo usan otros módulos
   *  (p. ej. el panel de revisión de firmas) para aplicar el mismo fallback que
   *  el PDF cuando la firma del monitorista aún no fue capturada. */
  resolverFirmaPredefinidaMonitorista(
    nombreCompleto: string | null,
  ): string | null {
    return this._resolverFirmaPredefinidaMonitorista(nombreCompleto);
  }

  private _resolverFirmaPredefinidaMonitorista(
    nombreCompleto: string | null,
  ): string | null {
    if (!nombreCompleto) return null;
    const tokensReal = new Set(this._tokenizarNombrePersona(nombreCompleto));
    const match = CadenasCustodiaService.MONITORISTAS_PREDEFINIDOS.find((m) => {
      const tokensPredefinido = this._tokenizarNombrePersona(
        `${m.nombres} ${m.apellidos}`,
      );
      return tokensPredefinido.every((t) => tokensReal.has(t));
    });
    if (!match) return null;
    const url = `/uploads/firmas_monitoristas/${match.archivo}`;
    return optionalUploadPath(url) ? url : null;
  }

  /** Nombre del monitorista que llenó la ficha, resuelto desde el usuario que la
   *  creó (`fichas_monitoreo.creado_por`). Se usa como último recurso cuando la
   *  ficha todavía no pasó por el panel de firmas y por eso no hay ni fila en
   *  `ficha_firmas` ni `datosAgente.monitorista`: quien llenó la ficha en campo
   *  es el monitorista, así que su nombre debe salir igual en el PDF. */
  private async _nombreMonitoristaDeCreador(
    creadoPor: string | null,
  ): Promise<string | null> {
    if (!creadoPor) return null;
    const [row] = await this.db
      .select({
        nombres: usuarios.nombres,
        apellidos: usuarios.apellidos,
        planillaNombres: personal.nombres,
        planillaApellidos: personal.apellidos,
      })
      .from(usuarios)
      .leftJoin(personal, eq(usuarios.personalId, personal.id))
      .where(eq(usuarios.id, creadoPor))
      .limit(1);
    if (!row) return null;

    const limpiar = (s: string | null) =>
      (s ?? '').replace(/^[,\s]+|[,\s]+$/g, '').trim();
    // Los apellidos de planilla son los que deben imprimirse; el nombre de la
    // cuenta queda como respaldo para usuarios sin registro en `personal`.
    const planilla = [
      limpiar(row.planillaApellidos),
      limpiar(row.planillaNombres),
    ]
      .filter(Boolean)
      .join(', ');
    const cuenta = [limpiar(row.apellidos), limpiar(row.nombres)]
      .filter(Boolean)
      .join(', ');
    return planilla || cuenta || null;
  }

  /** Nombre que debe salir en el bloque MONITORISTA del PDF de ficha de campo,
   *  esté en borrador o ya enviada a informes: firma capturada → nombre guardado
   *  en la ficha → usuario que la llenó en campo. */
  private async _nombreMonitoristaFicha(
    firmasRows: Array<{ rolFirmante: string; nombreFirmante: string | null }>,
    datos: Record<string, unknown>,
    creadoPor: string | null,
  ): Promise<string | null> {
    return (
      firmasRows.find((f) => f.rolFirmante === 'monitorista')?.nombreFirmante ??
      (datos['monitorista'] as string | undefined) ??
      (await this._nombreMonitoristaDeCreador(creadoPor))
    );
  }

  /** Si la firma de monitorista no fue capturada aún en la ficha, usa la firma
   *  predefinida del monitorista asignado (si existe) para que el PDF no quede vacío.
   *  Cubre tanto el caso en que ya existe una fila de firma sin imagen, como el caso
   *  en que aún no existe ninguna fila (el monitorista solo fue seleccionado en el
   *  desplegable pero nunca se guardó la firma desde el panel de captura). */
  private async _aplicarFirmaPredefinidaMonitorista<
    T extends {
      rol: string;
      nombre: string | null;
      firmaImagenUrl: string | null;
    },
  >(firmas: T[], monitoristaNombre: string | null): Promise<T[]> {
    const idx = firmas.findIndex((f) => f.rol === 'monitorista');
    // El nombre real del monitorista que firmó (capturado en ficha_firmas) tiene prioridad
    // sobre el campo de ficha, que a veces guarda el usuario del sistema (p. ej. "Monitorista Uno").
    const nombreParaResolver =
      idx !== -1
        ? (firmas[idx].nombre ?? monitoristaNombre)
        : monitoristaNombre;
    const urlPredefinida =
      this._resolverFirmaPredefinidaMonitorista(nombreParaResolver);
    const programa = programaActual();
    if (
      !urlPredefinida ||
      !programa ||
      firmas[idx]?.firmaImagenUrl ||
      !(await firmaPredefinidaPropia(urlPredefinida, programa.id))
    )
      return firmas;

    if (idx === -1) {
      const sintetica = {
        rol: 'monitorista',
        etiqueta: 'Monitorista',
        nombre: monitoristaNombre,
        firmaImagenUrl: urlPredefinida,
      } as unknown as T;
      return [...firmas, sintetica];
    }

    const copia = [...firmas];
    copia[idx] = { ...copia[idx], firmaImagenUrl: urlPredefinida };
    return copia;
  }

  private _calcHorasExposicion(inicio: string, fin: string): string {
    if (!inicio || !fin || inicio === '—' || fin === '—') return '—';
    const [hi, mi] = inicio.split(':').map((n) => parseInt(n, 10));
    const [hf, mf] = fin.split(':').map((n) => parseInt(n, 10));
    if ([hi, mi, hf, mf].some((n) => Number.isNaN(n))) return '—';
    let mins = hf * 60 + mf - (hi * 60 + mi);
    if (mins < 0) mins += 24 * 60;
    if (mins <= 0) return '—';
    const h = Math.floor(mins / 60);
    const m = mins % 60;
    return m > 0 ? `${h}h ${m}min` : `${h}h`;
  }

  /**
   * Fotos de "Evidencia visual" marcadas para informe (sección opcional de
   * los PDF de campo). Si la ficha no tiene fotos, devuelve un arreglo
   * vacío y la sección no se dibuja en el PDF.
   */
  private async _obtenerEvidenciaVisual(
    fichaId: string,
  ): Promise<EvidenciaVisualFotoPdf[]> {
    const fotos = await this.db
      .select({
        fotoUrl: fichaFotos.fotoUrl,
        fotoNombre: fichaFotos.fotoNombre,
      })
      .from(fichaFotos)
      .where(
        and(
          eq(fichaFotos.fichaId, fichaId),
          eq(fichaFotos.incluirInforme, true),
        ),
      )
      .orderBy(fichaFotos.orden, fichaFotos.createdAt);
    return fotos.map((f) => ({ url: f.fotoUrl, nombre: f.fotoNombre }));
  }

  /**
   * Gráfica del "Análisis gráfico (CSV)" opcional. Regenera el SVG a partir
   * del archivo fuente para garantizar que siempre refleje el parser más
   * reciente (p. ej. soporte de Time History en SIGMA 703+).
   */
  private async _obtenerGraficaCsv(fichaId: string): Promise<string | null> {
    const [archivo] = await this.db
      .select({
        id: fichaArchivosEquipo.id,
        archivoUrl: fichaArchivosEquipo.archivoUrl,
        formato: fichaArchivosEquipo.formato,
        graficaUrl: fichaArchivosEquipo.graficaUrl,
      })
      .from(fichaArchivosEquipo)
      .where(
        and(
          eq(fichaArchivosEquipo.fichaId, fichaId),
          eq(fichaArchivosEquipo.extraccionOk, true),
          eq(fichaArchivosEquipo.incluirGraficaInforme, true),
        ),
      )
      .orderBy(desc(fichaArchivosEquipo.createdAt))
      .limit(1);

    if (!archivo) return null;

    const rutaAbs = archivo.archivoUrl.startsWith('/uploads/monitoreo-data/')
      ? optionalUploadPath(archivo.archivoUrl)
      : '';
    const previa =
      archivo.graficaUrl === `/uploads/monitoreo-graficas/${archivo.id}.svg`
        ? archivo.graficaUrl
        : null;
    if (!rutaAbs) return previa;

    try {
      const [ficha] = await this.db
        .select({ limitePermisible: fichasMonitoreo.limitePermisible })
        .from(fichasMonitoreo)
        .where(eq(fichasMonitoreo.id, fichaId))
        .limit(1);

      const datos = await parsearArchivoEquipo(rutaAbs, archivo.formato);
      const limite =
        datos.limitePermisible ??
        (ficha?.limitePermisible ? Number(ficha.limitePermisible) : null);

      const graficaUrl = generarGraficaExposicionSvg(
        datos.serieTemporal,
        limite,
        archivo.id,
        datos.unidad,
        {
          min: datos.valorMin,
          max: datos.valorMax,
          pico: datos.valorPico,
          twa: datos.valorTwa,
        },
      );

      if (graficaUrl && graficaUrl !== archivo.graficaUrl) {
        await this.db
          .update(fichaArchivosEquipo)
          .set({ graficaUrl })
          .where(eq(fichaArchivosEquipo.id, archivo.id));
      }

      return graficaUrl;
    } catch {
      return previa;
    }
  }

  /** Fecha del encabezado del PDF: fecha de campo registrada en la ficha. */
  private _fechaDocumentoFicha(ficha: {
    fechaCampo?: string | Date | null;
    createdAt?: string | Date | null;
  }): string {
    if (ficha.fechaCampo != null) {
      const fecha = String(ficha.fechaCampo).slice(0, 10);
      if (fecha) return fecha;
    }
    if (ficha.createdAt != null) {
      return String(ficha.createdAt).slice(0, 10);
    }
    return new Date().toISOString().slice(0, 10);
  }

  private _armarTareasMonitoreo(
    datos: Record<string, unknown>,
    horarioDefault: string,
    zonaDefault: string,
  ): TareaMonitoreoPdf[] {
    const raw = datos['tareasMonitoreo'];
    if (Array.isArray(raw) && raw.length > 0) {
      return raw.map((t, i) => {
        const row = t as Record<string, unknown>;
        return {
          numero: Number(row['numero'] ?? i + 1),
          hora: String(row['hora'] ?? horarioDefault),
          descripcion: String(row['descripcion'] ?? '—'),
          ubicacion: String(row['ubicacion'] ?? zonaDefault),
          fuente: String(row['fuente'] ?? '—'),
        };
      });
    }

    const actividades = String(datos['actividadesMedicion'] ?? '').trim();
    const fuentes = String(datos['fuentesRuido'] ?? '').trim();
    const actLines = actividades
      ? actividades
          .split(/\n+/)
          .map((s) => s.trim())
          .filter(Boolean)
      : [];
    const fuenteLines = fuentes
      ? fuentes
          .split(/\n+/)
          .map((s) => s.trim())
          .filter(Boolean)
      : [];

    const parsed = actLines.map((line, i) =>
      this._parseLineaTarea(line, horarioDefault, zonaDefault, fuenteLines[i]),
    );
    if (parsed.length > 0)
      return parsed.map((t, i) => ({ ...t, numero: i + 1 }));

    if (fuentes) {
      return fuenteLines.map((f, i) => ({
        numero: i + 1,
        hora: horarioDefault,
        descripcion: '—',
        ubicacion: zonaDefault,
        fuente: f,
      }));
    }

    return [
      {
        numero: 1,
        hora: horarioDefault,
        descripcion: '—',
        ubicacion: zonaDefault,
        fuente: '—',
      },
    ];
  }

  private _parseLineaTarea(
    line: string,
    horarioDefault: string,
    zonaDefault: string,
    fuenteFallback?: string,
  ): TareaMonitoreoPdf {
    const parts = line
      .split('|')
      .map((s) => s.trim())
      .filter(Boolean);
    if (parts.length >= 4) {
      return {
        numero: 0,
        hora: parts[0],
        descripcion: parts[1],
        ubicacion: parts[2],
        fuente: parts[3],
      };
    }
    if (parts.length === 3) {
      return {
        numero: 0,
        hora: parts[0],
        descripcion: parts[1],
        ubicacion: parts[2],
        fuente: fuenteFallback ?? '—',
      };
    }
    return {
      numero: 0,
      hora: horarioDefault,
      descripcion: line,
      ubicacion: zonaDefault,
      fuente: fuenteFallback ?? '—',
    };
  }

  /** Regenera y devuelve el PDF FICHA DE CAMPO (2 páginas) de una ficha de monitoreo. */
  async descargarPdfPorFicha(fichaId: string, generadoPor?: string) {
    const [row] = await this.db
      .select({
        cadenaCustodiaId: fichasMonitoreo.cadenaCustodiaId,
        codigoCadena: fichasMonitoreo.codigoCadena,
        agenteNombre: nombreAgenteDeFicha,
        estado: fichasMonitoreo.estado,
      })
      .from(fichasMonitoreo)
      .innerJoin(
        agentesMonitoreo,
        eq(fichasMonitoreo.agenteId, agentesMonitoreo.id),
      )
      .where(eq(fichasMonitoreo.id, fichaId))
      .limit(1);

    if (!row) throw new NotFoundException('Ficha no encontrada');

    const esBorrador = row.estado === 'borrador';
    const plantilla = plantillaFichaCampoPorAgente(row.agenteNombre ?? '');
    if (!plantilla) {
      throw new NotFoundException(
        'Este agente no tiene plantilla de FICHA DE CAMPO.',
      );
    }

    if (plantilla === 'dosimetria') {
      const payload = await this._armarPdfDosimetria(fichaId, generadoPor);
      const buffer = await this.pdfService.generarDosimetria(payload);
      const slug = (payload.nombreColaborador ?? 'dosimetria')
        .normalize('NFD')
        .replace(/[̀-ͯ]/g, '')
        .replace(/[^a-zA-Z0-9]+/g, '_')
        .slice(0, 40);
      return {
        buffer,
        esBorrador,
        fileName: `Ficha_Campo_${payload.codigoEvaluacion}_${slug || 'dosimetria'}.pdf`,
      };
    }

    if (plantilla === 'agentes_quimicos') {
      const payload = await this._armarPdfAgentesQuimicos(fichaId, generadoPor);
      const buffer = await this.pdfService.generarAgentesQuimicos(payload);
      const slug = (payload.nombreColaborador ?? 'campo')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9]+/g, '_')
        .slice(0, 40);
      return {
        buffer,
        esBorrador,
        fileName: `Ficha_Campo_${payload.codigoEvaluacion}_${slug || 'campo'}.pdf`,
      };
    }

    if (plantilla === 'humos_metalicos') {
      const payload = await this._armarPdfHumosMetalicos(fichaId, generadoPor);
      const buffer = await this.pdfService.generarHumosMetalicos(payload);
      const slug = (payload.nombreColaborador ?? 'campo')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9]+/g, '_')
        .slice(0, 40);
      return {
        buffer,
        esBorrador,
        fileName: `Ficha_Campo_${payload.codigoEvaluacion}_${slug || 'campo'}.pdf`,
      };
    }

    if (plantilla === 'gases') {
      const payload = await this._armarPdfGases(fichaId, generadoPor);
      const buffer = await this.pdfService.generarGases(payload);
      const slug = (payload.nombreColaborador ?? 'campo')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9]+/g, '_')
        .slice(0, 40);
      return {
        buffer,
        esBorrador,
        fileName: `Ficha_Campo_${payload.codigoEvaluacion}_${slug || 'campo'}.pdf`,
      };
    }

    if (plantilla === 'biologicos') {
      const { tipoBiologico, payload } = await this._armarPdfBiologicos(
        fichaId,
        generadoPor,
      );
      const buffer =
        tipoBiologico === 'aire'
          ? await this.pdfService.generarBiologicosAire(
              payload as BiologicosAireFichaPdfData,
            )
          : await this.pdfService.generarBiologicos(
              payload as BiologicosFichaPdfData,
            );
      const slug = (payload.zonaEvaluada ?? 'biologicos')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9]+/g, '_')
        .slice(0, 40);
      return {
        buffer,
        esBorrador,
        fileName: `Ficha_Campo_${payload.codigoEvaluacion}_${slug || 'biologicos'}.pdf`,
      };
    }

    if (plantilla === 'estres_termico_calor') {
      const payload = await this._armarPdfEstresTermicoCalor(
        fichaId,
        generadoPor,
      );
      const buffer = await this.pdfService.generarEstresTermicoCalor(payload);
      const slug = (payload.nombreColaborador ?? 'estres_termico')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9]+/g, '_')
        .slice(0, 40);
      return {
        buffer,
        esBorrador,
        fileName: `Ficha_Campo_${payload.codigoEvaluacion}_${slug || 'estres_termico'}.pdf`,
      };
    }

    if (plantilla === 'estres_termico_frio') {
      const payload = await this._armarPdfEstresTermicoFrio(
        fichaId,
        generadoPor,
      );
      const buffer = await this.pdfService.generarEstresTermicoFrio(payload);
      const slug = (payload.nombreColaborador ?? 'estres_termico_frio')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9]+/g, '_')
        .slice(0, 40);
      return {
        buffer,
        esBorrador,
        fileName: `Ficha_Campo_${payload.codigoEvaluacion}_${slug || 'estres_termico_frio'}.pdf`,
      };
    }

    if (plantilla === 'factores_disergonomicos') {
      const [fichaCheck] = await this.db
        .select({ datosAgente: fichasMonitoreo.datosAgente })
        .from(fichasMonitoreo)
        .where(eq(fichasMonitoreo.id, fichaId))
        .limit(1);
      const datosTipo = (fichaCheck?.datosAgente ?? {}) as Record<
        string,
        unknown
      >;
      const esPantallas = datosTipo['tipoDisergonomico'] === 'pantallas';

      if (esPantallas) {
        const payload = await this._armarPdfDisergonomicosPvd(
          fichaId,
          generadoPor,
        );
        const buffer = await this.pdfService.generarUsoPantallas(payload);
        const slug = (payload.nombreColaborador ?? 'pantallas_pvd')
          .normalize('NFD')
          .replace(/[\u0300-\u036f]/g, '')
          .replace(/[^a-zA-Z0-9]+/g, '_')
          .slice(0, 40);
        return {
          buffer,
          esBorrador,
          fileName: `Ficha_Campo_${payload.codigoEvaluacion}_${slug || 'pantallas_pvd'}.pdf`,
        };
      }

      const payload = await this._armarPdfDisergonomicos(fichaId, generadoPor);
      const buffer = await this.pdfService.generarDisergonomicos(payload);
      const slug = (payload.nombreColaborador ?? 'disergonomicos')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9]+/g, '_')
        .slice(0, 40);
      return {
        buffer,
        esBorrador,
        fileName: `Ficha_Campo_${payload.codigoEvaluacion}_${slug || 'disergonomicos'}.pdf`,
      };
    }

    if (plantilla === 'factores_psicosociales') {
      const payload = await this._armarPdfPsicosocial(fichaId, generadoPor);
      const buffer = await this.pdfService.generarPsicosocial(payload);
      const slug = (payload.nombreColaborador ?? 'psicosocial')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9]+/g, '_')
        .slice(0, 40);
      return {
        buffer,
        esBorrador,
        fileName: `Ficha_Campo_${payload.codigoEvaluacion}_${slug || 'psicosocial'}.pdf`,
      };
    }

    if (plantilla === 'iluminacion') {
      const payload = await this._armarPdfIluminacion(fichaId, generadoPor);
      const buffer = await this.pdfService.generarIluminacion(payload);
      const slug = (payload.zonaEvaluacion ?? 'iluminacion')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9]+/g, '_')
        .slice(0, 40);
      return {
        buffer,
        esBorrador,
        fileName: `Ficha_Campo_${payload.codigoEvaluacion}_${slug || 'iluminacion'}.pdf`,
      };
    }

    if (plantilla === 'radiacion_uv') {
      const payload = await this._armarPdfRadiacionUv(fichaId, generadoPor);
      const buffer = await this.pdfService.generarRadiacionUv(payload);
      const slug = (payload.zonaLabora ?? 'radiacion_uv')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9]+/g, '_')
        .slice(0, 40);
      return {
        buffer,
        esBorrador,
        fileName: `Ficha_Campo_${payload.codigoEvaluacion}_${slug || 'radiacion_uv'}.pdf`,
      };
    }

    if (plantilla === 'uso_pantallas') {
      const payload = await this._armarPdfUsoPantallas(fichaId, generadoPor);
      const buffer = await this.pdfService.generarUsoPantallas(payload);
      const slug = (payload.nombreColaborador ?? 'uso_pantallas')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9]+/g, '_')
        .slice(0, 40);
      return {
        buffer,
        esBorrador,
        fileName: `Ficha_Campo_${payload.codigoEvaluacion}_${slug || 'uso_pantallas'}.pdf`,
      };
    }

    if (plantilla === 'sonometria') {
      const payload = await this._armarPdfSonometria(fichaId, generadoPor);
      const buffer = await this.pdfService.generarSonometria(payload);
      const slug = (payload.areaEvaluada ?? 'sonometria')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9]+/g, '_')
        .slice(0, 40);
      return {
        buffer,
        esBorrador,
        fileName: `Ficha_Campo_${payload.codigoEvaluacion}_${slug || 'sonometria'}.pdf`,
      };
    }

    if (plantilla === 'vibracion_mano_brazo') {
      const payload = await this._armarPdfVibracionManoBrazo(
        fichaId,
        generadoPor,
      );
      const buffer = await this.pdfService.generarVibracionManoBrazo(payload);
      const slug = (payload.nombreColaborador ?? 'vibracion')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9]+/g, '_')
        .slice(0, 40);
      return {
        buffer,
        esBorrador,
        fileName: `Ficha_Campo_${payload.codigoEvaluacion}_${slug || 'vibracion'}.pdf`,
      };
    }

    if (plantilla === 'vibracion_cuerpo_completo') {
      const payload = await this._armarPdfVibracionCuerpoCompleto(
        fichaId,
        generadoPor,
      );
      const buffer =
        await this.pdfService.generarVibracionCuerpoCompleto(payload);
      const slug = (payload.nombreColaborador ?? 'vibracion')
        .normalize('NFD')
        .replace(/[\u0300-\u036f]/g, '')
        .replace(/[^a-zA-Z0-9]+/g, '_')
        .slice(0, 40);
      return {
        buffer,
        esBorrador,
        fileName: `Ficha_Campo_${payload.codigoEvaluacion}_${slug || 'vibracion'}.pdf`,
      };
    }

    if (!row.cadenaCustodiaId) {
      throw new NotFoundException(
        'Esta ficha aún no tiene FICHA DE CAMPO. Genérela desde Dosimetría → Guardar y generar reporte.',
      );
    }
    await this.regenerarPdfDesdeFicha(fichaId, generadoPor);
    const resultado = await this.descargarPdf(row.cadenaCustodiaId);
    return { ...resultado, esBorrador };
  }

  private async _armarPdfAgentesQuimicos(
    fichaId: string,
    generadoPor?: string,
  ): Promise<AgentesQuimicosFichaPdfData> {
    const [ficha] = await this.db
      .select()
      .from(fichasMonitoreo)
      .where(eq(fichasMonitoreo.id, fichaId))
      .limit(1);
    if (!ficha) throw new NotFoundException('Ficha no encontrada');

    const [agente] = await this.db
      .select({ nombre: agentesMonitoreo.nombre })
      .from(agentesMonitoreo)
      .where(eq(agentesMonitoreo.id, ficha.agenteId))
      .limit(1);

    const [ctx] = await this.db
      .select({
        proyectoNombre: proyectos.nombre,
        proyectoCodigo: proyectos.codigo,
        cliente: clientes.razonSocial,
        sede: sedesMineras.nombre,
      })
      .from(proyectos)
      .innerJoin(clientes, eq(proyectos.clienteId, clientes.id))
      .innerJoin(sedesMineras, eq(proyectos.sedeMineraId, sedesMineras.id))
      .where(eq(proyectos.id, ficha.proyectoId))
      .limit(1);

    const datos = (ficha.datosAgente ?? {}) as Record<string, unknown>;

    const [bomba] = ficha.equipoId
      ? await this.db
          .select({
            marca: equipos.marca,
            modelo: equipos.nombreModelo,
            serie: equipos.numeroSerie,
          })
          .from(equipos)
          .where(eq(equipos.id, ficha.equipoId))
          .limit(1)
      : [];

    const calibradorId =
      (datos['calibradorEquipoId'] as string | undefined) ?? null;
    const [calibrador] = calibradorId
      ? await this.db
          .select({
            marca: equipos.marca,
            modelo: equipos.nombreModelo,
            serie: equipos.numeroSerie,
          })
          .from(equipos)
          .where(eq(equipos.id, calibradorId))
          .limit(1)
      : [];

    const firmasRows = await this.db
      .select({
        rolFirmante: fichaFirmas.rolFirmante,
        nombreFirmante: fichaFirmas.nombreFirmante,
        firmaImagenUrl: fichaFirmas.firmaImagenUrl,
      })
      .from(fichaFirmas)
      .where(eq(fichaFirmas.fichaId, fichaId));

    const [archivoOk] = await this.db
      .select({ id: fichaArchivosEquipo.id })
      .from(fichaArchivosEquipo)
      .where(
        and(
          eq(fichaArchivosEquipo.fichaId, fichaId),
          eq(fichaArchivosEquipo.extraccionOk, true),
        ),
      )
      .limit(1);

    const fmtHora = (h: string) => (h ? h.slice(0, 5) : '—');
    const horaIni = fmtHora(String(ficha.horaInicio));
    const horaFin = fmtHora(String(ficha.horaFin));
    const horarioStored = String(datos['horarioTrabajo'] ?? '').trim();
    const horario = horarioStored || `${horaIni} - ${horaFin}`;
    const zona =
      (datos['ubicacion'] as string | undefined) ?? ficha.puntoMonitoreo ?? '—';

    const codigoEvaluacion = await this._obtenerOGenerarCodigo(
      fichaId,
      ficha.codigoCadena,
      ficha.proyectoId,
      ficha.agenteId,
    );

    const epp = (datos['proteccionRespiratoria'] ?? {}) as Record<
      string,
      unknown
    >;
    const cassettesRaw = datos['cassettes'];
    const cassettes: Array<{
      codigo: string;
      horaInicio: string;
      horaFin: string;
    }> = Array.isArray(cassettesRaw)
      ? cassettesRaw
          .map((c) => {
            const row = c as Record<string, unknown>;
            return {
              codigo: String(row['codigo'] ?? '').trim(),
              horaInicio: fmtHora(String(row['horaInicio'] ?? '')),
              horaFin: fmtHora(String(row['horaFin'] ?? '')),
            };
          })
          .filter(
            (c) =>
              c.codigo ||
              (c.horaInicio !== '—' && c.horaInicio) ||
              (c.horaFin !== '—' && c.horaFin),
          )
      : [];
    const cassetteLegacy = String(
      datos['codigoCassette'] ?? datos['cassette'] ?? '',
    ).trim();
    if (!cassettes.length && cassetteLegacy) {
      cassettes.push({ codigo: cassetteLegacy, horaInicio: horaIni, horaFin });
    }
    if (!cassettes.length) {
      cassettes.push({ codigo: '—', horaInicio: horaIni, horaFin });
    }

    // El bloque MONITORISTA del PDF debe salir con nombre tanto en borrador como
    // en ficha enviada a informes: firma capturada → dato guardado en la ficha →
    // usuario que la llenó en campo.
    const nombreMonitorista = await this._nombreMonitoristaFicha(
      firmasRows,
      datos,
      ficha.creadoPor,
    );

    return {
      codigoDocumento: codigoInformePorAgente(
        agente?.nombre ?? 'Sílice',
        numeroProyectoDeCodigo(codigoEvaluacion),
      ),
      versionDocumento: '01',
      fechaDocumento: this._fechaDocumentoFicha(ficha),
      codigoEvaluacion,
      agenteEvaluado:
        String(datos['agenteEvaluadoCorto'] ?? '').trim() ||
        agente?.nombre ||
        'Sílice',
      empresa: String(datos['empresa'] ?? 'San Martin Contratistas Generales'),
      sede: ctx?.sede ?? '—',
      fechaCampo: String(ficha.fechaCampo),
      puestoTrabajo: ficha.puestoEvaluado,
      dni: ficha.dniEvaluado,
      nombreColaborador: ficha.nombreEvaluado,
      area: ficha.areaEvaluado,
      zonaLabora: zona,
      horarioTrabajo: horario,
      bombaMarcaModelo:
        [bomba?.marca, bomba?.modelo].filter(Boolean).join(' / ') || '—',
      bombaSerie: bomba?.serie ?? '—',
      calibradorMarcaModelo:
        [calibrador?.marca, calibrador?.modelo].filter(Boolean).join(' / ') ||
        '—',
      calibradorSerie:
        calibrador?.serie ?? String(datos['serieCalibrador'] ?? '—'),
      lmp:
        ficha.limitePermisible ??
        (datos['lmp'] != null ? String(datos['lmp']) : null),
      flujoEvaluacion:
        (datos['flujoEvaluacion'] as string | undefined) ??
        (datos['flujoMuestreo'] != null
          ? `${datos['flujoMuestreo']} L/min`
          : '2.5 L/min'),
      tiempoExposicion:
        (datos['tiempoExposicion'] as string | undefined) ??
        this._calcHorasExposicion(horaIni, horaFin),
      cassettes,
      codigoCassette: cassettes[0]?.codigo ?? '—',
      horaInicio: cassettes[0]?.horaInicio ?? horaIni,
      horaFin: cassettes[0]?.horaFin ?? horaFin,
      flujoPre: this._armarFlujoCalibracion(datos, 'pre'),
      flujoPost: this._armarFlujoCalibracion(datos, 'post'),
      flujoPromedio: this._calcFlujoPromedio(datos),
      tareas: this._armarTareasQuimico(datos, horario, zona),
      proteccionRespiratoria: {
        cuentaRespirador: Boolean(
          epp['cuentaRespirador'] ?? datos['cuentaRespirador'] ?? false,
        ),
        marcaModeloSerie: String(
          epp['marcaModeloSerie'] ??
            datos['respiradorMarca'] ??
            datos['respiradorModelo'] ??
            '—',
        ),
        frecuenciaCambio: String(
          epp['frecuenciaCambio'] ?? datos['respiradorFrecuencia'] ?? '—',
        ),
        cuentaFiltro: Boolean(
          epp['cuentaFiltro'] ?? datos['cuentaFiltro'] ?? false,
        ),
        filtroTipo: String(epp['filtroTipo'] ?? datos['filtroTipo'] ?? '—'),
        filtroCodigo: String(
          epp['filtroCodigo'] ?? datos['filtroCodigo'] ?? '—',
        ),
        filtroFrecuencia: String(
          epp['filtroFrecuencia'] ?? datos['filtroFrecuencia'] ?? '—',
        ),
        cuentaMascarilla: Boolean(
          epp['cuentaMascarilla'] ?? datos['cuentaMascarilla'] ?? false,
        ),
        mascarillaModelo: String(
          epp['mascarillaModelo'] ?? datos['mascarillaModelo'] ?? '—',
        ),
        mascarillaFrecuencia: String(
          epp['mascarillaFrecuencia'] ?? datos['mascarillaFrecuencia'] ?? '—',
        ),
        mascarillaMarcaSerie: String(epp['mascarillaMarcaSerie'] ?? '—'),
        cuentaOtros: Boolean(epp['cuentaOtros'] ?? false),
        otrosEspecifique: String(epp['otrosEspecifique'] ?? '—'),
        otrosMarcaSerie: String(epp['otrosMarcaSerie'] ?? '—'),
        otrosFrecuencia: String(epp['otrosFrecuencia'] ?? '—'),
      },
      fuenteExposicion: String(
        datos['fuenteExposicion'] ??
          datos['fuenteRuido'] ??
          datos['fuenteMaquina'] ??
          ficha.puntoMonitoreo ??
          '—',
      ),
      medidasControl: String(
        datos['medidasControl'] ??
          datos['observaciones'] ??
          ficha.notasCampo ??
          '—',
      ),
      monitorista: nombreMonitorista,
      firmas: await this._aplicarFirmaPredefinidaMonitorista(
        firmasRows.map((f) => ({
          rol: f.rolFirmante,
          etiqueta:
            f.rolFirmante === 'trabajador_evaluado'
              ? 'Colaborador'
              : f.rolFirmante === 'monitorista'
                ? 'Monitorista'
                : 'Responsable SOMA',
          nombre: f.nombreFirmante,
          firmaImagenUrl: imagenDeFicha(f.firmaImagenUrl, fichaId, 'firma'),
        })),
        nombreMonitorista,
      ),
      valoresDesdeArchivo: !!archivoOk,
      generadoEn: new Date().toISOString(),
      generadoPor: generadoPor?.trim() || undefined,
    };
  }

  private async _armarPdfHumosMetalicos(
    fichaId: string,
    generadoPor?: string,
  ): Promise<HumosMetalicosFichaPdfData> {
    const base = await this._armarPdfAgentesQuimicos(fichaId, generadoPor);
    const [ficha] = await this.db
      .select({
        datosAgente: fichasMonitoreo.datosAgente,
        fechaCampo: fichasMonitoreo.fechaCampo,
        createdAt: fichasMonitoreo.createdAt,
      })
      .from(fichasMonitoreo)
      .where(eq(fichasMonitoreo.id, fichaId))
      .limit(1);
    const datos = (ficha?.datosAgente ?? {}) as Record<string, unknown>;
    const epp = (datos['proteccionRespiratoria'] ?? {}) as Record<
      string,
      unknown
    >;
    const fmtHora = (h: string) => (h ? h.slice(0, 5) : '—');
    const horaIni = base.horaInicio;
    const horaFin = base.horaFin;
    const horario = `${horaIni} / ${horaFin}`;
    const zona = base.zonaLabora ?? '—';

    return {
      codigoDocumento: codigoInformePorAgente(
        'Humos Metálicos',
        numeroProyectoDeCodigo(base.codigoEvaluacion),
      ),
      versionDocumento: '01',
      fechaDocumento: this._fechaDocumentoFicha(ficha),
      codigoEvaluacion: base.codigoEvaluacion,
      agenteEvaluado: 'Humos metálicos',
      materialAporte: String(datos['materialAporte'] ?? '—'),
      metalBase: String(datos['metalBase'] ?? '—'),
      tareaMonitoreo: String(
        datos['tareaMonitoreo'] ?? datos['descripcionTarea'] ?? '—',
      ),
      tipoSoldadura: String(datos['tipoSoldadura'] ?? '—'),
      empresa: base.empresa,
      sede: base.sede,
      fechaCampo: base.fechaCampo,
      puestoTrabajo: base.puestoTrabajo,
      dni: base.dni,
      nombreColaborador: base.nombreColaborador,
      area: base.area,
      zonaLabora: base.zonaLabora,
      horarioTrabajo: horario,
      bombaMarcaModelo: base.bombaMarcaModelo,
      bombaSerie: base.bombaSerie,
      calibradorMarcaModelo: base.calibradorMarcaModelo,
      calibradorSerie: base.calibradorSerie,
      flujoEvaluacion: base.flujoEvaluacion,
      tiempoExposicion: base.tiempoExposicion,
      cassettes: base.cassettes,
      codigoCassette: base.codigoCassette,
      horaInicio: horaIni,
      horaFin,
      flujoPre: base.flujoPre,
      flujoPost: base.flujoPost,
      flujoPromedio: base.flujoPromedio,
      tareas: this._armarTareasHumosMetalicos(datos, horario, zona),
      proteccionRespiratoria: {
        ...base.proteccionRespiratoria,
        cuentaCaretaSoldar: Boolean(
          epp['cuentaCaretaSoldar'] ?? datos['cuentaCaretaSoldar'] ?? false,
        ),
        caretaMarcaModeloSerie: String(
          epp['caretaMarcaModeloSerie'] ??
            datos['caretaMarcaModeloSerie'] ??
            '—',
        ),
      },
      fuenteExposicion: base.fuenteExposicion,
      medidasControl: base.medidasControl,
      monitorista: base.monitorista,
      firmas: base.firmas,
      // Solo con evidencia visual o análisis gráfico la ficha usa una hoja 2.
      fotos: await this._obtenerEvidenciaVisual(fichaId),
      graficaCsvUrl: await this._obtenerGraficaCsv(fichaId),
      valoresDesdeArchivo: base.valoresDesdeArchivo,
      generadoEn: base.generadoEn,
      generadoPor: base.generadoPor,
    };
  }

  private _armarTareasHumosMetalicos(
    datos: Record<string, unknown>,
    horarioDefault: string,
    zonaDefault: string,
  ): TareaHumosMetalicosPdf[] {
    const fmtHora = (h: string) => (h ? h.slice(0, 5) : '—');
    const raw = datos['tareasMonitoreo'];
    if (Array.isArray(raw) && raw.length > 0) {
      return raw.map((t, i) => {
        const row = t as Record<string, unknown>;
        const hi = String(row['horaInicio'] ?? '').trim();
        const hf = String(row['horaFin'] ?? '').trim();
        const horaLegacy = String(row['hora'] ?? '').trim();
        const hora =
          hi && hf
            ? `${fmtHora(hi)} - ${fmtHora(hf)}`
            : horaLegacy || horarioDefault;
        return {
          numero: Number(row['numero'] ?? i + 1),
          hora,
          descripcion: String(row['descripcion'] ?? '—'),
          ubicacion: String(row['ubicacion'] ?? zonaDefault),
        };
      });
    }
    return Array.from({ length: 4 }, (_, i) => ({
      numero: i + 1,
      hora: '',
      descripcion: '',
      ubicacion: '',
    }));
  }

  private async _armarPdfBiologicos(
    fichaId: string,
    generadoPor?: string,
  ): Promise<
    | { tipoBiologico: 'superficie'; payload: BiologicosFichaPdfData }
    | { tipoBiologico: 'aire'; payload: BiologicosAireFichaPdfData }
  > {
    const [ficha] = await this.db
      .select()
      .from(fichasMonitoreo)
      .where(eq(fichasMonitoreo.id, fichaId))
      .limit(1);
    if (!ficha) throw new NotFoundException('Ficha no encontrada');

    const [ctx] = await this.db
      .select({
        proyectoCodigo: proyectos.codigo,
        sede: sedesMineras.nombre,
      })
      .from(proyectos)
      .innerJoin(sedesMineras, eq(proyectos.sedeMineraId, sedesMineras.id))
      .where(eq(proyectos.id, ficha.proyectoId))
      .limit(1);

    const datos = (ficha.datosAgente ?? {}) as Record<string, unknown>;
    const tipoBiologico: 'superficie' | 'aire' =
      datos['tipoBiologico'] === 'aire' ? 'aire' : 'superficie';

    const firmasRows = await this.db
      .select({
        rolFirmante: fichaFirmas.rolFirmante,
        nombreFirmante: fichaFirmas.nombreFirmante,
        firmaImagenUrl: fichaFirmas.firmaImagenUrl,
      })
      .from(fichaFirmas)
      .where(eq(fichaFirmas.fichaId, fichaId));

    const fmtHora = (h: string) => (h ? h.slice(0, 5) : '—');
    const horarioStored = String(datos['horarioTrabajo'] ?? '').trim();
    const horario =
      horarioStored ||
      (ficha.horaInicio && ficha.horaFin
        ? `${fmtHora(String(ficha.horaInicio))} - ${fmtHora(String(ficha.horaFin))}`
        : '—');

    const subtipoBio = tipoBiologico === 'aire' ? 'AMB' : 'SUP';
    const codigoEvaluacion = await this._obtenerOGenerarCodigo(
      fichaId,
      ficha.codigoCadena,
      ficha.proyectoId,
      ficha.agenteId,
      subtipoBio,
    );

    const colaboradorNoAplica = Boolean(datos['colaboradorNoAplica']);
    const vacio = (s: string) =>
      !s.trim() || s.trim() === '—' || s.trim() === '---';

    // El bloque MONITORISTA del PDF debe salir con nombre tanto en borrador como
    // en ficha enviada a informes: firma capturada → dato guardado en la ficha →
    // usuario que la llenó en campo.
    const nombreMonitorista = await this._nombreMonitoristaFicha(
      firmasRows,
      datos,
      ficha.creadoPor,
    );

    const base = {
      codigoDocumento: codigoInformePorAgente(
        'Biológicos',
        numeroProyectoDeCodigo(codigoEvaluacion),
      ),
      versionDocumento: '01',
      fechaDocumento: this._fechaDocumentoFicha(ficha),
      codigoEvaluacion,
      empresa: String(datos['empresa'] ?? 'San Martin Contratistas Generales'),
      sede: ctx?.sede ?? '—',
      fechaCampo: String(ficha.fechaCampo),
      area: String(datos['area'] ?? ficha.areaEvaluado ?? '—'),
      zonaEvaluada: String(
        datos['zonaEvaluada'] ?? ficha.puntoMonitoreo ?? '—',
      ),
      horarioTrabajo: horario,
      puestoTrabajo: colaboradorNoAplica ? '—' : ficha.puestoEvaluado,
      dni: colaboradorNoAplica ? '—' : ficha.dniEvaluado,
      nombreColaborador: colaboradorNoAplica
        ? 'NO APLICA'
        : ficha.nombreEvaluado,
      colaboradorNoAplica,
      ventilacion: String(datos['ventilacion'] ?? '—'),
      descripcionAmbiente: String(datos['descripcionAmbiente'] ?? '—'),
      detallesDesinfeccion: String(datos['detallesDesinfeccion'] ?? '—'),
      observaciones: String(datos['observaciones'] ?? ficha.notasCampo ?? '—'),
      monitorista: nombreMonitorista,
      firmas: await this._aplicarFirmaPredefinidaMonitorista(
        firmasRows.map((f) => ({
          rol: f.rolFirmante,
          etiqueta:
            f.rolFirmante === 'trabajador_evaluado'
              ? 'Colaborador'
              : f.rolFirmante === 'monitorista'
                ? 'Monitorista'
                : 'Responsable SOMA',
          nombre: f.nombreFirmante,
          firmaImagenUrl: imagenDeFicha(f.firmaImagenUrl, fichaId, 'firma'),
        })),
        nombreMonitorista,
      ),
      generadoEn: new Date().toISOString(),
      generadoPor: generadoPor?.trim() || undefined,
    };

    if (tipoBiologico === 'aire') {
      const rawMuestras = datos['muestrasAire'];
      const muestras: FilaMuestraBiologicosAirePdf[] = Array.isArray(
        rawMuestras,
      )
        ? rawMuestras.map((m, i) => {
            const row = m as Record<string, unknown>;
            const hi = String(row['hora'] ?? '').trim();
            return {
              numero: Number(row['numero'] ?? i + 1),
              cantidad: vacio(String(row['cantidad'] ?? ''))
                ? '---'
                : String(row['cantidad']),
              hora: vacio(hi) ? '---' : hi.slice(0, 5),
              tipoMuestreo: vacio(String(row['tipoMuestreo'] ?? ''))
                ? '---'
                : String(row['tipoMuestreo']),
              codigoMuestra: vacio(String(row['codigoMuestra'] ?? ''))
                ? '---'
                : String(row['codigoMuestra']),
              mohos: Boolean(row['mohos']),
              levaduras: Boolean(row['levaduras']),
              aerobiosMesofilos: Boolean(row['aerobiosMesofilos']),
            };
          })
        : [];
      while (muestras.length < 4) {
        muestras.push({
          numero: muestras.length + 1,
          cantidad: '---',
          hora: '---',
          tipoMuestreo: '---',
          codigoMuestra: '---',
          mohos: false,
          levaduras: false,
          aerobiosMesofilos: false,
        });
      }
      return {
        tipoBiologico,
        payload: { ...base, muestras: muestras.slice(0, 4) },
      };
    }

    const rawMuestras = datos['muestras'];
    const muestras: FilaMuestraBiologicosPdf[] = Array.isArray(rawMuestras)
      ? rawMuestras.map((m, i) => {
          const row = m as Record<string, unknown>;
          const hi = String(row['hora'] ?? '').trim();
          return {
            numero: Number(row['numero'] ?? i + 1),
            cantidad: vacio(String(row['cantidad'] ?? ''))
              ? '---'
              : String(row['cantidad']),
            hora: vacio(hi) ? '---' : hi.slice(0, 5),
            tipoMuestreo: vacio(String(row['tipoMuestreo'] ?? ''))
              ? '---'
              : String(row['tipoMuestreo']),
            codigoMuestra: vacio(String(row['codigoMuestra'] ?? ''))
              ? '---'
              : String(row['codigoMuestra']),
            eColi: Boolean(row['eColi']),
            salmonella: Boolean(row['salmonella']),
          };
        })
      : [];
    while (muestras.length < 4) {
      muestras.push({
        numero: muestras.length + 1,
        cantidad: '---',
        hora: '---',
        tipoMuestreo: '---',
        codigoMuestra: '---',
        eColi: false,
        salmonella: false,
      });
    }

    return {
      tipoBiologico,
      payload: { ...base, muestras: muestras.slice(0, 4) },
    };
  }

  private _parseMedidaTermica(raw: unknown): MedidaTermicaPdf {
    const row = (raw ?? {}) as Record<string, unknown>;
    return {
      tg: String(row['tg'] ?? '—'),
      tbh: String(row['tbh'] ?? '—'),
      ta: String(row['ta'] ?? '—'),
      humedad: String(row['humedad'] ?? '—'),
      viento: String(row['viento'] ?? '—'),
    };
  }

  private _parseZonaMediciones(raw: unknown): ZonaMedicionesTermicasPdf {
    const z = (raw ?? {}) as Record<string, unknown>;
    const dePie = (z['dePie'] ?? {}) as Record<string, unknown>;
    const sentado = (z['sentado'] ?? {}) as Record<string, unknown>;
    return {
      dePie: {
        cabeza: this._parseMedidaTermica(dePie['cabeza']),
        abdomen: this._parseMedidaTermica(dePie['abdomen']),
        tobillos: this._parseMedidaTermica(dePie['tobillos']),
      },
      sentado: {
        cabeza: this._parseMedidaTermica(sentado['cabeza']),
        abdomen: this._parseMedidaTermica(sentado['abdomen']),
        tobillos: this._parseMedidaTermica(sentado['tobillos']),
      },
    };
  }

  private async _armarPdfEstresTermicoCalor(
    fichaId: string,
    generadoPor?: string,
  ): Promise<EstresTermicoCalorFichaPdfData> {
    const [ficha] = await this.db
      .select()
      .from(fichasMonitoreo)
      .where(eq(fichasMonitoreo.id, fichaId))
      .limit(1);
    if (!ficha) throw new NotFoundException('Ficha no encontrada');

    const [ctx] = await this.db
      .select({
        proyectoCodigo: proyectos.codigo,
        sede: sedesMineras.nombre,
      })
      .from(proyectos)
      .innerJoin(sedesMineras, eq(proyectos.sedeMineraId, sedesMineras.id))
      .where(eq(proyectos.id, ficha.proyectoId))
      .limit(1);

    const datos = (ficha.datosAgente ?? {}) as Record<string, unknown>;

    const [equipo] = ficha.equipoId
      ? await this.db
          .select({
            marca: equipos.marca,
            modelo: equipos.nombreModelo,
            serie: equipos.numeroSerie,
          })
          .from(equipos)
          .where(eq(equipos.id, ficha.equipoId))
          .limit(1)
      : [];

    const firmasRows = await this.db
      .select({
        rolFirmante: fichaFirmas.rolFirmante,
        nombreFirmante: fichaFirmas.nombreFirmante,
        firmaImagenUrl: fichaFirmas.firmaImagenUrl,
      })
      .from(fichaFirmas)
      .where(eq(fichaFirmas.fichaId, fichaId));

    const [archivoOk] = await this.db
      .select({ id: fichaArchivosEquipo.id })
      .from(fichaArchivosEquipo)
      .where(
        and(
          eq(fichaArchivosEquipo.fichaId, fichaId),
          eq(fichaArchivosEquipo.extraccionOk, true),
        ),
      )
      .limit(1);

    const fmtHora = (h: string) => (h ? h.slice(0, 5) : '—');
    const horaIniTrab = fmtHora(String(ficha.horaInicio));
    const horaFinTrab = fmtHora(String(ficha.horaFin));
    const horario = `${horaIniTrab} / ${horaFinTrab}`;
    const zona =
      (datos['zonaLabora'] as string | undefined) ??
      ficha.puntoMonitoreo ??
      '—';

    const codigoEvaluacion = await this._obtenerOGenerarCodigo(
      fichaId,
      ficha.codigoCadena,
      ficha.proyectoId,
      ficha.agenteId,
    );

    const pos = (datos['posicionMovimiento'] ?? {}) as Record<string, unknown>;
    const tipoTrabajo = (datos['tipoTrabajo'] ?? {}) as Record<string, unknown>;
    const tipoPrenda = (datos['tipoPrenda'] ?? {}) as Record<string, unknown>;
    const lugar = (datos['lugarActividad'] ?? {}) as Record<string, unknown>;
    const hidratacion = (datos['hidratacion'] ?? {}) as Record<string, unknown>;
    const obs = (datos['observaciones'] ?? {}) as Record<string, unknown>;

    const rawActividades = datos['actividades'];
    const actividades: ActividadEtPdf[] = Array.isArray(rawActividades)
      ? rawActividades.map((a, i) => {
          const row = a as Record<string, unknown>;
          return {
            numero: Number(row['numero'] ?? i + 1),
            descripcion: String(row['descripcion'] ?? '—'),
            ubicacion: String(row['ubicacion'] ?? '—'),
            tiempo: String(row['tiempo'] ?? '—'),
          };
        })
      : [];
    while (actividades.length < 4) {
      actividades.push({
        numero: actividades.length + 1,
        descripcion: '—',
        ubicacion: '—',
        tiempo: '—',
      });
    }

    // El bloque MONITORISTA del PDF debe salir con nombre tanto en borrador como
    // en ficha enviada a informes: firma capturada → dato guardado en la ficha →
    // usuario que la llenó en campo.
    const nombreMonitorista = await this._nombreMonitoristaFicha(
      firmasRows,
      datos,
      ficha.creadoPor,
    );

    return {
      codigoDocumento: codigoInformePorAgente(
        'Estrés Térmico por Calor',
        numeroProyectoDeCodigo(codigoEvaluacion),
      ),
      versionDocumento: '01',
      fechaDocumento: this._fechaDocumentoFicha(ficha),
      codigoEvaluacion,
      empresa: String(datos['empresa'] ?? 'San Martin Contratistas Generales'),
      sede: ctx?.sede ?? '—',
      fechaCampo: String(ficha.fechaCampo),
      puestoTrabajo: ficha.puestoEvaluado,
      dni: ficha.dniEvaluado,
      nombreColaborador: ficha.nombreEvaluado,
      area: ficha.areaEvaluado,
      zonaLabora: zona,
      horarioTrabajo: horario,
      equipoMarcaModelo:
        [equipo?.marca, equipo?.modelo].filter(Boolean).join(' / ') || '—',
      equipoSerie: equipo?.serie ?? String(datos['serieEquipo'] ?? '—'),
      horaMonitoreoInicio: fmtHora(String(datos['horaMonitoreoInicio'] ?? '')),
      horaMonitoreoFin: fmtHora(String(datos['horaMonitoreoFin'] ?? '')),
      aclimatado: datos['aclimatado'] !== false,
      posicion: {
        sentado: Boolean(pos['sentado']),
        andando: Boolean(pos['andando']),
        dePie: Boolean(pos['dePie']),
        subidaPendiente: Boolean(pos['subidaPendiente']),
      },
      tipoTrabajo: {
        manual: Boolean(tipoTrabajo['manual']),
        unBrazo: Boolean(tipoTrabajo['unBrazo']),
        dosBrazos: Boolean(tipoTrabajo['dosBrazos']),
        cuerpo: Boolean(tipoTrabajo['cuerpo']),
      },
      tipoPrenda: {
        mangaLarga: Boolean(tipoPrenda['mangaLarga']),
        mamelucos: Boolean(tipoPrenda['mamelucos']),
        dobleTejido: Boolean(tipoPrenda['dobleTejido']),
        barreraVapor: Boolean(tipoPrenda['barreraVapor']),
        pocoPoroso: Boolean(tipoPrenda['pocoPoroso']),
        otros: String(tipoPrenda['otros'] ?? ''),
      },
      prendasAdicionales: String(datos['prendasAdicionales'] ?? '—'),
      bajoTecho: Boolean(lugar['bajoTecho']),
      cargaSolar: Boolean(lugar['cargaSolar']),
      hidratacionTipo: String(hidratacion['tipo'] ?? '—'),
      hidratacionFrecuencia: String(hidratacion['frecuencia'] ?? '—'),
      actividades: actividades.slice(0, 4),
      descripcionAmbiente: String(datos['descripcionAmbiente'] ?? '—'),
      trabajoDescansoPct: String(
        obs['trabajoDescansoPct'] ?? datos['trabajoDescansoPct'] ?? '—',
      ),
      zonaDescanso: String(obs['zonaDescanso'] ?? datos['zonaDescanso'] ?? '—'),
      medicionesLabor: this._parseZonaMediciones(datos['medicionesLabor']),
      medicionesDescanso: this._parseZonaMediciones(
        datos['medicionesDescanso'],
      ),
      monitorista: nombreMonitorista,
      firmas: await this._aplicarFirmaPredefinidaMonitorista(
        firmasRows.map((f) => ({
          rol: f.rolFirmante,
          etiqueta:
            f.rolFirmante === 'trabajador_evaluado'
              ? 'Colaborador'
              : f.rolFirmante === 'monitorista'
                ? 'Monitorista'
                : 'Responsable SOMA',
          nombre: f.nombreFirmante,
          firmaImagenUrl: imagenDeFicha(f.firmaImagenUrl, fichaId, 'firma'),
        })),
        nombreMonitorista,
      ),
      valoresDesdeArchivo: !!archivoOk,
      generadoEn: new Date().toISOString(),
      generadoPor: generadoPor?.trim() || undefined,
    };
  }

  private async _armarPdfEstresTermicoFrio(
    fichaId: string,
    generadoPor?: string,
  ): Promise<EstresTermicoFrioFichaPdfData> {
    const [ficha] = await this.db
      .select()
      .from(fichasMonitoreo)
      .where(eq(fichasMonitoreo.id, fichaId))
      .limit(1);
    if (!ficha) throw new NotFoundException('Ficha no encontrada');

    const [ctx] = await this.db
      .select({
        proyectoCodigo: proyectos.codigo,
        sede: sedesMineras.nombre,
      })
      .from(proyectos)
      .innerJoin(sedesMineras, eq(proyectos.sedeMineraId, sedesMineras.id))
      .where(eq(proyectos.id, ficha.proyectoId))
      .limit(1);

    const datos = (ficha.datosAgente ?? {}) as Record<string, unknown>;

    const [equipo1] = ficha.equipoId
      ? await this.db
          .select({
            marca: equipos.marca,
            modelo: equipos.nombreModelo,
            serie: equipos.numeroSerie,
          })
          .from(equipos)
          .where(eq(equipos.id, ficha.equipoId))
          .limit(1)
      : [];

    const equipo2Id = (datos['equipo2Id'] as string | undefined) ?? null;
    const [equipo2] = equipo2Id
      ? await this.db
          .select({
            marca: equipos.marca,
            modelo: equipos.nombreModelo,
            serie: equipos.numeroSerie,
          })
          .from(equipos)
          .where(eq(equipos.id, equipo2Id))
          .limit(1)
      : [];

    const firmasRows = await this.db
      .select({
        rolFirmante: fichaFirmas.rolFirmante,
        nombreFirmante: fichaFirmas.nombreFirmante,
        firmaImagenUrl: fichaFirmas.firmaImagenUrl,
      })
      .from(fichaFirmas)
      .where(eq(fichaFirmas.fichaId, fichaId));

    const [archivoOk] = await this.db
      .select({ id: fichaArchivosEquipo.id })
      .from(fichaArchivosEquipo)
      .where(
        and(
          eq(fichaArchivosEquipo.fichaId, fichaId),
          eq(fichaArchivosEquipo.extraccionOk, true),
        ),
      )
      .limit(1);

    const fmtHora = (h: string) => (h ? h.slice(0, 5) : '—');
    const horaIni = fmtHora(String(ficha.horaInicio));
    const horaFin = fmtHora(String(ficha.horaFin));
    const horario = `${horaIni} / ${horaFin}`;
    const zona =
      (datos['zonaLabora'] as string | undefined) ??
      ficha.puntoMonitoreo ??
      '—';

    const codigoEvaluacion = await this._obtenerOGenerarCodigo(
      fichaId,
      ficha.codigoCadena,
      ficha.proyectoId,
      ficha.agenteId,
    );

    const rawMediciones = datos['mediciones'];
    const mediciones: Array<{
      item: string;
      actividad: string;
      tasaMetabolica: string;
      ta: string;
      tg: string;
      v: string;
      hr: string;
    }> = Array.isArray(rawMediciones)
      ? rawMediciones.map((m, i) => {
          const row = m as Record<string, unknown>;
          // tasaMetabolica puede venir como valor numérico resuelto (campo nuevo) o como descripción
          const tasaMetabolica =
            row['tasaMetabolica'] != null &&
            String(row['tasaMetabolica']).trim() !== ''
              ? String(row['tasaMetabolica'])
              : '';
          return {
            item: String(row['item'] ?? i + 1),
            actividad: String(row['actividad'] ?? ''),
            tasaMetabolica,
            ta: String(row['ta'] ?? ''),
            tg: String(row['tg'] ?? ''),
            v: String(row['v'] ?? ''),
            hr: String(row['hr'] ?? ''),
          };
        })
      : [];
    while (mediciones.length < 6) {
      mediciones.push({
        item: String(mediciones.length + 1),
        actividad: '',
        tasaMetabolica: '',
        ta: '',
        tg: '',
        v: '',
        hr: '',
      });
    }

    // El bloque MONITORISTA del PDF debe salir con nombre tanto en borrador como
    // en ficha enviada a informes: firma capturada → dato guardado en la ficha →
    // usuario que la llenó en campo.
    const nombreMonitorista = await this._nombreMonitoristaFicha(
      firmasRows,
      datos,
      ficha.creadoPor,
    );

    return {
      codigoDocumento: codigoInformePorAgente(
        'Estrés Térmico por Frío',
        numeroProyectoDeCodigo(codigoEvaluacion),
      ),
      versionDocumento: '01',
      fechaDocumento: this._fechaDocumentoFicha(ficha),
      codigoEvaluacion,
      empresa: String(datos['empresa'] ?? 'San Martin Contratistas Generales'),
      sede: ctx?.sede ?? '—',
      fechaCampo: String(ficha.fechaCampo),
      puestoTrabajo: ficha.puestoEvaluado,
      dni: ficha.dniEvaluado,
      nombreColaborador: ficha.nombreEvaluado,
      area: ficha.areaEvaluado,
      zonaLabora: zona,
      horarioTrabajo: horario,
      equipo1: equipo1
        ? {
            marcaModelo:
              [equipo1.marca, equipo1.modelo].filter(Boolean).join(' / ') ||
              '—',
            serie: equipo1.serie ?? '—',
          }
        : null,
      equipo2: equipo2
        ? {
            marcaModelo:
              [equipo2.marca, equipo2.modelo].filter(Boolean).join(' / ') ||
              '—',
            serie: equipo2.serie ?? '—',
          }
        : null,
      horaInicioMonitoreo: fmtHora(String(datos['horaInicioMonitoreo'] ?? '')),
      horaFinMonitoreo: fmtHora(String(datos['horaFinMonitoreo'] ?? '')),
      tasaMetabolicaWm2: String(datos['tasaMetabolicaWm2'] ?? '—'),
      icl: String(datos['icl'] ?? datos['iclValor'] ?? '—'),
      condicionesAtmosfericas: String(datos['condicionesAtmosfericas'] ?? '—'),
      lugarActividad: String(datos['lugarActividad'] ?? '—'),
      condicionTecho: String(datos['condicionTecho'] ?? '—'),
      calefaccionTipo: String(datos['calefaccionTipo'] ?? '—'),
      calefaccionFrecuencia: String(datos['calefaccionFrecuencia'] ?? '—'),
      descripcionPrenda: String(datos['descripcionPrenda'] ?? '—'),
      partesNoCubiertas: String(datos['partesNoCubiertas'] ?? '—'),
      prendaExteriorExterior: String(datos['prendaExteriorExterior'] ?? '—'),
      actividadesRealizadas: String(datos['actividadesRealizadas'] ?? '—'),
      mediciones: mediciones.slice(0, 6),
      observaciones: String(datos['observaciones'] ?? ficha.notasCampo ?? '—'),
      monitorista: nombreMonitorista,
      firmas: await this._aplicarFirmaPredefinidaMonitorista(
        firmasRows.map((f) => ({
          rol: f.rolFirmante,
          etiqueta:
            f.rolFirmante === 'trabajador_evaluado'
              ? 'Colaborador'
              : f.rolFirmante === 'monitorista'
                ? 'Monitorista'
                : 'Responsable SOMA',
          nombre: f.nombreFirmante,
          firmaImagenUrl: imagenDeFicha(f.firmaImagenUrl, fichaId, 'firma'),
        })),
        nombreMonitorista,
      ),
      valoresDesdeArchivo: !!archivoOk,
      generadoEn: new Date().toISOString(),
      generadoPor: generadoPor?.trim() || undefined,
    };
  }

  private async _armarPdfDisergonomicos(
    fichaId: string,
    generadoPor?: string,
  ): Promise<DisergonomicosFichaPdfData> {
    const [ficha] = await this.db
      .select()
      .from(fichasMonitoreo)
      .where(eq(fichasMonitoreo.id, fichaId))
      .limit(1);
    if (!ficha) throw new NotFoundException('Ficha no encontrada');

    const [ctx] = await this.db
      .select({
        proyectoCodigo: proyectos.codigo,
        sede: sedesMineras.nombre,
      })
      .from(proyectos)
      .innerJoin(sedesMineras, eq(proyectos.sedeMineraId, sedesMineras.id))
      .where(eq(proyectos.id, ficha.proyectoId))
      .limit(1);

    const datos = (ficha.datosAgente ?? {}) as Record<string, unknown>;
    const respuestas = (datos['factoresRiesgo'] ?? {}) as Record<
      string,
      RespuestaFactorDisergonomico
    >;

    const firmasRows = await this.db
      .select({
        rolFirmante: fichaFirmas.rolFirmante,
        nombreFirmante: fichaFirmas.nombreFirmante,
        firmaImagenUrl: fichaFirmas.firmaImagenUrl,
      })
      .from(fichaFirmas)
      .where(eq(fichaFirmas.fichaId, fichaId));

    const [archivoOk] = await this.db
      .select({ id: fichaArchivosEquipo.id })
      .from(fichaArchivosEquipo)
      .where(
        and(
          eq(fichaArchivosEquipo.fichaId, fichaId),
          eq(fichaArchivosEquipo.extraccionOk, true),
        ),
      )
      .limit(1);

    const fmtHora = (h: string) => (h ? h.slice(0, 5) : '—');
    const horario = `${fmtHora(String(ficha.horaInicio))} / ${fmtHora(String(ficha.horaFin))}`;
    const zona =
      (datos['zonaLabora'] as string | undefined) ??
      ficha.puntoMonitoreo ??
      '—';

    const codigoEvaluacion = await this._obtenerOGenerarCodigo(
      fichaId,
      ficha.codigoCadena,
      ficha.proyectoId,
      ficha.agenteId,
    );

    const factores: FilaFactorDisergonomicoPdf[] = [];
    for (const grupo of FACTORES_DISERGONOMICOS) {
      grupo.items.forEach((item, idx) => {
        factores.push({
          factor: grupo.factor,
          texto: item.texto,
          respuesta: respuestas[item.id] ?? null,
          mergeFactor: idx > 0,
        });
      });
    }

    const rawTareas = datos['tareasPuesto'];
    const tareasPuesto = Array.isArray(rawTareas)
      ? rawTareas.map((t, i) => {
          const row = t as Record<string, unknown>;
          return {
            item: String(row['item'] ?? String(i + 1).padStart(2, '0')),
            descripcion: String(row['descripcion'] ?? ''),
            duracion: String(row['duracion'] ?? ''),
          };
        })
      : [];
    while (tareasPuesto.length < 5) {
      tareasPuesto.push({
        item: String(tareasPuesto.length + 1).padStart(2, '0'),
        descripcion: '',
        duracion: '',
      });
    }

    const rawPosturas = datos['posturasForzadas'];
    const posturasForzadas = Array.isArray(rawPosturas)
      ? rawPosturas.map((p) => {
          const row = p as Record<string, unknown>;
          return {
            observacion: String(row['observacion'] ?? ''),
            tiempo: String(row['tiempo'] ?? ''),
          };
        })
      : [];
    while (posturasForzadas.length < 4) {
      posturasForzadas.push({ observacion: '', tiempo: '' });
    }

    const tareasRepetitivas = (datos['tareasRepetitivas'] ?? {}) as Record<
      string,
      Record<string, string>
    >;
    const manipulacionCarga = (datos['manipulacionCarga'] ?? {}) as Record<
      string,
      string
    >;

    const rawMob = datos['mobiliarioHerramientas'];
    const mobiliarioHerramientas = Array.isArray(rawMob)
      ? rawMob.map((m, i) => {
          const row = m as Record<string, unknown>;
          return {
            numero: String(row['numero'] ?? String(i + 1).padStart(2, '0')),
            descripcion: String(row['descripcion'] ?? ''),
          };
        })
      : [];
    while (mobiliarioHerramientas.length < 4) {
      mobiliarioHerramientas.push({
        numero: String(mobiliarioHerramientas.length + 1).padStart(2, '0'),
        descripcion: '',
      });
    }

    // El bloque MONITORISTA del PDF debe salir con nombre tanto en borrador como
    // en ficha enviada a informes: firma capturada → dato guardado en la ficha →
    // usuario que la llenó en campo.
    const nombreMonitorista = await this._nombreMonitoristaFicha(
      firmasRows,
      datos,
      ficha.creadoPor,
    );

    return {
      codigoDocumento: codigoInformePorAgente(
        'F. Disergonómicos',
        numeroProyectoDeCodigo(codigoEvaluacion),
      ),
      versionDocumento: '01',
      fechaDocumento: this._fechaDocumentoFicha(ficha),
      codigoEvaluacion,
      empresa: String(datos['empresa'] ?? 'San Martin Contratistas Generales'),
      sede: ctx?.sede ?? '—',
      fechaCampo: String(ficha.fechaCampo),
      puestoTrabajo: ficha.puestoEvaluado,
      dni: ficha.dniEvaluado,
      nombreColaborador: ficha.nombreEvaluado,
      area: ficha.areaEvaluado,
      zonaLabora: zona,
      horarioTrabajo: horario,
      factores,
      tareasPuesto: tareasPuesto.slice(0, 5),
      descripcionAreaTrabajo: String(datos['descripcionAreaTrabajo'] ?? '—'),
      posturasForzadas: posturasForzadas.slice(0, 4),
      tareasRepetitivas,
      manipulacionCarga,
      mobiliarioHerramientas: mobiliarioHerramientas.slice(0, 4),
      monitorista: nombreMonitorista,
      firmas: await this._aplicarFirmaPredefinidaMonitorista(
        firmasRows.map((f) => ({
          rol: f.rolFirmante,
          etiqueta:
            f.rolFirmante === 'trabajador_evaluado'
              ? 'Colaborador'
              : f.rolFirmante === 'monitorista'
                ? 'Monitorista'
                : 'Jefe SSOMAC/Representante SM',
          nombre: f.nombreFirmante,
          firmaImagenUrl: imagenDeFicha(f.firmaImagenUrl, fichaId, 'firma'),
        })),
        nombreMonitorista,
      ),
      valoresDesdeArchivo: !!archivoOk,
      generadoEn: new Date().toISOString(),
      generadoPor: generadoPor?.trim() || undefined,
    };
  }

  private async _armarPdfDisergonomicosPvd(
    fichaId: string,
    generadoPor?: string,
  ): Promise<UsoPantallasFichaPdfData> {
    const [ficha] = await this.db
      .select()
      .from(fichasMonitoreo)
      .where(eq(fichasMonitoreo.id, fichaId))
      .limit(1);
    if (!ficha) throw new NotFoundException('Ficha no encontrada');

    const [ctx] = await this.db
      .select({
        proyectoCodigo: proyectos.codigo,
        sede: sedesMineras.nombre,
      })
      .from(proyectos)
      .innerJoin(sedesMineras, eq(proyectos.sedeMineraId, sedesMineras.id))
      .where(eq(proyectos.id, ficha.proyectoId))
      .limit(1);

    const datos = (ficha.datosAgente ?? {}) as Record<string, unknown>;

    const firmasRows = await this.db
      .select({
        rolFirmante: fichaFirmas.rolFirmante,
        nombreFirmante: fichaFirmas.nombreFirmante,
        firmaImagenUrl: fichaFirmas.firmaImagenUrl,
      })
      .from(fichaFirmas)
      .where(eq(fichaFirmas.fichaId, fichaId));

    const [archivoOk] = await this.db
      .select({ id: fichaArchivosEquipo.id })
      .from(fichaArchivosEquipo)
      .where(
        and(
          eq(fichaArchivosEquipo.fichaId, fichaId),
          eq(fichaArchivosEquipo.extraccionOk, true),
        ),
      )
      .limit(1);

    const fmtHora = (h: string) => (h ? h.slice(0, 5) : '—');
    const horario = `${fmtHora(String(ficha.horaInicio))} / ${fmtHora(String(ficha.horaFin))}`;
    const zona =
      (datos['zonaLabora'] as string | undefined) ??
      ficha.puntoMonitoreo ??
      '—';

    const codigoEvaluacion = await this._obtenerOGenerarCodigo(
      fichaId,
      ficha.codigoCadena,
      ficha.proyectoId,
      ficha.agenteId,
      'PVD',
    );

    const rawTareas = datos['tareasPuesto'];
    const tareasPuesto = Array.isArray(rawTareas)
      ? rawTareas.map((t, i) => {
          const row = t as Record<string, unknown>;
          return {
            item: String(row['item'] ?? String(i + 1).padStart(2, '0')),
            descripcion: String(row['descripcion'] ?? ''),
            duracion: String(row['duracion'] ?? ''),
          };
        })
      : [];
    while (tareasPuesto.length < 5) {
      tareasPuesto.push({
        item: String(tareasPuesto.length + 1).padStart(2, '0'),
        descripcion: '',
        duracion: '',
      });
    }

    const rawEvaluacion = datos['evaluacion'];
    const evaluacionObj =
      rawEvaluacion &&
      typeof rawEvaluacion === 'object' &&
      !Array.isArray(rawEvaluacion)
        ? (rawEvaluacion as Record<
            string,
            { respuesta?: string; observacion?: string }
          >)
        : {};

    const CATEGORIAS_PVD = [
      { categoria: 'ORDENADOR', prefijo: 'ordenador', total: 11 },
      { categoria: 'SILLA', prefijo: 'silla', total: 11 },
      { categoria: 'MESA', prefijo: 'mesa', total: 6 },
      { categoria: 'ACCESORIOS', prefijo: 'accesorios', total: 2 },
      { categoria: 'ENTORNO', prefijo: 'entorno', total: 6 },
      { categoria: 'ORGANIZACIONAL', prefijo: 'organizacional', total: 3 },
    ];

    const TEXTOS_PVD: Record<string, string[]> = {
      ordenador: [
        'El borde superior de la pantalla está por encima del nivel de los ojos del usuario.',
        'La distancia visual entre la pantalla y los ojos es <40 cm.',
        'La pantalla está situada frente al usuario.',
        'El teclado está frente al usuario.',
        'La inclinación del teclado es ajustable y/o permanece estable en la posición elegida.',
        'La distancia horizontal entre el borde frontal de la mesa y el del teclado es <10 cm.',
        'El tamaño de la pantalla (medido diagonalmente) es <35 cm. (14") para las tareas de lectura, o <42cm. (17") para las tareas con gráficos.',
        'El accionamiento del ratón puede ser modificado para adaptarlo a las personas zurdas.',
        'Al usar el ratón, puede apoyarse el antebrazo sobre la superficie de trabajo o se estira excesivamente el brazo.',
        'El trabajador tiene dificultad para leer la información de la pantalla debido al pequeño tamaño de los caracteres, a la inestabilidad de la imagen o al ajuste inadecuado del brillo y el contraste entre el fondo de la pantalla y los caracteres.',
        'El trabajador tiene dificultad para leer documentos (en papel) durante el trabajo con pantallas de visualización, debido a factores como el tamaño de los caracteres o el contraste entre los caracteres y el fondo del documento.',
      ],
      silla: [
        'Las partes de la silla accesibles al usuario tienen rebabas, salientes o acabados que pueden producir lesiones.',
        'La silla es estable y no se puede volcar al apoyarse sobre el borde del asiento, el respaldo o uno de los reposabrazos.',
        'El asiento o el respaldo están acolchadas o son de material transpirable.',
        'El asiento de la silla es giratorio.',
        'La base de la silla tiene 5 patas con ruedas.',
        'La altura del asiento es regulable estando sentado.',
        'La inclinación del respaldo es regulable estando sentado.',
        'La altura del borde superior del respaldo hasta el asiento es <36 cm.',
        'Cuando el trabajador apoya la espalda completamente en el respaldo, el borde del asiento le presiona la parte posterior de las piernas.',
        'La silla dispone de reposabrazos.',
        'Los reposabrazos impiden acercarse a la mesa (al tropezar con el borde de la mesa).',
      ],
      mesa: [
        'Los bordes y esquinas están redondeados o hay salientes que pueden producir lesiones.',
        'Hay cajones o traviesas bajo la parte central del tablero.',
        'La mesa tiene un acabado mate y color suave.',
        'La altura de la mesa está aproximadamente a la altura de los codos del usuario cuando está sentado.',
        'El espacio libre bajo la mesa tiene una anchura <60 cm o una altura <65 cm.',
        'La superficie del tablero principal es suficiente para colocar todos los elementos de trabajo y realizar la tarea cómodamente.',
      ],
      accesorios: [
        'El trabajador dispone de un reposapiés en caso necesario.',
        'Existe un soporte especial o atril para los documentos en las tareas que requieren la lectura frecuente de documentos.',
      ],
      entorno: [
        'Los trabajadores consideran que el nivel de iluminación es suficiente para realizar la tarea con comodidad.',
        'En el campo visual del trabajador hay fuentes de luz brillantes que producen deslumbramiento directo (luminaria, ventanas, lámparas, etc.)',
        'En el campo visual del trabajador hay reflejos que producen deslumbramiento indirecto (desde la pantalla, teclado, mesa, equipos, etc.)',
        'El nivel de ruido en la oficina es tan alto que altera la capacidad de comunicación o de concentración de los trabajadores.',
        'Los trabajadores consideran inadecuada la temperatura en el lugar de trabajo.',
        'En el entorno de la mesa donde está la silla del trabajador: La superficie libre mínima es <2m² o la distancia entre el borde frontal de la mesa y el obstáculo más cercano detrás del trabajador es <115 cm.',
      ],
      organizacional: [
        'El trabajo permite levantarse de vez en cuando y cambiar de actividad.',
        'El trabajador ha sido formado sobre los riesgos derivados de su trabajo y las medidas preventivas relacionadas con estos.',
        'El trabajador dispone de las instrucciones de uso de sus equipos de trabajo (equipo informático, silla de trabajo, etc.) para saber cómo ajustar su puesto.',
      ],
    };

    const evaluacion = CATEGORIAS_PVD.map((cat) => {
      const items: Array<{
        texto: string;
        respuesta: 'si' | 'no' | null;
        observacion: string;
      }> = [];
      const textos = TEXTOS_PVD[cat.prefijo] ?? [];
      for (let i = 1; i <= cat.total; i++) {
        const key = `${cat.prefijo}_${i}`;
        const entry = evaluacionObj[key];
        const resp = entry?.respuesta;
        items.push({
          texto: textos[i - 1] ?? '',
          respuesta: resp === 'si' || resp === 'no' ? resp : null,
          observacion: String(entry?.observacion ?? ''),
        });
      }
      return { categoria: cat.categoria, items };
    });

    // El bloque MONITORISTA del PDF debe salir con nombre tanto en borrador como
    // en ficha enviada a informes: firma capturada → dato guardado en la ficha →
    // usuario que la llenó en campo.
    const nombreMonitorista = await this._nombreMonitoristaFicha(
      firmasRows,
      datos,
      ficha.creadoPor,
    );

    return {
      codigoDocumento: codigoInformePorAgente(
        'F. Disergonómicos',
        numeroProyectoDeCodigo(codigoEvaluacion),
      ),
      versionDocumento: '01',
      fechaDocumento: this._fechaDocumentoFicha(ficha),
      codigoEvaluacion,
      empresa: String(datos['empresa'] ?? 'San Martin Contratistas Generales'),
      sede: ctx?.sede ?? '—',
      fechaCampo: String(ficha.fechaCampo),
      puestoTrabajo: ficha.puestoEvaluado,
      dni: ficha.dniEvaluado,
      nombreColaborador: ficha.nombreEvaluado,
      area: ficha.areaEvaluado,
      zonaLabora: zona,
      horarioTrabajo: horario,
      tareasPuesto: tareasPuesto.slice(0, 5),
      condicionesMobiliario: String(datos['condicionesMobiliario'] ?? '—'),
      observaciones: String(datos['observaciones'] ?? '—'),
      evaluacion,
      monitorista: nombreMonitorista,
      firmas: await this._aplicarFirmaPredefinidaMonitorista(
        firmasRows.map((f) => ({
          rol: f.rolFirmante,
          etiqueta:
            f.rolFirmante === 'trabajador_evaluado'
              ? 'Colaborador'
              : f.rolFirmante === 'monitorista'
                ? 'Proyectista'
                : 'Cliente',
          nombre: f.nombreFirmante,
          firmaImagenUrl: imagenDeFicha(f.firmaImagenUrl, fichaId, 'firma'),
        })),
        nombreMonitorista,
      ),
      valoresDesdeArchivo: !!archivoOk,
      generadoEn: new Date().toISOString(),
      generadoPor: generadoPor?.trim() || undefined,
    };
  }

  private async _armarPdfUsoPantallas(
    fichaId: string,
    generadoPor?: string,
  ): Promise<UsoPantallasFichaPdfData> {
    const [ficha] = await this.db
      .select()
      .from(fichasMonitoreo)
      .where(eq(fichasMonitoreo.id, fichaId))
      .limit(1);
    if (!ficha) throw new NotFoundException('Ficha no encontrada');

    const [ctx] = await this.db
      .select({
        proyectoCodigo: proyectos.codigo,
        sede: sedesMineras.nombre,
      })
      .from(proyectos)
      .innerJoin(sedesMineras, eq(proyectos.sedeMineraId, sedesMineras.id))
      .where(eq(proyectos.id, ficha.proyectoId))
      .limit(1);

    const datos = (ficha.datosAgente ?? {}) as Record<string, unknown>;

    const firmasRows = await this.db
      .select({
        rolFirmante: fichaFirmas.rolFirmante,
        nombreFirmante: fichaFirmas.nombreFirmante,
        firmaImagenUrl: fichaFirmas.firmaImagenUrl,
      })
      .from(fichaFirmas)
      .where(eq(fichaFirmas.fichaId, fichaId));

    const [archivoOk] = await this.db
      .select({ id: fichaArchivosEquipo.id })
      .from(fichaArchivosEquipo)
      .where(
        and(
          eq(fichaArchivosEquipo.fichaId, fichaId),
          eq(fichaArchivosEquipo.extraccionOk, true),
        ),
      )
      .limit(1);

    const fmtHora = (h: string) => (h ? h.slice(0, 5) : '—');
    const horario = `${fmtHora(String(ficha.horaInicio))} / ${fmtHora(String(ficha.horaFin))}`;
    const zona =
      (datos['zonaLabora'] as string | undefined) ??
      ficha.puntoMonitoreo ??
      '—';

    const codigoEvaluacion = await this._obtenerOGenerarCodigo(
      fichaId,
      ficha.codigoCadena,
      ficha.proyectoId,
      ficha.agenteId,
    );

    const rawTareas = datos['tareasPuesto'];
    const tareasPuesto = Array.isArray(rawTareas)
      ? rawTareas.map((t, i) => {
          const row = t as Record<string, unknown>;
          return {
            item: String(row['item'] ?? String(i + 1).padStart(2, '0')),
            descripcion: String(row['descripcion'] ?? ''),
            duracion: String(row['duracion'] ?? ''),
          };
        })
      : [];
    while (tareasPuesto.length < 5) {
      tareasPuesto.push({
        item: String(tareasPuesto.length + 1).padStart(2, '0'),
        descripcion: '',
        duracion: '',
      });
    }

    const rawEvaluacion = datos['evaluacion'];
    const evaluacion = Array.isArray(rawEvaluacion)
      ? rawEvaluacion.map((cat) => {
          const c = cat as Record<string, unknown>;
          const rawItems = c['items'];
          const items = Array.isArray(rawItems)
            ? rawItems.map((it) => {
                const item = it as Record<string, unknown>;
                return {
                  texto: String(item['texto'] ?? ''),
                  respuesta: ['si', 'no'].includes(String(item['respuesta']))
                    ? (String(item['respuesta']) as 'si' | 'no')
                    : null,
                  observacion: String(item['observacion'] ?? ''),
                };
              })
            : [];
          return {
            categoria: String(c['categoria'] ?? ''),
            items,
          };
        })
      : [];

    // El bloque MONITORISTA del PDF debe salir con nombre tanto en borrador como
    // en ficha enviada a informes: firma capturada → dato guardado en la ficha →
    // usuario que la llenó en campo.
    const nombreMonitorista = await this._nombreMonitoristaFicha(
      firmasRows,
      datos,
      ficha.creadoPor,
    );

    return {
      codigoDocumento: codigoInformePorAgente(
        'Uso de Pantallas',
        numeroProyectoDeCodigo(codigoEvaluacion),
      ),
      versionDocumento: '01',
      fechaDocumento: this._fechaDocumentoFicha(ficha),
      codigoEvaluacion,
      empresa: String(datos['empresa'] ?? 'San Martin Contratistas Generales'),
      sede: ctx?.sede ?? '—',
      fechaCampo: String(ficha.fechaCampo),
      puestoTrabajo: ficha.puestoEvaluado,
      dni: ficha.dniEvaluado,
      nombreColaborador: ficha.nombreEvaluado,
      area: ficha.areaEvaluado,
      zonaLabora: zona,
      horarioTrabajo: horario,
      tareasPuesto: tareasPuesto.slice(0, 5),
      condicionesMobiliario: String(datos['condicionesMobiliario'] ?? '—'),
      observaciones: String(datos['observaciones'] ?? '—'),
      evaluacion,
      monitorista: nombreMonitorista,
      firmas: await this._aplicarFirmaPredefinidaMonitorista(
        firmasRows.map((f) => ({
          rol: f.rolFirmante,
          etiqueta:
            f.rolFirmante === 'trabajador_evaluado'
              ? 'Colaborador'
              : f.rolFirmante === 'monitorista'
                ? 'Monitorista'
                : 'Jefe SSOMAC/Representante SM',
          nombre: f.nombreFirmante,
          firmaImagenUrl: imagenDeFicha(f.firmaImagenUrl, fichaId, 'firma'),
        })),
        nombreMonitorista,
      ),
      valoresDesdeArchivo: !!archivoOk,
      generadoEn: new Date().toISOString(),
      generadoPor: generadoPor?.trim() || undefined,
    };
  }

  private _mapRespuestasFrecuencia(
    preguntas: Array<{ id: string; texto: string }>,
    bloque: unknown,
  ): Array<{ id: string; texto: string; respuesta: EscalaFrecuencia }> {
    const obj = (bloque ?? {}) as Record<string, EscalaFrecuencia>;
    return preguntas.map((p) => ({
      id: p.id,
      texto: p.texto,
      respuesta: obj[p.id] ?? null,
    }));
  }

  private _mapRespuestasPreocupacion(
    bloque: unknown,
  ): Array<{ id: string; texto: string; respuesta: EscalaPreocupacion }> {
    const obj = (bloque ?? {}) as Record<string, EscalaPreocupacion>;
    return APARTADO_3.map((p) => ({
      id: p.id,
      texto: p.texto,
      respuesta: obj[p.id] ?? null,
    }));
  }

  private async _armarPdfPsicosocial(
    fichaId: string,
    generadoPor?: string,
  ): Promise<PsicosocialFichaPdfData> {
    const [ficha] = await this.db
      .select()
      .from(fichasMonitoreo)
      .where(eq(fichasMonitoreo.id, fichaId))
      .limit(1);
    if (!ficha) throw new NotFoundException('Ficha no encontrada');

    const [ctx] = await this.db
      .select({
        proyectoCodigo: proyectos.codigo,
        sede: sedesMineras.nombre,
      })
      .from(proyectos)
      .innerJoin(sedesMineras, eq(proyectos.sedeMineraId, sedesMineras.id))
      .where(eq(proyectos.id, ficha.proyectoId))
      .limit(1);

    const datos = (ficha.datosAgente ?? {}) as Record<string, unknown>;

    const firmasRows = await this.db
      .select({
        rolFirmante: fichaFirmas.rolFirmante,
        nombreFirmante: fichaFirmas.nombreFirmante,
        firmaImagenUrl: fichaFirmas.firmaImagenUrl,
      })
      .from(fichaFirmas)
      .where(eq(fichaFirmas.fichaId, fichaId));

    const [archivoOk] = await this.db
      .select({ id: fichaArchivosEquipo.id })
      .from(fichaArchivosEquipo)
      .where(
        and(
          eq(fichaArchivosEquipo.fichaId, fichaId),
          eq(fichaArchivosEquipo.extraccionOk, true),
        ),
      )
      .limit(1);

    const fmtHora = (h: string) => (h ? h.slice(0, 5) : '—');
    const horario = `${fmtHora(String(ficha.horaInicio))} / ${fmtHora(String(ficha.horaFin))}`;

    const codigoEvaluacion = await this._obtenerOGenerarCodigo(
      fichaId,
      ficha.codigoCadena,
      ficha.proyectoId,
      ficha.agenteId,
    );

    const nombreMonitorista = await this._nombreMonitoristaFicha(
      firmasRows,
      datos,
      ficha.creadoPor,
    );

    const rawTareas = datos['tareasPuesto'];
    const tareasPuesto = Array.isArray(rawTareas)
      ? rawTareas.map((t, i) => {
          const row = t as Record<string, unknown>;
          return {
            descripcion: String(row['descripcion'] ?? ''),
            duracionPct: String(row['duracionPct'] ?? row['duracion'] ?? ''),
          };
        })
      : [];
    while (tareasPuesto.length < 8) {
      tareasPuesto.push({ descripcion: '', duracionPct: '' });
    }

    return {
      codigoDocumento: codigoInformePorAgente(
        'F. Psicosociales',
        numeroProyectoDeCodigo(codigoEvaluacion),
      ),
      versionDocumento: '01',
      fechaDocumento: this._fechaDocumentoFicha(ficha),
      codigoEvaluacion,
      empresa: String(datos['empresa'] ?? 'San Martin Contratistas Generales'),
      sede: ctx?.sede ?? '—',
      fechaCampo: String(ficha.fechaCampo),
      area: ficha.areaEvaluado,
      puestoTrabajo: ficha.puestoEvaluado,
      horarioTrabajo: horario,
      dni: ficha.dniEvaluado,
      nombreColaborador: ficha.nombreEvaluado,
      tareasPuesto: tareasPuesto.slice(0, 8),
      apartado1: this._mapRespuestasFrecuencia(APARTADO_1, datos['apartado1']),
      apartado2: this._mapRespuestasFrecuencia(APARTADO_2, datos['apartado2']),
      apartado3: this._mapRespuestasPreocupacion(datos['apartado3']),
      apartado4: this._mapRespuestasFrecuencia(APARTADO_4, datos['apartado4']),
      apartado5TrabajoDomestico:
        (datos['apartado5TrabajoDomestico'] as OpcionTrabajoDomestico) ?? null,
      apartado5: this._mapRespuestasFrecuencia(
        APARTADO_5_DOMESTICO,
        datos['apartado5'],
      ),
      apartado6: this._mapRespuestasFrecuencia(APARTADO_6, datos['apartado6']),
      cambiosPuesto: String(datos['cambiosPuesto'] ?? ''),
      observacionesCuestionario: String(
        datos['observacionesCuestionario'] ?? '',
      ),
      monitorista: nombreMonitorista,
      firmas: await this._aplicarFirmaPredefinidaMonitorista(
        firmasRows.map((f) => ({
          rol: f.rolFirmante,
          etiqueta:
            f.rolFirmante === 'trabajador_evaluado'
              ? 'Colaborador'
              : f.rolFirmante === 'monitorista'
                ? 'Monitorista'
                : 'Jefe SSOMAC/Representante SM',
          nombre: f.nombreFirmante,
          firmaImagenUrl: imagenDeFicha(f.firmaImagenUrl, fichaId, 'firma'),
        })),
        nombreMonitorista,
      ),
      valoresDesdeArchivo: !!archivoOk,
      generadoEn: new Date().toISOString(),
      generadoPor: generadoPor?.trim() || undefined,
    };
  }

  private async _armarPdfIluminacion(
    fichaId: string,
    generadoPor?: string,
  ): Promise<IluminacionFichaPdfData> {
    const [ficha] = await this.db
      .select()
      .from(fichasMonitoreo)
      .where(eq(fichasMonitoreo.id, fichaId))
      .limit(1);
    if (!ficha) throw new NotFoundException('Ficha no encontrada');

    const [ctx] = await this.db
      .select({
        proyectoCodigo: proyectos.codigo,
        sede: sedesMineras.nombre,
      })
      .from(proyectos)
      .innerJoin(sedesMineras, eq(proyectos.sedeMineraId, sedesMineras.id))
      .where(eq(proyectos.id, ficha.proyectoId))
      .limit(1);

    const datos = (ficha.datosAgente ?? {}) as Record<string, unknown>;

    const [luxometro] = ficha.equipoId
      ? await this.db
          .select({
            marca: equipos.marca,
            modelo: equipos.nombreModelo,
            serie: equipos.numeroSerie,
          })
          .from(equipos)
          .where(eq(equipos.id, ficha.equipoId))
          .limit(1)
      : [];

    const firmasRows = await this.db
      .select({
        rolFirmante: fichaFirmas.rolFirmante,
        nombreFirmante: fichaFirmas.nombreFirmante,
        firmaImagenUrl: fichaFirmas.firmaImagenUrl,
      })
      .from(fichaFirmas)
      .where(eq(fichaFirmas.fichaId, fichaId));

    const [archivoOk] = await this.db
      .select({ id: fichaArchivosEquipo.id })
      .from(fichaArchivosEquipo)
      .where(
        and(
          eq(fichaArchivosEquipo.fichaId, fichaId),
          eq(fichaArchivosEquipo.extraccionOk, true),
        ),
      )
      .limit(1);

    const fmtHora = (h: string) => (h ? h.slice(0, 5) : '—');
    const horaIni = fmtHora(String(ficha.horaInicio));
    const horaFin = fmtHora(String(ficha.horaFin));

    const codigoEvaluacion = await this._obtenerOGenerarCodigo(
      fichaId,
      ficha.codigoCadena,
      ficha.proyectoId,
      ficha.agenteId,
    );

    const rawResultados = datos['resultados'];
    const resultados: FilaResultadoIluminacionPdf[] = Array.isArray(
      rawResultados,
    )
      ? rawResultados
          .map((r, i) => {
            const row = r as Record<string, unknown>;
            return {
              numero: String(row['numero'] ?? String(i + 1).padStart(2, '0')),
              max: String(row['max'] ?? ''),
              min: String(row['min'] ?? ''),
              avg: String(row['avg'] ?? ''),
              puntoReferencial: String(row['puntoReferencial'] ?? ''),
              observaciones: String(row['observaciones'] ?? ''),
            };
          })
          .filter((r) => {
            const vals = [
              r.max,
              r.min,
              r.avg,
              r.puntoReferencial,
              r.observaciones,
            ];
            return vals.some((v) => v !== '' && v !== '—');
          })
          .map((r, i) => ({ ...r, numero: String(i + 1).padStart(2, '0') }))
      : [];
    if (resultados.length === 0) {
      resultados.push({
        numero: '01',
        max: '',
        min: '',
        avg: '',
        puntoReferencial: '',
        observaciones: '',
      });
    }

    const rawPuestos = datos['puestosArea'];
    const puestosArea: FilaPuestoIluminacionPdf[] = Array.isArray(rawPuestos)
      ? rawPuestos.map((p) => {
          const row = p as Record<string, unknown>;
          return {
            puesto: String(row['puesto'] ?? ''),
            actividades: String(row['actividades'] ?? ''),
          };
        })
      : [];
    while (puestosArea.length < 4) {
      puestosArea.push({ puesto: '', actividades: '' });
    }

    const rawTipos = datos['tiposLuminaria'];
    const tiposMap = new Map<string, Record<string, unknown>>();
    if (Array.isArray(rawTipos)) {
      for (const t of rawTipos) {
        const row = t as Record<string, unknown>;
        tiposMap.set(String(row['key'] ?? ''), row);
      }
    }
    const tiposLuminaria: FilaTipoLuminariaPdf[] = TIPOS_LUMINARIA.map((t) => {
      const row = tiposMap.get(t.key) ?? {};
      return {
        key: t.key,
        label: t.label,
        seleccionado: Boolean(row['seleccionado']),
        observaciones: String(row['observaciones'] ?? ''),
        cantidad: String(row['cantidad'] ?? ''),
        especificar: String(row['especificar'] ?? ''),
      };
    });

    const ambRaw = (datos['descripcionAmbiente'] ?? {}) as Record<
      string,
      unknown
    >;

    // El bloque MONITORISTA del PDF debe salir con nombre tanto en borrador como
    // en ficha enviada a informes: firma capturada → dato guardado en la ficha →
    // usuario que la llenó en campo.
    const nombreMonitorista = await this._nombreMonitoristaFicha(
      firmasRows,
      datos,
      ficha.creadoPor,
    );

    return {
      codigoDocumento: codigoInformePorAgente(
        'Iluminación',
        numeroProyectoDeCodigo(codigoEvaluacion),
      ),
      versionDocumento: '01',
      fechaDocumento: this._fechaDocumentoFicha(ficha),
      codigoEvaluacion,
      empresa: String(datos['empresa'] ?? 'San Martin Contratistas Generales'),
      sede: ctx?.sede ?? '—',
      fechaCampo: String(ficha.fechaCampo),
      area: String(datos['area'] ?? ficha.areaEvaluado ?? '—'),
      zonaEvaluacion: String(
        datos['zonaEvaluacion'] ?? ficha.puntoMonitoreo ?? '—',
      ),
      luxometroMarcaModelo:
        [luxometro?.marca, luxometro?.modelo].filter(Boolean).join(' / ') ||
        '—',
      luxometroSerie: luxometro?.serie ?? '—',
      horaInicio: horaIni,
      horaFin,
      resultados,
      puestosArea: puestosArea.slice(0, 4),
      tiposLuminaria,
      descripcionAmbiente: {
        pared: String(ambRaw['pared'] ?? '—'),
        ventana: String(ambRaw['ventana'] ?? '—'),
        puerta: String(ambRaw['puerta'] ?? '—'),
        observaciones: String(ambRaw['observaciones'] ?? '—'),
      },
      graficoReferencialUrl: imagenDeFicha(
        datos['graficoReferencialUrl'],
        fichaId,
        'grafico',
      ),
      monitorista: nombreMonitorista,
      firmas: await this._aplicarFirmaPredefinidaMonitorista(
        firmasRows.map((f) => ({
          rol: f.rolFirmante,
          etiqueta:
            f.rolFirmante === 'trabajador_evaluado'
              ? 'Colaborador'
              : f.rolFirmante === 'monitorista'
                ? 'Monitorista'
                : 'Jefe SSOMAC/Representante SM',
          nombre: f.nombreFirmante,
          firmaImagenUrl: imagenDeFicha(f.firmaImagenUrl, fichaId, 'firma'),
        })),
        nombreMonitorista,
      ),
      valoresDesdeArchivo: !!archivoOk,
      generadoEn: new Date().toISOString(),
      generadoPor: generadoPor?.trim() || undefined,
    };
  }

  private async _armarPdfRadiacionUv(
    fichaId: string,
    generadoPor?: string,
  ): Promise<RadiacionUvFichaPdfData> {
    const [ficha] = await this.db
      .select()
      .from(fichasMonitoreo)
      .where(eq(fichasMonitoreo.id, fichaId))
      .limit(1);
    if (!ficha) throw new NotFoundException('Ficha no encontrada');

    const [ctx] = await this.db
      .select({
        proyectoCodigo: proyectos.codigo,
        sede: sedesMineras.nombre,
      })
      .from(proyectos)
      .innerJoin(sedesMineras, eq(proyectos.sedeMineraId, sedesMineras.id))
      .where(eq(proyectos.id, ficha.proyectoId))
      .limit(1);

    const datos = (ficha.datosAgente ?? {}) as Record<string, unknown>;

    const [equipo] = ficha.equipoId
      ? await this.db
          .select({
            marca: equipos.marca,
            modelo: equipos.nombreModelo,
            serie: equipos.numeroSerie,
          })
          .from(equipos)
          .where(eq(equipos.id, ficha.equipoId))
          .limit(1)
      : [];

    const firmasRows = await this.db
      .select({
        rolFirmante: fichaFirmas.rolFirmante,
        nombreFirmante: fichaFirmas.nombreFirmante,
        firmaImagenUrl: fichaFirmas.firmaImagenUrl,
      })
      .from(fichaFirmas)
      .where(eq(fichaFirmas.fichaId, fichaId));

    const codigoEvaluacion = await this._obtenerOGenerarCodigo(
      fichaId,
      ficha.codigoCadena,
      ficha.proyectoId,
      ficha.agenteId,
    );

    const medRaw = (datos['medicionesUva'] ?? {}) as Record<string, string>;
    const ambRaw = (datos['descripcionAmbiente'] ?? {}) as Record<
      string,
      string
    >;
    const expRaw = (datos['exposicion'] ?? {}) as Record<string, string>;
    const protRaw = (datos['medidasProteccion'] ?? {}) as Record<
      string,
      string
    >;

    const horarioTrabajo =
      String(datos['horarioTrabajo'] ?? '').trim() ||
      (ficha.horaInicio && ficha.horaFin
        ? `${ficha.horaInicio} - ${ficha.horaFin}`
        : '—');

    // El bloque MONITORISTA del PDF debe salir con nombre tanto en borrador como
    // en ficha enviada a informes: firma capturada → dato guardado en la ficha →
    // usuario que la llenó en campo.
    const nombreMonitorista = await this._nombreMonitoristaFicha(
      firmasRows,
      datos,
      ficha.creadoPor,
    );

    return {
      codigoDocumento: codigoInformePorAgente(
        'Radiación UV',
        numeroProyectoDeCodigo(codigoEvaluacion),
      ),
      versionDocumento: '01',
      fechaDocumento: this._fechaDocumentoFicha(ficha),
      codigoEvaluacion,
      empresa: String(datos['empresa'] ?? 'San Martin Contratistas Generales'),
      sede: ctx?.sede ?? '—',
      fechaCampo: String(ficha.fechaCampo),
      puestoTrabajo: ficha.puestoEvaluado ?? '—',
      dni: ficha.dniEvaluado ?? '—',
      nombreColaborador: ficha.nombreEvaluado ?? '—',
      area: ficha.areaEvaluado ?? '—',
      horarioTrabajo,
      zonaLabora: ficha.puntoMonitoreo ?? String(datos['zonaLabora'] ?? '—'),
      equipoMarcaModelo:
        [equipo?.marca, equipo?.modelo].filter(Boolean).join(' / ') || '—',
      equipoSerie: equipo?.serie ?? '—',
      medicionesUva: {
        n1: String(medRaw['n1'] ?? '—'),
        n2: String(medRaw['n2'] ?? '—'),
        n3: String(medRaw['n3'] ?? '—'),
        n4: String(medRaw['n4'] ?? '—'),
        n5: String(medRaw['n5'] ?? '—'),
        n6: String(medRaw['n6'] ?? '—'),
        promedio: String(medRaw['promedio'] ?? ficha.valorTwa ?? '—'),
      },
      antiguedadPuesto: String(datos['antiguedadPuesto'] ?? '—'),
      tiempoExpDiaria: String(datos['tiempoExpDiaria'] ?? '—'),
      horaEvaluacion: String(datos['horaEvaluacion'] ?? '—'),
      descripcionAmbiente: {
        ubicacion: String(ambRaw['ubicacion'] ?? '—'),
        superficie: String(ambRaw['superficie'] ?? '—'),
        nubosidad: String(ambRaw['nubosidad'] ?? '—'),
      },
      exposicion: {
        tareas: String(expRaw['tareas'] ?? '—'),
        partesExpuestas: String(expRaw['partesExpuestas'] ?? '—'),
        zonaDescanso: String(expRaw['zonaDescanso'] ?? '—'),
        zonaIngesta: String(expRaw['zonaIngesta'] ?? '—'),
      },
      medidasProteccion: {
        filtroSolar: String(protRaw['filtroSolar'] ?? '—'),
        prendas: String(protRaw['prendas'] ?? '—'),
      },
      epp: this._eppCatalogoDesdeDatos(datos, [
        { grupo: 'cabeza', titulo: 'Protección para cabeza' },
        { grupo: 'ojosYCara', titulo: 'Protección para ojos y cara' },
      ]),
      monitorista: nombreMonitorista,
      firmas: await this._aplicarFirmaPredefinidaMonitorista(
        firmasRows.map((f) => ({
          rol: f.rolFirmante,
          etiqueta:
            f.rolFirmante === 'trabajador_evaluado'
              ? 'Colaborador'
              : f.rolFirmante === 'monitorista'
                ? 'Monitorista'
                : 'Jefe SSOMAC/Representante SM',
          nombre: f.nombreFirmante,
          firmaImagenUrl: imagenDeFicha(f.firmaImagenUrl, fichaId, 'firma'),
        })),
        nombreMonitorista,
      ),
      generadoEn: new Date().toISOString(),
      generadoPor: generadoPor?.trim() || undefined,
    };
  }

  private async _armarPdfGases(
    fichaId: string,
    generadoPor?: string,
  ): Promise<GasesFichaPdfData> {
    const [ficha] = await this.db
      .select()
      .from(fichasMonitoreo)
      .where(eq(fichasMonitoreo.id, fichaId))
      .limit(1);
    if (!ficha) throw new NotFoundException('Ficha no encontrada');

    const [agenteGas] = await this.db
      .select({ nombre: agentesMonitoreo.nombre })
      .from(agentesMonitoreo)
      .where(eq(agentesMonitoreo.id, ficha.agenteId))
      .limit(1);

    const [ctx] = await this.db
      .select({
        proyectoCodigo: proyectos.codigo,
        sede: sedesMineras.nombre,
      })
      .from(proyectos)
      .innerJoin(sedesMineras, eq(proyectos.sedeMineraId, sedesMineras.id))
      .where(eq(proyectos.id, ficha.proyectoId))
      .limit(1);

    const datos = (ficha.datosAgente ?? {}) as Record<string, unknown>;

    const [equipo] = ficha.equipoId
      ? await this.db
          .select({
            marca: equipos.marca,
            modelo: equipos.nombreModelo,
            serie: equipos.numeroSerie,
          })
          .from(equipos)
          .where(eq(equipos.id, ficha.equipoId))
          .limit(1)
      : [];

    const firmasRows = await this.db
      .select({
        rolFirmante: fichaFirmas.rolFirmante,
        nombreFirmante: fichaFirmas.nombreFirmante,
        firmaImagenUrl: fichaFirmas.firmaImagenUrl,
      })
      .from(fichaFirmas)
      .where(eq(fichaFirmas.fichaId, fichaId));

    const [archivoOk] = await this.db
      .select({ id: fichaArchivosEquipo.id })
      .from(fichaArchivosEquipo)
      .where(
        and(
          eq(fichaArchivosEquipo.fichaId, fichaId),
          eq(fichaArchivosEquipo.extraccionOk, true),
        ),
      )
      .limit(1);

    const fmtHora = (h: string) => (h ? h.slice(0, 5) : '—');
    const horaIniTrab = fmtHora(String(ficha.horaInicio));
    const horaFinTrab = fmtHora(String(ficha.horaFin));
    const horario = `${horaIniTrab} / ${horaFinTrab}`;
    const zona =
      (datos['ubicacion'] as string | undefined) ?? ficha.puntoMonitoreo ?? '—';

    const codigoEvaluacion = await this._obtenerOGenerarCodigo(
      fichaId,
      ficha.codigoCadena,
      ficha.proyectoId,
      ficha.agenteId,
    );

    const epp = (datos['proteccionRespiratoria'] ?? {}) as Record<
      string,
      unknown
    >;
    const filasRaw = datos['filasAgentes'];
    const filasAgentes: FilaAgenteGasesPdf[] = Array.isArray(filasRaw)
      ? filasRaw.map((f) => {
          const row = f as Record<string, unknown>;
          return {
            agenteEvaluado: String(row['agenteEvaluado'] ?? '').trim() || '—',
            resultado: String(row['resultado'] ?? '').trim() || '—',
          };
        })
      : [];

    // El bloque MONITORISTA del PDF debe salir con nombre tanto en borrador como
    // en ficha enviada a informes: firma capturada → dato guardado en la ficha →
    // usuario que la llenó en campo.
    const nombreMonitorista = await this._nombreMonitoristaFicha(
      firmasRows,
      datos,
      ficha.creadoPor,
    );

    return {
      codigoDocumento: codigoInformePorAgente(
        agenteGas?.nombre ?? 'Gases',
        numeroProyectoDeCodigo(codigoEvaluacion),
      ),
      versionDocumento: '01',
      fechaDocumento: this._fechaDocumentoFicha(ficha),
      codigoEvaluacion,
      empresa: String(datos['empresa'] ?? 'San Martin Contratistas Generales'),
      sede: ctx?.sede ?? '—',
      fechaCampo: String(ficha.fechaCampo),
      puestoTrabajo: ficha.puestoEvaluado,
      dni: ficha.dniEvaluado,
      nombreColaborador: ficha.nombreEvaluado,
      area: ficha.areaEvaluado,
      horarioTrabajo: horario,
      zonaLabora: zona,
      equipoMarcaModelo:
        [equipo?.marca, equipo?.modelo].filter(Boolean).join(' / ') || '—',
      equipoSerie: equipo?.serie ?? String(datos['serieEquipo'] ?? '—'),
      horaMonitoreoInicio: fmtHora(String(datos['horaMonitoreoInicio'] ?? '')),
      horaMonitoreoFin: fmtHora(String(datos['horaMonitoreoFin'] ?? '')),
      tiempoExposicion: String(datos['tiempoExposicion'] ?? '—'),
      filasAgentes,
      materialCompuesto: String(datos['materialCompuesto'] ?? '—'),
      frecuenciaTiempoUso: String(datos['frecuenciaTiempoUso'] ?? '—'),
      ubicacionMonitoreo: String(datos['ubicacionMonitoreo'] ?? zona),
      descripcionTareasMonitoreo: String(
        datos['descripcionTareasMonitoreo'] ?? '—',
      ),
      duracionFrecuenciaTarea: String(datos['duracionFrecuenciaTarea'] ?? '—'),
      descripcionActividadesPuesto: String(
        datos['descripcionActividadesPuesto'] ?? '—',
      ),
      descripcionAreaZona: String(datos['descripcionAreaZona'] ?? '—'),
      proteccionRespiratoria: {
        cuentaRespirador: Boolean(
          epp['cuentaRespirador'] ?? datos['cuentaRespirador'] ?? false,
        ),
        marcaModeloSerie: String(
          epp['marcaModeloSerie'] ?? datos['respiradorMarcaModelo'] ?? '—',
        ),
        frecuenciaCambio: String(
          epp['frecuenciaCambio'] ?? datos['respiradorFrecuencia'] ?? '—',
        ),
        cuentaFiltro: Boolean(
          epp['cuentaFiltro'] ?? datos['cuentaFiltro'] ?? false,
        ),
        filtroTipo: String(epp['filtroTipo'] ?? datos['filtroTipo'] ?? '—'),
        filtroCodigo: String(
          epp['filtroCodigo'] ?? datos['filtroCodigo'] ?? '—',
        ),
        filtroFrecuencia: String(
          epp['filtroFrecuencia'] ?? datos['filtroFrecuencia'] ?? '—',
        ),
        cuentaMascarilla: Boolean(
          epp['cuentaMascarilla'] ?? datos['cuentaMascarilla'] ?? false,
        ),
        mascarillaModelo: String(
          epp['mascarillaModelo'] ?? datos['mascarillaModelo'] ?? '—',
        ),
        mascarillaFrecuencia: String(
          epp['mascarillaFrecuencia'] ?? datos['mascarillaFrecuencia'] ?? '—',
        ),
        mascarillaMarcaSerie: String(epp['mascarillaMarcaSerie'] ?? '—'),
        cuentaOtros: Boolean(epp['cuentaOtros'] ?? false),
        otrosEspecifique: String(epp['otrosEspecifique'] ?? '—'),
        otrosMarcaSerie: String(epp['otrosMarcaSerie'] ?? '—'),
        otrosFrecuencia: String(epp['otrosFrecuencia'] ?? '—'),
      },
      fuenteExposicion: String(
        datos['fuenteExposicion'] ?? ficha.puntoMonitoreo ?? '—',
      ),
      medidasControl: String(
        datos['medidasControl'] ?? ficha.notasCampo ?? '—',
      ),
      monitorista: nombreMonitorista,
      firmas: await this._aplicarFirmaPredefinidaMonitorista(
        firmasRows.map((f) => ({
          rol: f.rolFirmante,
          etiqueta:
            f.rolFirmante === 'trabajador_evaluado'
              ? 'Colaborador'
              : f.rolFirmante === 'monitorista'
                ? 'Monitorista'
                : 'Responsable SOMA',
          nombre: f.nombreFirmante,
          firmaImagenUrl: imagenDeFicha(f.firmaImagenUrl, fichaId, 'firma'),
        })),
        nombreMonitorista,
      ),
      fotos: await this._obtenerEvidenciaVisual(fichaId),
      graficaCsvUrl: await this._obtenerGraficaCsv(fichaId),
      valoresDesdeArchivo: !!archivoOk,
      generadoEn: new Date().toISOString(),
      generadoPor: generadoPor?.trim() || undefined,
    };
  }

  private _armarFlujoCalibracion(
    datos: Record<string, unknown>,
    tipo: 'pre' | 'post',
  ): FlujoCalibracionPdf {
    const key = tipo === 'pre' ? 'flujoPre' : 'flujoPost';
    const raw = datos[key];
    if (raw && typeof raw === 'object') {
      const o = raw as Record<string, unknown>;
      return {
        f1: String(o['f1'] ?? '—'),
        f2: String(o['f2'] ?? '—'),
        f3: String(o['f3'] ?? '—'),
        promedio: String(o['promedio'] ?? '—'),
      };
    }

    const base =
      tipo === 'pre'
        ? (datos['precalibracion'] ?? datos['precalibracionFlujo'])
        : (datos['postcalibracion'] ?? datos['postcalibracionFlujo']);
    const val = base != null ? String(base) : '—';
    return { f1: val, f2: '—', f3: '—', promedio: val };
  }

  private _calcFlujoPromedio(datos: Record<string, unknown>): string {
    if (datos['flujoPromedio'] != null) return String(datos['flujoPromedio']);
    const pre = this._armarFlujoCalibracion(datos, 'pre').promedio;
    const post = this._armarFlujoCalibracion(datos, 'post').promedio;
    const nPre = Number(pre.replace(',', '.'));
    const nPost = Number(post.replace(',', '.'));
    if (!Number.isNaN(nPre) && !Number.isNaN(nPost)) {
      return ((nPre + nPost) / 2).toFixed(3);
    }
    if (!Number.isNaN(nPre)) return pre;
    if (!Number.isNaN(nPost)) return post;
    return '—';
  }

  private _armarTareasQuimico(
    datos: Record<string, unknown>,
    horarioDefault: string,
    _zonaDefault: string,
  ): TareaQuimicoPdf[] {
    const vacio = (s: string) =>
      !s.trim() ||
      s.trim() === '—' ||
      s.trim() === '---' ||
      s.trim() === '------';

    const filaSinDatos = (row: Record<string, unknown>): boolean => {
      const desc = String(row['descripcion'] ?? '').trim();
      const hi = String(row['horaInicio'] ?? '').trim();
      const hf = String(row['horaFin'] ?? '').trim();
      return vacio(desc) && !hi && !hf;
    };

    const horaTarea = (row: Record<string, unknown>): string => {
      if (filaSinDatos(row)) return '---';
      const hi = String(row['horaInicio'] ?? '').trim();
      const hf = String(row['horaFin'] ?? '').trim();
      if (hi && hf) return `${hi} - ${hf}`;
      const horaStored = String(row['hora'] ?? '').trim();
      if (vacio(horaStored)) return '---';
      if (horarioDefault && horaStored === horarioDefault) return '---';
      return horaStored;
    };

    const ubicacionTarea = (row: Record<string, unknown>): string => {
      if (filaSinDatos(row)) return '---';
      const ub = String(row['ubicacion'] ?? '').trim();
      return vacio(ub) ? '---' : ub;
    };

    const descripcionTarea = (row: Record<string, unknown>): string => {
      const desc = String(row['descripcion'] ?? '').trim();
      return vacio(desc) ? '---' : desc;
    };

    const fuenteTarea = (row: Record<string, unknown>): string => {
      const f = String(row['fuente'] ?? '').trim();
      return vacio(f) ? '---' : f;
    };

    const raw = datos['tareasMonitoreo'];
    if (Array.isArray(raw) && raw.length > 0) {
      return raw.map((t, i) => {
        const row = t as Record<string, unknown>;
        const numero = Number(row['numero'] ?? i + 1);
        const mayorTexto = String(row['mayorGeneracion'] ?? '').trim();
        const esMayor =
          Boolean(row['esMayorGeneracion']) ||
          mayorTexto === '✓' ||
          mayorTexto === 'SI';
        return {
          numero,
          hora: horaTarea(row),
          descripcion: descripcionTarea(row),
          mayorGeneracion: esMayor
            ? 'SI'
            : mayorTexto && !vacio(mayorTexto)
              ? mayorTexto
              : '---',
          esMayorGeneracion: esMayor,
          ubicacion: ubicacionTarea(row),
          fuente: fuenteTarea(row),
        };
      });
    }

    const descripcion = String(datos['descripcionTarea'] ?? '').trim();
    if (descripcion) {
      return [
        {
          numero: 1,
          hora: '---',
          descripcion,
          mayorGeneracion: '---',
          esMayorGeneracion: false,
          ubicacion: '---',
          fuente: '---',
        },
      ];
    }

    return [
      {
        numero: 1,
        hora: '---',
        descripcion: '---',
        mayorGeneracion: '---',
        esMayorGeneracion: false,
        ubicacion: '---',
        fuente: '---',
      },
    ];
  }

  private async _armarPdfSonometria(
    fichaId: string,
    generadoPor?: string,
  ): Promise<SonometriaFichaPdfData> {
    const [ficha] = await this.db
      .select()
      .from(fichasMonitoreo)
      .where(eq(fichasMonitoreo.id, fichaId))
      .limit(1);
    if (!ficha) throw new NotFoundException('Ficha no encontrada');

    const [ctx] = await this.db
      .select({
        proyectoCodigo: proyectos.codigo,
        sede: sedesMineras.nombre,
      })
      .from(proyectos)
      .innerJoin(sedesMineras, eq(proyectos.sedeMineraId, sedesMineras.id))
      .where(eq(proyectos.id, ficha.proyectoId))
      .limit(1);

    const datos = (ficha.datosAgente ?? {}) as Record<string, unknown>;

    const [sonometro] = ficha.equipoId
      ? await this.db
          .select({
            marca: equipos.marca,
            modelo: equipos.nombreModelo,
            serie: equipos.numeroSerie,
          })
          .from(equipos)
          .where(eq(equipos.id, ficha.equipoId))
          .limit(1)
      : [];

    const calibradorId =
      (datos['calibradorEquipoId'] as string | undefined) ?? null;
    const [calibrador] = calibradorId
      ? await this.db
          .select({
            marca: equipos.marca,
            modelo: equipos.nombreModelo,
            serie: equipos.numeroSerie,
          })
          .from(equipos)
          .where(eq(equipos.id, calibradorId))
          .limit(1)
      : [];

    const firmasRows = await this.db
      .select({
        rolFirmante: fichaFirmas.rolFirmante,
        nombreFirmante: fichaFirmas.nombreFirmante,
        firmaImagenUrl: fichaFirmas.firmaImagenUrl,
      })
      .from(fichaFirmas)
      .where(eq(fichaFirmas.fichaId, fichaId));

    const [archivoOk] = await this.db
      .select({ id: fichaArchivosEquipo.id })
      .from(fichaArchivosEquipo)
      .where(
        and(
          eq(fichaArchivosEquipo.fichaId, fichaId),
          eq(fichaArchivosEquipo.extraccionOk, true),
        ),
      )
      .limit(1);

    const fmtHora = (h: string) => (h ? h.slice(0, 5) : '—');
    const horaIni = fmtHora(String(ficha.horaInicio));
    const horaFin = fmtHora(String(ficha.horaFin));

    const codigoEvaluacion = await this._obtenerOGenerarCodigo(
      fichaId,
      ficha.codigoCadena,
      ficha.proyectoId,
      ficha.agenteId,
    );

    const filasEvalRaw = datos['filasEvaluacion'];
    const filasEvaluacion: FilaEvaluacionSonometriaPdf[] = Array.isArray(
      filasEvalRaw,
    )
      ? filasEvalRaw.map((r) => {
          const row = r as Record<string, unknown>;
          return {
            puesto: String(row['puesto'] ?? '—'),
            proteccionAuditiva: String(row['proteccionAuditiva'] ?? '—'),
          };
        })
      : [];

    const filasFuenteRaw = datos['filasFuente'];
    const filasFuente: FilaFuenteSonometriaPdf[] = Array.isArray(filasFuenteRaw)
      ? filasFuenteRaw.map((r) => {
          const row = r as Record<string, unknown>;
          return {
            fuente: String(row['fuente'] ?? '—'),
            horaInicio: String(row['horaInicio'] ?? '—'),
            horaFin: String(row['horaFin'] ?? '—'),
            marca: String(row['marca'] ?? '—'),
            modelo: String(row['modelo'] ?? '—'),
            serie: String(row['serie'] ?? '—'),
            puestoExpuesto: String(row['puestoExpuesto'] ?? '—'),
            jornada: String(row['jornada'] ?? '—'),
          };
        })
      : [];

    // El bloque MONITORISTA del PDF debe salir con nombre tanto en borrador como
    // en ficha enviada a informes: firma capturada → dato guardado en la ficha →
    // usuario que la llenó en campo.
    const nombreMonitorista = await this._nombreMonitoristaFicha(
      firmasRows,
      datos,
      ficha.creadoPor,
    );

    return {
      codigoDocumento: codigoInformePorAgente(
        'Sonometría',
        numeroProyectoDeCodigo(codigoEvaluacion),
      ),
      versionDocumento: '02',
      fechaDocumento: this._fechaDocumentoFicha(ficha),
      codigoEvaluacion,
      empresa: String(datos['empresa'] ?? 'San Martin Contratistas Generales'),
      sede: ctx?.sede ?? '—',
      fechaCampo: String(ficha.fechaCampo),
      sonometroMarcaModelo:
        [sonometro?.marca, sonometro?.modelo].filter(Boolean).join(' / ') ||
        '—',
      sonometroSerie:
        sonometro?.serie ?? String(datos['serieSonometro'] ?? '—'),
      calibradorMarcaModelo:
        [calibrador?.marca, calibrador?.modelo].filter(Boolean).join(' / ') ||
        '—',
      calibradorSerie:
        calibrador?.serie ?? String(datos['serieCalibrador'] ?? '—'),
      tasaPonderacionRespuesta: String(
        datos['tasaPonderacionRespuesta'] ?? '3dB / A / Slow',
      ),
      ambiente: String(datos['ambiente'] ?? '—'),
      horaInicio: horaIni,
      horaFin,
      precalibracion: String(datos['precalibracion'] ?? '—'),
      postcalibracion: String(datos['postcalibracion'] ?? '—'),
      lMax: ficha.valorMax ?? '—',
      lMin: ficha.valorMin ?? '—',
      lPico: ficha.valorPico ?? '—',
      dosis: String(datos['dosis'] ?? '—'),
      leq: String(datos['leq'] ?? '—'),
      twa12: ficha.valorTwa ?? String(datos['twa12'] ?? '—'),
      areaEvaluada: String(
        datos['areaEvaluada'] ?? ficha.puntoMonitoreo ?? '—',
      ),
      filasEvaluacion,
      filasFuente,
      descripcionFuente1: String(datos['descripcionFuente1'] ?? '—'),
      descripcionFuente2: String(datos['descripcionFuente2'] ?? '—'),
      descripcionFuente3: String(datos['descripcionFuente3'] ?? '—'),
      descripcionFuente4: String(datos['descripcionFuente4'] ?? '—'),
      descripcionAmbiente: String(datos['descripcionAmbiente'] ?? '—'),
      observaciones: String(datos['observaciones'] ?? ficha.notasCampo ?? '—'),
      monitorista: nombreMonitorista,
      firmas: await this._aplicarFirmaPredefinidaMonitorista(
        firmasRows.map((f) => ({
          rol: f.rolFirmante,
          etiqueta:
            f.rolFirmante === 'trabajador_evaluado'
              ? 'Colaborador'
              : f.rolFirmante === 'monitorista'
                ? 'Monitorista'
                : 'Responsable SOMA',
          nombre: f.nombreFirmante,
          firmaImagenUrl: imagenDeFicha(f.firmaImagenUrl, fichaId, 'firma'),
        })),
        nombreMonitorista,
      ),
      fotos: await this._obtenerEvidenciaVisual(fichaId),
      graficaCsvUrl: await this._obtenerGraficaCsv(fichaId),
      serieTemporal: Array.isArray(datos['serieTemporal'])
        ? (datos['serieTemporal'] as { minuto: number; nivel: number }[])
        : undefined,
      percentiles: Array.isArray(datos['percentiles'])
        ? (datos['percentiles'] as { percentil: number; nivel: number }[])
        : undefined,
      incluirGraficaPdf: !!datos['incluirGraficaPdf'],
      valoresDesdeArchivo: !!archivoOk,
      generadoEn: new Date().toISOString(),
      generadoPor: generadoPor?.trim() || undefined,
    };
  }

  private async _armarPdfVibracionManoBrazo(
    fichaId: string,
    generadoPor?: string,
  ): Promise<VibracionManoBrazoFichaPdfData> {
    const [ficha] = await this.db
      .select()
      .from(fichasMonitoreo)
      .where(eq(fichasMonitoreo.id, fichaId))
      .limit(1);
    if (!ficha) throw new NotFoundException('Ficha no encontrada');

    const [ctx] = await this.db
      .select({
        proyectoCodigo: proyectos.codigo,
        sede: sedesMineras.nombre,
      })
      .from(proyectos)
      .innerJoin(sedesMineras, eq(proyectos.sedeMineraId, sedesMineras.id))
      .where(eq(proyectos.id, ficha.proyectoId))
      .limit(1);

    const datos = (ficha.datosAgente ?? {}) as Record<string, unknown>;

    const [vibrometro] = ficha.equipoId
      ? await this.db
          .select({
            marca: equipos.marca,
            modelo: equipos.nombreModelo,
            serie: equipos.numeroSerie,
          })
          .from(equipos)
          .where(eq(equipos.id, ficha.equipoId))
          .limit(1)
      : [];

    const firmasRows = await this.db
      .select({
        rolFirmante: fichaFirmas.rolFirmante,
        nombreFirmante: fichaFirmas.nombreFirmante,
        firmaImagenUrl: fichaFirmas.firmaImagenUrl,
      })
      .from(fichaFirmas)
      .where(eq(fichaFirmas.fichaId, fichaId));

    const [archivoOk] = await this.db
      .select({ id: fichaArchivosEquipo.id })
      .from(fichaArchivosEquipo)
      .where(
        and(
          eq(fichaArchivosEquipo.fichaId, fichaId),
          eq(fichaArchivosEquipo.extraccionOk, true),
        ),
      )
      .limit(1);

    const fmtHora = (h: string) => (h ? h.slice(0, 5) : '—');
    const codigoEvaluacion = await this._obtenerOGenerarCodigo(
      fichaId,
      ficha.codigoCadena,
      ficha.proyectoId,
      ficha.agenteId,
    );

    const filasTareasRaw = datos['filasTareas'];
    const filasTareas: FilaTareaVibracionPdf[] = Array.isArray(filasTareasRaw)
      ? filasTareasRaw.map((r) => {
          const row = r as Record<string, unknown>;
          const horaLegacy = String(row['hora'] ?? '');
          const partes = horaLegacy.includes(' - ')
            ? horaLegacy.split(' - ')
            : ['', ''];
          return {
            horaInicio: String(row['horaInicio'] ?? partes[0] ?? '—'),
            horaFin: String(row['horaFin'] ?? partes[1] ?? '—'),
            hora: horaLegacy || undefined,
            descripcion: String(row['descripcion'] ?? '—'),
            ubicacion: String(row['ubicacion'] ?? '—'),
          };
        })
      : [];

    const filasResultadosRaw = datos['filasResultados'];
    const filasResultados: FilaResultadoVibracionPdf[] = Array.isArray(
      filasResultadosRaw,
    )
      ? filasResultadosRaw.map((r) => {
          const row = r as Record<string, unknown>;
          return {
            aeqx: String(row['aeqx'] ?? '—'),
            aeqy: String(row['aeqy'] ?? '—'),
            aeqz: String(row['aeqz'] ?? '—'),
            aeqt: String(row['aeqt'] ?? '—'),
            epp: String(row['epp'] ?? '—'),
          };
        })
      : [];

    const eqRaw = (datos['equipoVibracion'] ?? {}) as Record<string, unknown>;
    const valorEquipoOpcional = (
      valor: unknown,
      aplica: unknown,
      fallback = '—',
    ): string => {
      if (aplica === false) return 'NO APLICA';
      const t = String(valor ?? '').trim();
      return t || fallback;
    };
    const equipoVibracion: EquipoVibracionPdf = {
      equipo: String(eqRaw['equipo'] ?? '—'),
      marca: String(eqRaw['marca'] ?? '—'),
      modelo: String(eqRaw['modelo'] ?? '—'),
      codigo: valorEquipoOpcional(eqRaw['codigo'], eqRaw['codigoAplica']),
      fechaFabricacion: valorEquipoOpcional(
        eqRaw['fechaFabricacion'],
        eqRaw['fechaFabricacionAplica'],
      ),
      fechaFuncionamiento: valorEquipoOpcional(
        eqRaw['fechaFuncionamiento'],
        eqRaw['fechaFuncionamientoAplica'],
      ),
      frecMantenimiento: String(eqRaw['frecMantenimiento'] ?? '—'),
      fechaUltMantenimiento: valorEquipoOpcional(
        eqRaw['fechaUltMantenimiento'],
        eqRaw['fechaUltMantenimientoAplica'],
      ),
    };

    const coef = (datos['coefFrecuencia'] ?? {}) as Record<string, unknown>;
    const factorK = (datos['factorK'] ?? {}) as Record<string, unknown>;

    // El bloque MONITORISTA del PDF debe salir con nombre tanto en borrador como
    // en ficha enviada a informes: firma capturada → dato guardado en la ficha →
    // usuario que la llenó en campo.
    const nombreMonitorista = await this._nombreMonitoristaFicha(
      firmasRows,
      datos,
      ficha.creadoPor,
    );

    return {
      codigoDocumento: codigoInformePorAgente(
        'Vibración Mano Brazo',
        numeroProyectoDeCodigo(codigoEvaluacion),
      ),
      versionDocumento: '02',
      fechaDocumento: this._fechaDocumentoFicha(ficha),
      codigoEvaluacion,
      empresa: String(datos['empresa'] ?? 'San Martin Contratistas Generales'),
      sede: ctx?.sede ?? '—',
      fechaCampo: String(ficha.fechaCampo),
      puestoTrabajo: ficha.puestoEvaluado ?? '—',
      nombreColaborador: ficha.nombreEvaluado ?? '—',
      area: ficha.areaEvaluado ?? '—',
      zonaLabora: String(datos['zonaLabora'] ?? '—'),
      dni: ficha.dniEvaluado ?? '—',
      jornadaLaboral: String(datos['jornadaLaboral'] ?? '—'),
      horarioTrabajo: String(
        datos['horarioTrabajo'] ??
          `${fmtHora(String(ficha.horaInicio))} - ${fmtHora(String(ficha.horaFin))}`,
      ),
      vibrometroMarcaModelo:
        [vibrometro?.marca, vibrometro?.modelo].filter(Boolean).join(' / ') ||
        '—',
      vibrometroSerie:
        vibrometro?.serie ?? String(datos['serieVibrometro'] ?? '—'),
      horaInicio: fmtHora(String(ficha.horaInicio)),
      horaFin: fmtHora(String(ficha.horaFin)),
      tipoAdaptador: String(datos['tipoAdaptador'] ?? '—'),
      coefFrecX: String(coef['x'] ?? '—'),
      coefFrecY: String(coef['y'] ?? '—'),
      coefFrecZ: String(coef['z'] ?? '—'),
      factorKX: String(factorK['x'] ?? '—'),
      factorKY: String(factorK['y'] ?? '—'),
      factorKZ: String(factorK['z'] ?? '—'),
      tiempoExpCont: String(datos['tiempoExpCont'] ?? '—'),
      tiempoExpDiaria: String(datos['tiempoExpDiaria'] ?? '—'),
      filasTareas,
      filasResultados,
      descripcionCiclos: String(datos['descripcionCiclos'] ?? '—'),
      equipoVibracion,
      descripcionAmbiente: String(datos['descripcionAmbiente'] ?? '—'),
      observaciones: String(datos['observaciones'] ?? ficha.notasCampo ?? '—'),
      epp: this._eppCatalogoDesdeDatos(datos, [
        { grupo: 'manos', titulo: 'Protección para manos' },
      ]),
      monitorista: nombreMonitorista,
      firmas: await this._aplicarFirmaPredefinidaMonitorista(
        firmasRows.map((f) => ({
          rol: f.rolFirmante,
          etiqueta:
            f.rolFirmante === 'trabajador_evaluado'
              ? 'Colaborador'
              : f.rolFirmante === 'monitorista'
                ? 'Monitorista'
                : 'Responsable SOMA',
          nombre: f.nombreFirmante,
          firmaImagenUrl: imagenDeFicha(f.firmaImagenUrl, fichaId, 'firma'),
        })),
        nombreMonitorista,
      ),
      fotos: await this._obtenerEvidenciaVisual(fichaId),
      graficaCsvUrl: await this._obtenerGraficaCsv(fichaId),
      valoresDesdeArchivo: !!archivoOk,
      generadoEn: new Date().toISOString(),
      generadoPor: generadoPor?.trim() || undefined,
    };
  }

  private async _armarPdfVibracionCuerpoCompleto(
    fichaId: string,
    generadoPor?: string,
  ): Promise<VibracionCuerpoCompletoFichaPdfData> {
    const [ficha] = await this.db
      .select()
      .from(fichasMonitoreo)
      .where(eq(fichasMonitoreo.id, fichaId))
      .limit(1);
    if (!ficha) throw new NotFoundException('Ficha no encontrada');

    const [ctx] = await this.db
      .select({
        proyectoCodigo: proyectos.codigo,
        sede: sedesMineras.nombre,
      })
      .from(proyectos)
      .innerJoin(sedesMineras, eq(proyectos.sedeMineraId, sedesMineras.id))
      .where(eq(proyectos.id, ficha.proyectoId))
      .limit(1);

    const datos = (ficha.datosAgente ?? {}) as Record<string, unknown>;

    const [vibrometro] = ficha.equipoId
      ? await this.db
          .select({
            marca: equipos.marca,
            modelo: equipos.nombreModelo,
            serie: equipos.numeroSerie,
          })
          .from(equipos)
          .where(eq(equipos.id, ficha.equipoId))
          .limit(1)
      : [];

    const firmasRows = await this.db
      .select({
        rolFirmante: fichaFirmas.rolFirmante,
        nombreFirmante: fichaFirmas.nombreFirmante,
        firmaImagenUrl: fichaFirmas.firmaImagenUrl,
      })
      .from(fichaFirmas)
      .where(eq(fichaFirmas.fichaId, fichaId));

    const [archivoOk] = await this.db
      .select({ id: fichaArchivosEquipo.id })
      .from(fichaArchivosEquipo)
      .where(
        and(
          eq(fichaArchivosEquipo.fichaId, fichaId),
          eq(fichaArchivosEquipo.extraccionOk, true),
        ),
      )
      .limit(1);

    const fmtHora = (h: string) => (h ? h.slice(0, 5) : '—');
    const codigoEvaluacion = await this._obtenerOGenerarCodigo(
      fichaId,
      ficha.codigoCadena,
      ficha.proyectoId,
      ficha.agenteId,
    );

    const filasTareasRaw = datos['filasTareas'];
    const filasTareas: FilaTareaVibracionPdf[] = Array.isArray(filasTareasRaw)
      ? filasTareasRaw.map((r) => {
          const row = r as Record<string, unknown>;
          const horaLegacy = String(row['hora'] ?? '');
          const partes = horaLegacy.includes(' - ')
            ? horaLegacy.split(' - ')
            : ['', ''];
          return {
            horaInicio: String(row['horaInicio'] ?? partes[0] ?? '—'),
            horaFin: String(row['horaFin'] ?? partes[1] ?? '—'),
            hora: horaLegacy || undefined,
            descripcion: String(row['descripcion'] ?? '—'),
            ubicacion: String(row['ubicacion'] ?? '—'),
          };
        })
      : [];

    const resRaw = (datos['resultados'] ?? {}) as Record<string, unknown>;
    const resultados: ResultadosCuerpoCompletoPdf = {
      aeqx: String(resRaw['aeqx'] ?? ficha.valorMin ?? '—'),
      aeqy: String(resRaw['aeqy'] ?? '—'),
      aeqz: String(resRaw['aeqz'] ?? '—'),
      aeqv: String(resRaw['aeqv'] ?? ficha.valorMax ?? '—'),
      vdv: String(resRaw['vdv'] ?? ficha.valorPico ?? '—'),
      mtvv: String(resRaw['mtvv'] ?? ficha.valorTwa ?? '—'),
    };

    const eqRaw = (datos['equipoTrabajo'] ??
      datos['equipoVibracion'] ??
      {}) as Record<string, unknown>;
    const valorEquipoOpcional = (
      valor: unknown,
      aplica: unknown,
      fallback = '—',
    ): string => {
      if (aplica === false) return 'NO APLICA';
      const t = String(valor ?? '').trim();
      return t || fallback;
    };
    const equipoTrabajo: EquipoVibracionPdf = {
      equipo: String(eqRaw['equipo'] ?? '—'),
      marca: String(eqRaw['marca'] ?? '—'),
      modelo: String(eqRaw['modelo'] ?? '—'),
      codigo: valorEquipoOpcional(eqRaw['codigo'], eqRaw['codigoAplica']),
      fechaFabricacion: valorEquipoOpcional(
        eqRaw['fechaFabricacion'],
        eqRaw['fechaFabricacionAplica'],
      ),
      fechaFuncionamiento: valorEquipoOpcional(
        eqRaw['fechaFuncionamiento'],
        eqRaw['fechaFuncionamientoAplica'],
      ),
      frecMantenimiento: String(eqRaw['frecMantenimiento'] ?? '—'),
      fechaUltMantenimiento: valorEquipoOpcional(
        eqRaw['fechaUltMantenimiento'],
        eqRaw['fechaUltMantenimientoAplica'],
      ),
    };

    const pos = (datos['posicionSensor'] ?? {}) as Record<string, unknown>;
    const posParts: string[] = [];
    if (pos['asiento']) posParts.push('ASIENTO');
    if (pos['pies']) posParts.push('PIES');
    if (pos['respaldar']) posParts.push('RESPALDAR');
    const posicionSensor = posParts.length
      ? posParts.join(' / ')
      : String(datos['posicionSensorTexto'] ?? '—');

    const coef = (datos['coefFrecuencia'] ?? {}) as Record<string, unknown>;
    const factorK = (datos['factorK'] ?? {}) as Record<string, unknown>;

    // El bloque MONITORISTA del PDF debe salir con nombre tanto en borrador como
    // en ficha enviada a informes: firma capturada → dato guardado en la ficha →
    // usuario que la llenó en campo.
    const nombreMonitorista = await this._nombreMonitoristaFicha(
      firmasRows,
      datos,
      ficha.creadoPor,
    );

    return {
      codigoDocumento: codigoInformePorAgente(
        'Vibración Cuerpo Completo',
        numeroProyectoDeCodigo(codigoEvaluacion),
      ),
      versionDocumento: '02',
      fechaDocumento: this._fechaDocumentoFicha(ficha),
      codigoEvaluacion,
      empresa: String(datos['empresa'] ?? 'San Martin Contratistas Generales'),
      sede: ctx?.sede ?? '—',
      fechaCampo: String(ficha.fechaCampo),
      puestoTrabajo: ficha.puestoEvaluado ?? '—',
      dni: ficha.dniEvaluado ?? '—',
      nombreColaborador: ficha.nombreEvaluado ?? '—',
      jornadaLaboral: String(datos['jornadaLaboral'] ?? '—'),
      area: ficha.areaEvaluado ?? '—',
      horarioTrabajo: String(
        datos['horarioTrabajo'] ??
          `${fmtHora(String(ficha.horaInicio))} - ${fmtHora(String(ficha.horaFin))}`,
      ),
      zonaLabora: String(datos['zonaLabora'] ?? '—'),
      vibrometroMarcaModelo:
        [vibrometro?.marca, vibrometro?.modelo].filter(Boolean).join(' / ') ||
        '—',
      vibrometroSerie:
        vibrometro?.serie ?? String(datos['serieVibrometro'] ?? '—'),
      horaInicio: fmtHora(String(ficha.horaInicio)),
      horaFin: fmtHora(String(ficha.horaFin)),
      posicionSensor,
      coefFrecX: String(coef['x'] ?? '—'),
      coefFrecY: String(coef['y'] ?? '—'),
      coefFrecZ: String(coef['z'] ?? '—'),
      factorKX: String(factorK['x'] ?? '1.4'),
      factorKY: String(factorK['y'] ?? '1.4'),
      factorKZ: String(factorK['z'] ?? '1.0'),
      tiempoExpCont: String(datos['tiempoExpCont'] ?? '—'),
      tiempoExpDiaria: String(datos['tiempoExpDiaria'] ?? '—'),
      filasTareas,
      resultados,
      descripcionCondicionesAsiento: String(
        datos['descripcionCondicionesAsiento'] ?? '—',
      ),
      equipoTrabajo,
      zonaTransito: String(datos['zonaTransito'] ?? '—'),
      tipoSuperficie: String(datos['tipoSuperficie'] ?? '—'),
      descripcionAmbiente: String(datos['descripcionAmbiente'] ?? '—'),
      observaciones: String(datos['observaciones'] ?? ficha.notasCampo ?? '—'),
      epp: this._eppCatalogoDesdeDatos(datos, [
        { grupo: 'manos', titulo: 'Protección para manos' },
        { grupo: 'pies', titulo: 'Protección para pies' },
      ]),
      monitorista: nombreMonitorista,
      firmas: await this._aplicarFirmaPredefinidaMonitorista(
        firmasRows.map((f) => ({
          rol: f.rolFirmante,
          etiqueta:
            f.rolFirmante === 'trabajador_evaluado'
              ? 'Colaborador'
              : f.rolFirmante === 'monitorista'
                ? 'Monitorista'
                : 'Responsable SOMA',
          nombre: f.nombreFirmante,
          firmaImagenUrl: imagenDeFicha(f.firmaImagenUrl, fichaId, 'firma'),
        })),
        nombreMonitorista,
      ),
      fotos: await this._obtenerEvidenciaVisual(fichaId),
      graficaCsvUrl: await this._obtenerGraficaCsv(fichaId),
      valoresDesdeArchivo: !!archivoOk,
      generadoEn: new Date().toISOString(),
      generadoPor: generadoPor?.trim() || undefined,
    };
  }

  async descargarPdf(id: string) {
    const [cadena] = await this.db
      .select({
        id: cadenasCustodia.id,
        codigo: cadenasCustodia.codigo,
        archivoPdfUrl: cadenasCustodia.archivoPdfUrl,
        archivoPdfNombre: cadenasCustodia.archivoPdfNombre,
        pdfFirmado: cadenasCustodia.pdfFirmado,
        hashDocumento: cadenasCustodia.hashDocumento,
      })
      .from(cadenasCustodia)
      .where(
        and(
          eq(cadenasCustodia.id, id),
          proyectoDelPrograma(cadenasCustodia.proyectoId),
        ),
      )
      .limit(1);
    if (!cadena) {
      throw new NotFoundException(
        'PDF no encontrado. Genere primero la cadena de custodia.',
      );
    }
    const fileName = cadena.archivoPdfNombre ?? `${cadena.codigo}.pdf`;
    if (cadena.pdfFirmado) {
      if (sha256(cadena.pdfFirmado) !== cadena.hashDocumento) {
        throw new ConflictException(
          'El PDF firmado no coincide con el hash registrado.',
        );
      }
      return { buffer: cadena.pdfFirmado, fileName };
    }
    if (!cadena.archivoPdfUrl) {
      throw new NotFoundException(
        'PDF no encontrado. Genere primero la cadena de custodia.',
      );
    }
    try {
      const buffer = await fs.readFile(uploadPath(cadena.archivoPdfUrl));
      return { buffer, fileName };
    } catch {
      throw new NotFoundException('Archivo PDF no encontrado en el servidor');
    }
  }
}
