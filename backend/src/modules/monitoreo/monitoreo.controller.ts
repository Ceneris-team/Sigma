import { LecturaFicha } from '../upload/lectura-ficha.decorator';
import { IdentidadService } from '../identidad/identidad.service';
import {
  BadRequestException,
  ForbiddenException,
  Controller,
  Get,
  Post,
  Patch,
  Delete,
  Param,
  Query,
  Body,
  Request,
  Res,
  ParseUUIDPipe,
  HttpCode,
  HttpStatus,
  UploadedFile,
  UseInterceptors,
  UseGuards,
} from '@nestjs/common';
import { RequiereModulo } from '../../common/guards/modulo-activo.guard';
import type { Response } from 'express';
import { FileInterceptor } from '../upload/multipart-seguro';
import { diskStorage } from 'multer';
import { extname, join } from 'path';
import { mkdirSync } from 'fs';
import { randomBytes } from 'crypto';
import { PDFDocument, rgb, degrees } from 'pdf-lib';
import { FormatoExport } from '../configuracion-espacio/preset-export.guard';
import { ROLES_BASE_DATOS, ROLES_FIRMA_FINAL } from '../../db/rbac-catalogo';
import { programaActual } from '../../common/programa-contexto';
import {
  Idempotente,
  IdempotenciaInterceptor,
} from '../../common/idempotencia/idempotencia.interceptor';
import { MonitoreoService } from './monitoreo.service';
import { MonitoreoDosimetriaService } from './monitoreo-dosimetria.service';
import { DosimetriaPdfService } from './dosimetria-pdf.service';
import { SonometriaPdfService } from './sonometria-pdf.service';
import { VibracionPdfExtraccionService } from './vibracion-pdf-extraccion.service';
import { VibracionPlantillaExportService } from './vibracion-plantilla-export.service';
import { VibracionPlantillaPdfExportService } from './vibracion-plantilla-pdf-export.service';
import { DosimetriaExportService } from './dosimetria-export.service';
import { DosimetriaPdfExportService } from './dosimetria-pdf-export.service';
import { PolvoExportService } from './polvo-export.service';
import { PolvoPdfExportService } from './polvo-pdf-export.service';
import { ArsenicoExportService } from './arsenico-export.service';
import { ArsenicoPdfExportService } from './arsenico-pdf-export.service';
import { IluminacionPlantillaExportService } from './iluminacion-plantilla-export.service';
import { IluminacionPlantillaPdfExportService } from './iluminacion-plantilla-pdf-export.service';
import { SonometriaPlantillaExportService } from './sonometria-plantilla-export.service';
import { SonometriaPlantillaPdfExportService } from './sonometria-plantilla-pdf-export.service';
import { PlomoExportService } from './plomo-export.service';
import { PlomoPdfExportService } from './plomo-pdf-export.service';
import { NeblinaAcidaExportService } from './neblina-acida-export.service';
import { NeblinaAcidaPdfExportService } from './neblina-acida-pdf-export.service';
import { MetalesPesadosExportService } from './metales-pesados-export.service';
import { MetalesPesadosPdfExportService } from './metales-pesados-pdf-export.service';
import { HumosMetalicosExportService } from './humos-metalicos-export.service';
import { HumosMetalicosPdfExportService } from './humos-metalicos-pdf-export.service';
import { GasesVocExportService } from './gases-voc-export.service';
import { GasesVocPdfExportService } from './gases-voc-pdf-export.service';
import { GasesSo2H2sExportService } from './gases-so2-h2s-export.service';
import { GasesSo2H2sPdfExportService } from './gases-so2-h2s-pdf-export.service';
import { AcidoInorganicoVolatilExportService } from './acido-inorganico-volatil-export.service';
import { AcidoInorganicoVolatilPdfExportService } from './acido-inorganico-volatil-pdf-export.service';
import { GasesVocBlacklineExportService } from './gases-voc-blackline-export.service';
import { GasesVocBlacklinePdfExportService } from './gases-voc-blackline-pdf-export.service';
import { MonitoreoSiliceService } from './monitoreo-silice.service';
import { MonitoreoSonometriaService } from './monitoreo-sonometria.service';
import { MonitoreoVibracionManoBrazoService } from './monitoreo-vibracion-mano-brazo.service';
import { MonitoreoVibracionCuerpoCompletoService } from './monitoreo-vibracion-cuerpo-completo.service';
import { MonitoreoVibracionPlantillaService } from './monitoreo-vibracion-plantilla.service';
import { MonitoreoPolvoService } from './monitoreo-polvo.service';
import { MonitoreoGasesService } from './monitoreo-gases.service';
import { MonitoreoBiologicosService } from './monitoreo-biologicos.service';
import { MonitoreoEstresTermicoCalorService } from './monitoreo-estres-termico-calor.service';
import { MonitoreoDisergonomicosService } from './monitoreo-disergonomicos.service';
import { MonitoreoPsicosocialService } from './monitoreo-psicosocial.service';
import { MonitoreoIluminacionService } from './monitoreo-iluminacion.service';
import { MonitoreoRadiacionUvService } from './monitoreo-radiacion-uv.service';
import { MonitoreoUsoPantallasService } from './monitoreo-uso-pantallas.service';
import { MonitoreoEstresTermicoFrioService } from './monitoreo-estres-termico-frio.service';
import { GuardarFichaRadiacionUvDto } from './dto/guardar-ficha-radiacion-uv.dto';
import { GuardarFichaUsoPantallasDto } from './dto/guardar-ficha-uso-pantallas.dto';
import {
  GuardarFichaDinamicaDto,
  ResolverConflictoFichaDto,
} from './dto/guardar-ficha-dinamica.dto';
import { MonitoreoFichaDinamicaService } from './monitoreo-ficha-dinamica.service';
import { MonitoreoFichaDinamicaExportService } from './monitoreo-ficha-dinamica-export.service';
import { GuardarFichaEstresTermicoCalorDto } from './dto/guardar-ficha-estres-termico-calor.dto';
import { GuardarFichaEstresTermicoFrioDto } from './dto/guardar-ficha-estres-termico-frio.dto';
import { GuardarFichaDisergonomicosDto } from './dto/guardar-ficha-disergonomicos.dto';
import { GuardarFichaPsicosocialDto } from './dto/guardar-ficha-psicosocial.dto';
import { GuardarFichaIluminacionDto } from './dto/guardar-ficha-iluminacion.dto';
import { GuardarFichaGasesDto } from './dto/guardar-ficha-gases.dto';
import { GuardarFichaBiologicosDto } from './dto/guardar-ficha-biologicos.dto';
import { GuardarFichaVibracionCuerpoCompletoDto } from './dto/guardar-ficha-vibracion-cuerpo-completo.dto';
import { GuardarFichaSiliceDto } from './dto/guardar-ficha-silice.dto';
import { GuardarFichaSonometriaDto } from './dto/guardar-ficha-sonometria.dto';
import { GuardarFichaVibracionManoBrazoDto } from './dto/guardar-ficha-vibracion-mano-brazo.dto';
import { GuardarFichaVibracionPlantillaDto } from './dto/guardar-ficha-vibracion-plantilla.dto';
import { GuardarFichaPolvoDto } from './dto/guardar-ficha-polvo.dto';
import { CadenasCustodiaService } from '../cadenas-custodia/cadenas-custodia.service';
import { BaseDatosService } from './base-datos.service';
import { GuardarFichaDosimetriaDto } from './dto/guardar-ficha-dosimetria.dto';
import { CrearFichaDto } from './dto/crear-ficha.dto';
import { FirmasPendienteDto, GuardarFirmasDto } from './dto/guardar-firmas.dto';
import { SyncFichasDto } from './dto/sync-fichas.dto';
import { ObservarFichaDto, AnularFichaDto } from './dto/revisar-ficha.dto';
import { RequiereAuth } from '../auth/decorators/public.decorator';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { JwtPayload } from '../auth/jwt-payload.interface';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import {
  PermisosGuard,
  RequierePermiso,
} from '../../common/guards/permisos.guard';
import { FotoCampoFilePipe } from './pipes/foto-campo-file.pipe';
import { VersionAgenteExportService } from './version-agente-export.service';
import { ActualizarFotoFichaDto } from './dto/actualizar-foto-ficha.dto';
import { ActualizarCamposGenericosFichaDto } from './dto/actualizar-campos-genericos-ficha.dto';
import { ActualizarArchivoEquipoDto } from './dto/actualizar-archivo-equipo.dto';

type PeticionConUsuario = { user?: JwtPayload };

@RequiereModulo('campo')
@Controller('monitoreo')
export class MonitoreoController {
  constructor(
    private readonly identidad: IdentidadService,
    private readonly monitoreoService: MonitoreoService,
    private readonly versionExport: VersionAgenteExportService,
    private readonly dosimetriaService: MonitoreoDosimetriaService,
    private readonly dosimetriaPdfService: DosimetriaPdfService,
    private readonly vibracionPdfExtraccionService: VibracionPdfExtraccionService,
    private readonly vibracionPlantillaExportService: VibracionPlantillaExportService,
    private readonly vibracionPlantillaPdfExportService: VibracionPlantillaPdfExportService,
    private readonly dosimetriaExportService: DosimetriaExportService,
    private readonly dosimetriaPdfExportService: DosimetriaPdfExportService,
    private readonly polvoExportService: PolvoExportService,
    private readonly polvoPdfExportService: PolvoPdfExportService,
    private readonly arsenicoExportService: ArsenicoExportService,
    private readonly arsenicoPdfExportService: ArsenicoPdfExportService,
    private readonly iluminacionPlantillaExportService: IluminacionPlantillaExportService,
    private readonly iluminacionPlantillaPdfExportService: IluminacionPlantillaPdfExportService,
    private readonly sonometriaPlantillaExportService: SonometriaPlantillaExportService,
    private readonly sonometriaPlantillaPdfExportService: SonometriaPlantillaPdfExportService,
    private readonly humosMetalicosExportService: HumosMetalicosExportService,
    private readonly humosMetalicosPdfExportService: HumosMetalicosPdfExportService,
    private readonly gasesVocExportService: GasesVocExportService,
    private readonly gasesVocPdfExportService: GasesVocPdfExportService,
    private readonly gasesSo2H2sExportService: GasesSo2H2sExportService,
    private readonly gasesSo2H2sPdfExportService: GasesSo2H2sPdfExportService,
    private readonly acidoInorganicoVolatilExportService: AcidoInorganicoVolatilExportService,
    private readonly acidoInorganicoVolatilPdfExportService: AcidoInorganicoVolatilPdfExportService,
    private readonly gasesVocBlacklineExportService: GasesVocBlacklineExportService,
    private readonly gasesVocBlacklinePdfExportService: GasesVocBlacklinePdfExportService,
    private readonly plomoExportService: PlomoExportService,
    private readonly plomoPdfExportService: PlomoPdfExportService,
    private readonly neblinaAcidaExportService: NeblinaAcidaExportService,
    private readonly neblinaAcidaPdfExportService: NeblinaAcidaPdfExportService,
    private readonly metalesPesadosExportService: MetalesPesadosExportService,
    private readonly metalesPesadosPdfExportService: MetalesPesadosPdfExportService,
    private readonly siliceService: MonitoreoSiliceService,
    private readonly sonometriaService: MonitoreoSonometriaService,
    private readonly vibracionManoBrazoService: MonitoreoVibracionManoBrazoService,
    private readonly vibracionCuerpoCompletoService: MonitoreoVibracionCuerpoCompletoService,
    private readonly vibracionPlantillaService: MonitoreoVibracionPlantillaService,
    private readonly polvoService: MonitoreoPolvoService,
    private readonly gasesService: MonitoreoGasesService,
    private readonly biologicosService: MonitoreoBiologicosService,
    private readonly estresTermicoCalorService: MonitoreoEstresTermicoCalorService,
    private readonly disergonomicosService: MonitoreoDisergonomicosService,
    private readonly psicosocialService: MonitoreoPsicosocialService,
    private readonly iluminacionService: MonitoreoIluminacionService,
    private readonly radiacionUvService: MonitoreoRadiacionUvService,
    private readonly usoPantallasService: MonitoreoUsoPantallasService,
    private readonly fichaDinamicaService: MonitoreoFichaDinamicaService,
    private readonly fichaDinamicaExport: MonitoreoFichaDinamicaExportService,
    private readonly estresTermicoFrioService: MonitoreoEstresTermicoFrioService,
    private readonly sonometriaPdfService: SonometriaPdfService,
    private readonly cadenasCustodiaService: CadenasCustodiaService,
    private readonly baseDatosService: BaseDatosService,
  ) {}

  /**
   * Envuelve el guardado de una ficha de campo para aplicar la
   * transición automática de estado: Borrador → Pendiente cuando todos los
   * campos y firmas quedaron completos, y de vuelta a Borrador si falta algo.
   * Devuelve el estado resultante en `estadoFicha` para que el formulario pueda
   * informarlo sin una petición extra.
   */
  private async conEstadoRecalculado<
    T extends { fichaId?: string; versionEdicion?: number },
  >(guardado: Promise<T>): Promise<T & { estadoFicha?: string | null }> {
    const resultado = await guardado;
    if (!resultado?.fichaId) return resultado;
    // permitirAutoPromocion=false: el guardado de datos de la ficha nunca debe
    // subirla de Borrador a Pendiente por su cuenta. Esa promoción solo ocurre
    // cuando el monitorista lo decide explícitamente en el modal de
    // confirmación del panel de firmas (guardarFirmas / enviar-a-informes).
    // Si se dejara en `true` acá, completar el último campo de una ficha cuya
    // firma ya estaba guardada la enviaba a Informes sin pasar por ese modal.
    const estadoFicha = await this.monitoreoService.recalcularEstadoFicha(
      resultado.fichaId,
      false,
      resultado.versionEdicion,
    );
    return { ...resultado, estadoFicha };
  }

  /**
   * Catálogo de agentes de higiene DEL PROGRAMA de la petición. Ya no devuelve
   * la tabla entera: desde la Fase 1 cada programa tiene sus propias filas y
   * las pantallas que resuelven su agente por nombre exacto contra esta lista
   * verían dos "Dosimetría" si se mezclaran. El viejo `?catalogo=…` se ignora:
   * el catálogo del espacio ES el del programa de la petición.
   */
  @Get('agentes')
  listarAgentes() {
    return this.monitoreoService.listarAgentes();
  }

  /**
   * HT-43 (SIG-342): definición vigente de un agente con formulario diseñado,
   * para que la ficha única la renderice. 422 si el agente es de código.
   */
  @Get('agentes/:id/definicion')
  definicionAgente(@Param('id', ParseUUIDPipe) agenteId: string) {
    return this.fichaDinamicaService.obtenerDefinicion(agenteId);
  }

  @Get('equipos')
  buscarEquipos(
    @Query('q') query?: string,
    @Query('tipo_equipo_id') tipoEquipoId?: string,
    @Query('proyecto_id') proyectoId?: string,
  ) {
    return this.monitoreoService.buscarEquipos(query, tipoEquipoId, proyectoId);
  }

  @Get('personal/buscar')
  buscarPersonalPorPrefijo(
    @Query('q') q?: string,
    @Query('proyecto_id') proyectoId?: string,
    @Query('fecha_campo') fechaCampo?: string,
  ) {
    return this.monitoreoService.buscarPersonalPorPrefijo(
      q ?? '',
      proyectoId,
      fechaCampo,
    );
  }

  @Get('personal/:dni')
  buscarPersonalPorDni(
    @Param('dni') dni: string,
    @Query('proyecto_id') proyectoId?: string,
    @Query('fecha_campo') fechaCampo?: string,
  ) {
    return this.monitoreoService.buscarPersonalPorDni(
      dni,
      proyectoId,
      fechaCampo,
    );
  }

  /** Headcount / lista de activos por DNI (mismo payload enriquecido). */
  @Get('headcount/:dni')
  buscarHeadcountPorDni(
    @Param('dni') dni: string,
    @Query('proyecto_id') proyectoId?: string,
    @Query('fecha_campo') fechaCampo?: string,
  ) {
    return this.monitoreoService.buscarPersonalPorDni(
      dni,
      proyectoId,
      fechaCampo,
    );
  }

  @Get('proyectos')
  listarProyectos(@Query('programa') programa?: string) {
    return this.monitoreoService.listarProyectos(programa);
  }

  /** Roster del proyecto para el buscador "Nombre del trabajador". El rol de
   *  quien consulta decide si los monitoristas aparecen como evaluables. */
  @Get('personal-proyecto')
  listarPersonalProyecto(
    @Query('proyecto_id', ParseUUIDPipe) proyectoId: string,
    @Request() req: PeticionConUsuario,
  ) {
    return this.monitoreoService.listarPersonalProyecto(
      proyectoId,
      req.user?.rolNombre ?? null,
    );
  }

  @Get('dosimetria/codigo-cadena')
  codigoCadenaDosimetria(
    @Query('proyecto_id', ParseUUIDPipe) proyectoId: string,
  ) {
    return this.dosimetriaService.generarCodigoCadena(proyectoId);
  }

  @Get('dosimetria/prefill')
  prefillDosimetria(
    @Query('proyecto_id', ParseUUIDPipe) proyectoId: string,
    @Query('dni') dni: string | undefined,
    @Request() req: PeticionConUsuario,
  ) {
    return this.dosimetriaService.obtenerPrefill(
      proyectoId,
      dni,
      req.user?.sub ?? null,
    );
  }

  /** HT-43-T04 (SIG-345): ficha con formulario diseñado en espacios con motor excel_plantilla. */
  @Get('fichas/:id/export/ficha-dinamica-excel')
  @FormatoExport('excel')
  @RequiereAuth()
  @LecturaFicha()
  async exportarFichaDinamicaExcel(
    @Param('id', ParseUUIDPipe) fichaId: string,
    @Res() res: Response,
  ) {
    const { buffer, nombreArchivo } =
      await this.fichaDinamicaExport.generarExcel(fichaId);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${nombreArchivo}"`,
    );
    res.send(await this.versionExport.anotar(fichaId, buffer, nombreArchivo));
  }

  @Get('fichas/:id/export/dosimetria-excel')
  @FormatoExport('excel')
  @RequiereAuth()
  @LecturaFicha()
  async exportarDosimetriaExcel(
    @Param('id', ParseUUIDPipe) fichaId: string,
    @Res() res: Response,
  ) {
    const { buffer, nombreArchivo } =
      await this.dosimetriaExportService.generarExcel(fichaId);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${nombreArchivo}"`,
    );
    res.send(await this.versionExport.anotar(fichaId, buffer, nombreArchivo));
  }

  /** Exporta la cadena de Vibración de plantilla Excel (Cuerpo Completo o Mano-Brazo) en el formato oficial CEN.VB-01 (Excel). */
  @Get('fichas/:id/export/vibracion-plantilla-excel')
  @FormatoExport('excel')
  @RequiereAuth()
  @LecturaFicha()
  async exportarVibracionPlantillaExcel(
    @Param('id', ParseUUIDPipe) fichaId: string,
    @Res() res: Response,
  ) {
    const { buffer, nombreArchivo } =
      await this.vibracionPlantillaExportService.generarExcel(fichaId);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${nombreArchivo}"`,
    );
    res.send(await this.versionExport.anotar(fichaId, buffer, nombreArchivo));
  }

  /** La misma cadena CEN.DS-01.1, renderizada a PDF (A3 vertical, una página). */
  @Get('fichas/:id/export/dosimetria-pdf')
  @FormatoExport('excel')
  @RequiereAuth()
  @LecturaFicha()
  async exportarDosimetriaPdf(
    @Param('id', ParseUUIDPipe) fichaId: string,
    @Res() res: Response,
  ) {
    const { buffer, nombreArchivo } =
      await this.dosimetriaPdfExportService.generarPdf(fichaId);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${nombreArchivo}"`,
    );
    res.send(await this.versionExport.anotar(fichaId, buffer, nombreArchivo));
  }

  /** La misma cadena CEN.VB-01, renderizada a PDF (A3 horizontal, una página). */
  @Get('fichas/:id/export/vibracion-plantilla-pdf')
  @FormatoExport('excel')
  @RequiereAuth()
  @LecturaFicha()
  async exportarVibracionPlantillaPdf(
    @Param('id', ParseUUIDPipe) fichaId: string,
    @Res() res: Response,
  ) {
    const { buffer, nombreArchivo } =
      await this.vibracionPlantillaPdfExportService.generarPdf(fichaId);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${nombreArchivo}"`,
    );
    res.send(await this.versionExport.anotar(fichaId, buffer, nombreArchivo));
  }

  /** Exporta la cadena de Polvo Respirable y Sílice de plantilla Excel en el formato oficial CEN.DS-01.1 (Excel). */
  @Get('fichas/:id/export/polvo-excel')
  @FormatoExport('excel')
  @RequiereAuth()
  @LecturaFicha()
  async exportarPolvoExcel(
    @Param('id', ParseUUIDPipe) fichaId: string,
    @Res() res: Response,
  ) {
    const { buffer, nombreArchivo } =
      await this.polvoExportService.generarExcel(fichaId);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${nombreArchivo}"`,
    );
    res.send(await this.versionExport.anotar(fichaId, buffer, nombreArchivo));
  }

  /** La misma cadena CEN.DS-01.1 de Polvo, renderizada a PDF (A3 vertical, una página). */
  @Get('fichas/:id/export/polvo-pdf')
  @FormatoExport('excel')
  @RequiereAuth()
  @LecturaFicha()
  async exportarPolvoPdf(
    @Param('id', ParseUUIDPipe) fichaId: string,
    @Res() res: Response,
  ) {
    const { buffer, nombreArchivo } =
      await this.polvoPdfExportService.generarPdf(fichaId);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${nombreArchivo}"`,
    );
    res.send(await this.versionExport.anotar(fichaId, buffer, nombreArchivo));
  }

  /** Exporta la cadena de Arsénico de plantilla Excel en el formato oficial CEN.DS-01.1 (Excel). */
  @Get('fichas/:id/export/arsenico-excel')
  @FormatoExport('excel')
  @RequiereAuth()
  @LecturaFicha()
  async exportarArsenicoExcel(
    @Param('id', ParseUUIDPipe) fichaId: string,
    @Res() res: Response,
  ) {
    const { buffer, nombreArchivo } =
      await this.arsenicoExportService.generarExcel(fichaId);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${nombreArchivo}"`,
    );
    res.send(await this.versionExport.anotar(fichaId, buffer, nombreArchivo));
  }

  /** La misma cadena CEN.DS-01.1 de Arsénico, renderizada a PDF (carta apaisado, una página). */
  @Get('fichas/:id/export/arsenico-pdf')
  @FormatoExport('excel')
  @RequiereAuth()
  @LecturaFicha()
  async exportarArsenicoPdf(
    @Param('id', ParseUUIDPipe) fichaId: string,
    @Res() res: Response,
  ) {
    const { buffer, nombreArchivo } =
      await this.arsenicoPdfExportService.generarPdf(fichaId);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${nombreArchivo}"`,
    );
    res.send(await this.versionExport.anotar(fichaId, buffer, nombreArchivo));
  }

  /** Exporta la cadena de Gases VOC de plantilla Excel en el formato oficial CEN.DS-01.1 (Excel). */
  @Get('fichas/:id/export/gases-voc-excel')
  @FormatoExport('excel')
  @RequiereAuth()
  @LecturaFicha()
  async exportarGasesVocExcel(
    @Param('id', ParseUUIDPipe) fichaId: string,
    @Res() res: Response,
  ) {
    const { buffer, nombreArchivo } =
      await this.gasesVocExportService.generarExcel(fichaId);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${nombreArchivo}"`,
    );
    res.send(await this.versionExport.anotar(fichaId, buffer, nombreArchivo));
  }

  /** La misma cadena CEN.DS-01.1 de Gases VOC, renderizada a PDF (carta apaisado, una página). */
  @Get('fichas/:id/export/gases-voc-pdf')
  @FormatoExport('excel')
  @RequiereAuth()
  @LecturaFicha()
  async exportarGasesVocPdf(
    @Param('id', ParseUUIDPipe) fichaId: string,
    @Res() res: Response,
  ) {
    const { buffer, nombreArchivo } =
      await this.gasesVocPdfExportService.generarPdf(fichaId);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${nombreArchivo}"`,
    );
    res.send(await this.versionExport.anotar(fichaId, buffer, nombreArchivo));
  }

  /** Exporta la cadena de Gases SO2 y H2S de plantilla Excel en el formato oficial CEN.DS-01.1 (Excel). */
  @Get('fichas/:id/export/gases-so2-h2s-excel')
  @FormatoExport('excel')
  @RequiereAuth()
  @LecturaFicha()
  async exportarGasesSo2H2sExcel(
    @Param('id', ParseUUIDPipe) fichaId: string,
    @Res() res: Response,
  ) {
    const { buffer, nombreArchivo } =
      await this.gasesSo2H2sExportService.generarExcel(fichaId);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${nombreArchivo}"`,
    );
    res.send(await this.versionExport.anotar(fichaId, buffer, nombreArchivo));
  }

  /** La misma cadena CEN.DS-01.1 de Gases SO2 y H2S, renderizada a PDF (A3 horizontal, una página). */
  @Get('fichas/:id/export/gases-so2-h2s-pdf')
  @FormatoExport('excel')
  @RequiereAuth()
  @LecturaFicha()
  async exportarGasesSo2H2sPdf(
    @Param('id', ParseUUIDPipe) fichaId: string,
    @Res() res: Response,
  ) {
    const { buffer, nombreArchivo } =
      await this.gasesSo2H2sPdfExportService.generarPdf(fichaId);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${nombreArchivo}"`,
    );
    res.send(await this.versionExport.anotar(fichaId, buffer, nombreArchivo));
  }

  /** Exporta la cadena de Ácido Inorgánico Volátil de plantilla Excel en el formato oficial (Excel). */
  @Get('fichas/:id/export/acido-inorganico-volatil-excel')
  @FormatoExport('excel')
  @RequiereAuth()
  @LecturaFicha()
  async exportarAcidoInorganicoVolatilExcel(
    @Param('id', ParseUUIDPipe) fichaId: string,
    @Res() res: Response,
  ) {
    const { buffer, nombreArchivo } =
      await this.acidoInorganicoVolatilExportService.generarExcel(fichaId);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${nombreArchivo}"`,
    );
    res.send(await this.versionExport.anotar(fichaId, buffer, nombreArchivo));
  }

  /** La misma cadena de Ácido Inorgánico Volátil, renderizada a PDF (A3 vertical, una página). */
  @Get('fichas/:id/export/acido-inorganico-volatil-pdf')
  @FormatoExport('excel')
  @RequiereAuth()
  @LecturaFicha()
  async exportarAcidoInorganicoVolatilPdf(
    @Param('id', ParseUUIDPipe) fichaId: string,
    @Res() res: Response,
  ) {
    const { buffer, nombreArchivo } =
      await this.acidoInorganicoVolatilPdfExportService.generarPdf(fichaId);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${nombreArchivo}"`,
    );
    res.send(await this.versionExport.anotar(fichaId, buffer, nombreArchivo));
  }

  /** Exporta la cadena de Gases VOC Blackline de plantilla Excel en el formato oficial CEN.GAS-01.1 (Excel). */
  @Get('fichas/:id/export/gases-voc-blackline-excel')
  @FormatoExport('excel')
  @RequiereAuth()
  @LecturaFicha()
  async exportarGasesVocBlacklineExcel(
    @Param('id', ParseUUIDPipe) fichaId: string,
    @Res() res: Response,
  ) {
    const { buffer, nombreArchivo } =
      await this.gasesVocBlacklineExportService.generarExcel(fichaId);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${nombreArchivo}"`,
    );
    res.send(await this.versionExport.anotar(fichaId, buffer, nombreArchivo));
  }

  /** La misma cadena CEN.GAS-01.1 de Gases VOC Blackline, renderizada a PDF (A3 vertical, una página). */
  @Get('fichas/:id/export/gases-voc-blackline-pdf')
  @FormatoExport('excel')
  @RequiereAuth()
  @LecturaFicha()
  async exportarGasesVocBlacklinePdf(
    @Param('id', ParseUUIDPipe) fichaId: string,
    @Res() res: Response,
  ) {
    const { buffer, nombreArchivo } =
      await this.gasesVocBlacklinePdfExportService.generarPdf(fichaId);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${nombreArchivo}"`,
    );
    res.send(await this.versionExport.anotar(fichaId, buffer, nombreArchivo));
  }

  /** Exporta la cadena de Iluminación de plantilla Excel en el formato oficial CEN.SN-01 (Excel). */
  @Get('fichas/:id/export/iluminacion-plantilla-excel')
  @FormatoExport('excel')
  @RequiereAuth()
  @LecturaFicha()
  async exportarIluminacionPlantillaExcel(
    @Param('id', ParseUUIDPipe) fichaId: string,
    @Res() res: Response,
  ) {
    const { buffer, nombreArchivo } =
      await this.iluminacionPlantillaExportService.generarExcel(fichaId);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${nombreArchivo}"`,
    );
    res.send(await this.versionExport.anotar(fichaId, buffer, nombreArchivo));
  }

  /** La misma cadena CEN.SN-01 de Iluminación, renderizada a PDF. */
  @Get('fichas/:id/export/iluminacion-plantilla-pdf')
  @FormatoExport('excel')
  @RequiereAuth()
  @LecturaFicha()
  async exportarIluminacionPlantillaPdf(
    @Param('id', ParseUUIDPipe) fichaId: string,
    @Res() res: Response,
  ) {
    const { buffer, nombreArchivo } =
      await this.iluminacionPlantillaPdfExportService.generarPdf(fichaId);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${nombreArchivo}"`,
    );
    res.send(await this.versionExport.anotar(fichaId, buffer, nombreArchivo));
  }

  /** Exporta la cadena de Sonometría de plantilla Excel en el formato oficial CEN.SN-01 (Excel). */
  @Get('fichas/:id/export/sonometria-plantilla-excel')
  @FormatoExport('excel')
  @RequiereAuth()
  @LecturaFicha()
  async exportarSonometriaPlantillaExcel(
    @Param('id', ParseUUIDPipe) fichaId: string,
    @Res() res: Response,
  ) {
    const { buffer, nombreArchivo } =
      await this.sonometriaPlantillaExportService.generarExcel(fichaId);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${nombreArchivo}"`,
    );
    res.send(await this.versionExport.anotar(fichaId, buffer, nombreArchivo));
  }

  /** La misma cadena CEN.SN-01 de Sonometría, renderizada a PDF. */
  @Get('fichas/:id/export/sonometria-plantilla-pdf')
  @FormatoExport('excel')
  @RequiereAuth()
  @LecturaFicha()
  async exportarSonometriaPlantillaPdf(
    @Param('id', ParseUUIDPipe) fichaId: string,
    @Res() res: Response,
  ) {
    const { buffer, nombreArchivo } =
      await this.sonometriaPlantillaPdfExportService.generarPdf(fichaId);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${nombreArchivo}"`,
    );
    res.send(await this.versionExport.anotar(fichaId, buffer, nombreArchivo));
  }

  /** Exporta la cadena de Humos Metálicos de plantilla Excel en el formato oficial del cliente (Excel). */
  @Get('fichas/:id/export/humos-metalicos-excel')
  @FormatoExport('excel')
  @RequiereAuth()
  @LecturaFicha()
  async exportarHumosMetalicosExcel(
    @Param('id', ParseUUIDPipe) fichaId: string,
    @Res() res: Response,
  ) {
    const { buffer, nombreArchivo } =
      await this.humosMetalicosExportService.generarExcel(fichaId);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${nombreArchivo}"`,
    );
    res.send(await this.versionExport.anotar(fichaId, buffer, nombreArchivo));
  }

  /** La misma cadena de Humos Metálicos, renderizada a PDF (A3 vertical, una página). */
  @Get('fichas/:id/export/humos-metalicos-pdf')
  @FormatoExport('excel')
  @RequiereAuth()
  @LecturaFicha()
  async exportarHumosMetalicosPdf(
    @Param('id', ParseUUIDPipe) fichaId: string,
    @Res() res: Response,
  ) {
    const { buffer, nombreArchivo } =
      await this.humosMetalicosPdfExportService.generarPdf(fichaId);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${nombreArchivo}"`,
    );
    res.send(await this.versionExport.anotar(fichaId, buffer, nombreArchivo));
  }

  /** Exporta la cadena de Plomo de plantilla Excel en el formato oficial CEN.DS-01.1 (Excel). */
  @Get('fichas/:id/export/plomo-excel')
  @FormatoExport('excel')
  @RequiereAuth()
  @LecturaFicha()
  async exportarPlomoExcel(
    @Param('id', ParseUUIDPipe) fichaId: string,
    @Res() res: Response,
  ) {
    const { buffer, nombreArchivo } =
      await this.plomoExportService.generarExcel(fichaId);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${nombreArchivo}"`,
    );
    res.send(await this.versionExport.anotar(fichaId, buffer, nombreArchivo));
  }

  /** La misma cadena CEN.DS-01.1 de Plomo, renderizada a PDF (A3 vertical, una página). */
  @Get('fichas/:id/export/plomo-pdf')
  @FormatoExport('excel')
  @RequiereAuth()
  @LecturaFicha()
  async exportarPlomoPdf(
    @Param('id', ParseUUIDPipe) fichaId: string,
    @Res() res: Response,
  ) {
    const { buffer, nombreArchivo } =
      await this.plomoPdfExportService.generarPdf(fichaId);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${nombreArchivo}"`,
    );
    res.send(await this.versionExport.anotar(fichaId, buffer, nombreArchivo));
  }

  /** Exporta la cadena de Ácido Sulfúrico (Neblinas Ácidas) de plantilla Excel en el formato oficial (Excel). */
  @Get('fichas/:id/export/neblina-acida-excel')
  @FormatoExport('excel')
  @RequiereAuth()
  @LecturaFicha()
  async exportarNeblinaAcidaExcel(
    @Param('id', ParseUUIDPipe) fichaId: string,
    @Res() res: Response,
  ) {
    const { buffer, nombreArchivo } =
      await this.neblinaAcidaExportService.generarExcel(fichaId);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${nombreArchivo}"`,
    );
    res.send(await this.versionExport.anotar(fichaId, buffer, nombreArchivo));
  }

  /**
   * Cadena de Metales Pesados en el formato oficial del cliente (hoja A4
   * apaisada, `printArea A1:S45`). A diferencia de sus cinco hermanos de la
   * familia de Polvo, este formato es de monitoreo de **área**: admite fichas
   * sin colaborador, donde nombre/registro/régimen salen con "No aplica".
   */
  @Get('fichas/:id/export/metales-pesados-excel')
  @FormatoExport('excel')
  @RequiereAuth()
  @LecturaFicha()
  async exportarMetalesPesadosExcel(
    @Param('id', ParseUUIDPipe) fichaId: string,
    @Res() res: Response,
  ) {
    const { buffer, nombreArchivo } =
      await this.metalesPesadosExportService.generarExcel(fichaId);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${nombreArchivo}"`,
    );
    res.send(await this.versionExport.anotar(fichaId, buffer, nombreArchivo));
  }

  /** La misma cadena de Metales Pesados, renderizada a PDF (A4 apaisado, una página). */
  @Get('fichas/:id/export/metales-pesados-pdf')
  @FormatoExport('excel')
  @RequiereAuth()
  @LecturaFicha()
  async exportarMetalesPesadosPdf(
    @Param('id', ParseUUIDPipe) fichaId: string,
    @Res() res: Response,
  ) {
    const { buffer, nombreArchivo } =
      await this.metalesPesadosPdfExportService.generarPdf(fichaId);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${nombreArchivo}"`,
    );
    res.send(await this.versionExport.anotar(fichaId, buffer, nombreArchivo));
  }

  /** La misma cadena de Neblina Ácida, renderizada a PDF (A3 vertical, una página). */
  @Get('fichas/:id/export/neblina-acida-pdf')
  @FormatoExport('excel')
  @RequiereAuth()
  @LecturaFicha()
  async exportarNeblinaAcidaPdf(
    @Param('id', ParseUUIDPipe) fichaId: string,
    @Res() res: Response,
  ) {
    const { buffer, nombreArchivo } =
      await this.neblinaAcidaPdfExportService.generarPdf(fichaId);
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${nombreArchivo}"`,
    );
    res.send(await this.versionExport.anotar(fichaId, buffer, nombreArchivo));
  }

  @Post('dosimetria/extraer-pdf')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(FileInterceptor('pdf'))
  extraerPdfDosimetria(@UploadedFile() pdf: Express.Multer.File) {
    if (!pdf) {
      throw new BadRequestException(
        'No se recibió archivo. Usa el campo "pdf".',
      );
    }
    if (pdf.mimetype !== 'application/pdf') {
      throw new BadRequestException(
        `Formato inválido: se recibió "${pdf.mimetype}". Solo se aceptan archivos PDF.`,
      );
    }
    return this.dosimetriaPdfService.extraer(pdf.buffer);
  }

  /** Autocompletado de una fila de "Resultados de evaluación" de sonometría a
   *  partir del reporte del sonómetro Larson Davis LxT. */
  @Post('sonometria/extraer-pdf')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(FileInterceptor('pdf'))
  extraerPdfSonometria(@UploadedFile() pdf: Express.Multer.File) {
    if (!pdf) {
      throw new BadRequestException(
        'No se recibió archivo. Usa el campo "pdf".',
      );
    }
    if (pdf.mimetype !== 'application/pdf') {
      throw new BadRequestException(
        `Formato inválido: se recibió "${pdf.mimetype}". Solo se aceptan archivos PDF.`,
      );
    }
    return this.sonometriaPdfService.extraer(pdf.buffer);
  }

  @Post('vibracion-plantilla/extraer-pdf')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(FileInterceptor('pdf'))
  extraerPdfVibracionPlantilla(@UploadedFile() pdf: Express.Multer.File) {
    if (!pdf) {
      throw new BadRequestException(
        'No se recibió archivo. Usa el campo "pdf".',
      );
    }
    if (pdf.mimetype !== 'application/pdf') {
      throw new BadRequestException(
        `Formato inválido: se recibió "${pdf.mimetype}". Solo se aceptan archivos PDF.`,
      );
    }
    return this.vibracionPdfExtraccionService.extraer(pdf.buffer);
  }

  // Requiere auth real (a diferencia del resto de @Post de este controller):
  // sin esto req.user siempre es undefined y `creadoPor` queda null, lo que
  // rompe "solo yo veo/borro mis propios borradores" en el espacio activo.
  @Post('fichas/dosimetria')
  @Idempotente()
  @RequiereAuth()
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.CREATED)
  guardarFichaDosimetria(
    @Body() dto: GuardarFichaDosimetriaDto,
    @Request() req: PeticionConUsuario,
  ) {
    const usuarioId = req.user?.sub ?? null;
    return this.conEstadoRecalculado(
      this.dosimetriaService.guardar(dto, usuarioId),
    );
  }

  @Get('silice/prefill')
  prefillSilice(
    @Query('proyecto_id', ParseUUIDPipe) proyectoId: string,
    @Query('dni') dni: string | undefined,
    @Request() req: PeticionConUsuario,
  ) {
    return this.siliceService.obtenerPrefill(
      proyectoId,
      'Sílice',
      dni,
      req.user?.sub ?? null,
    );
  }

  @Get('particulas-respirables/prefill')
  prefillParticulasRespirables(
    @Query('proyecto_id', ParseUUIDPipe) proyectoId: string,
    @Query('dni') dni: string | undefined,
    @Request() req: PeticionConUsuario,
  ) {
    return this.siliceService.obtenerPrefill(
      proyectoId,
      'Partículas Respirables',
      dni,
      req.user?.sub ?? null,
    );
  }

  @Get('particulas-inhalables/prefill')
  prefillParticulasInhalables(
    @Query('proyecto_id', ParseUUIDPipe) proyectoId: string,
    @Query('dni') dni: string | undefined,
    @Request() req: PeticionConUsuario,
  ) {
    return this.siliceService.obtenerPrefill(
      proyectoId,
      'Partículas Inhalables',
      dni,
      req.user?.sub ?? null,
    );
  }

  @Post('fichas/silice')
  @Idempotente()
  @RequiereAuth()
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.CREATED)
  guardarFichaSilice(
    @Body() dto: GuardarFichaSiliceDto,
    @Request() req: PeticionConUsuario,
  ) {
    const usuarioId = req.user?.sub ?? null;
    return this.conEstadoRecalculado(
      this.siliceService.guardar(dto, usuarioId),
    );
  }

  @Post('fichas/particulas-respirables')
  @Idempotente()
  @RequiereAuth()
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.CREATED)
  guardarFichaParticulasRespirables(
    @Body() dto: GuardarFichaSiliceDto,
    @Request() req: PeticionConUsuario,
  ) {
    const usuarioId = req.user?.sub ?? null;
    return this.conEstadoRecalculado(
      this.siliceService.guardar(dto, usuarioId),
    );
  }

  @Post('fichas/particulas-inhalables')
  @Idempotente()
  @RequiereAuth()
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.CREATED)
  guardarFichaParticulasInhalables(
    @Body() dto: GuardarFichaSiliceDto,
    @Request() req: PeticionConUsuario,
  ) {
    const usuarioId = req.user?.sub ?? null;
    return this.conEstadoRecalculado(
      this.siliceService.guardar(dto, usuarioId),
    );
  }

  @Get('humos-metalicos/prefill')
  prefillHumosMetalicos(
    @Query('proyecto_id', ParseUUIDPipe) proyectoId: string,
    @Query('dni') dni: string | undefined,
    @Request() req: PeticionConUsuario,
  ) {
    return this.siliceService.obtenerPrefill(
      proyectoId,
      'Humos Metálicos',
      dni,
      req.user?.sub ?? null,
    );
  }

  @Post('fichas/humos-metalicos')
  @Idempotente()
  @RequiereAuth()
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.CREATED)
  guardarFichaHumosMetalicos(
    @Body() dto: GuardarFichaSiliceDto,
    @Request() req: PeticionConUsuario,
  ) {
    const usuarioId = req.user?.sub ?? null;
    return this.conEstadoRecalculado(
      this.siliceService.guardar(dto, usuarioId),
    );
  }

  @Get('gases/prefill')
  prefillGases(
    @Query('proyecto_id', ParseUUIDPipe) proyectoId: string,
    @Query('dni') dni: string | undefined,
    @Query('agente') agente: string | undefined,
    @Request() req: PeticionConUsuario,
  ) {
    return this.gasesService.obtenerPrefill(
      proyectoId,
      dni,
      req.user?.sub ?? null,
      agente,
    );
  }

  @Post('fichas/gases')
  @Idempotente()
  @RequiereAuth()
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.CREATED)
  guardarFichaGases(
    @Body() dto: GuardarFichaGasesDto,
    @Request() req: PeticionConUsuario,
  ) {
    const usuarioId = req.user?.sub ?? null;
    return this.conEstadoRecalculado(this.gasesService.guardar(dto, usuarioId));
  }

  @Get('biologicos/prefill')
  prefillBiologicos(
    @Query('proyecto_id', ParseUUIDPipe) proyectoId: string,
    @Query('dni') dni: string | undefined,
  ) {
    return this.biologicosService.obtenerPrefill(proyectoId, dni);
  }

  @Post('fichas/biologicos')
  @Idempotente()
  @RequiereAuth()
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.CREATED)
  guardarFichaBiologicos(
    @Body() dto: GuardarFichaBiologicosDto,
    @Request() req: PeticionConUsuario,
  ) {
    const usuarioId = req.user?.sub ?? null;
    return this.conEstadoRecalculado(
      this.biologicosService.guardar(dto, usuarioId),
    );
  }

  @Get('estres-termico-calor/prefill')
  prefillEstresTermicoCalor(
    @Query('proyecto_id', ParseUUIDPipe) proyectoId: string,
    @Query('dni') dni: string | undefined,
  ) {
    return this.estresTermicoCalorService.obtenerPrefill(proyectoId, dni);
  }

  @Post('fichas/estres-termico-calor')
  @Idempotente()
  @RequiereAuth()
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.CREATED)
  guardarFichaEstresTermicoCalor(
    @Body() dto: GuardarFichaEstresTermicoCalorDto,
    @Request() req: PeticionConUsuario,
  ) {
    const usuarioId = req.user?.sub ?? null;
    return this.conEstadoRecalculado(
      this.estresTermicoCalorService.guardar(dto, usuarioId),
    );
  }

  @Get('estres-termico-frio/catalogos')
  catalogosEstresTermicoFrio() {
    return this.estresTermicoFrioService.obtenerCatalogos();
  }

  @Get('estres-termico-frio/prefill')
  prefillEstresTermicoFrio(
    @Query('proyecto_id', ParseUUIDPipe) proyectoId: string,
    @Query('dni') dni: string | undefined,
  ) {
    return this.estresTermicoFrioService.obtenerPrefill(proyectoId, dni);
  }

  @Post('fichas/estres-termico-frio')
  @Idempotente()
  @RequiereAuth()
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.CREATED)
  guardarFichaEstresTermicoFrio(
    @Body() dto: GuardarFichaEstresTermicoFrioDto,
    @Request() req: PeticionConUsuario,
  ) {
    const usuarioId = req.user?.sub ?? null;
    return this.conEstadoRecalculado(
      this.estresTermicoFrioService.guardar(dto, usuarioId),
    );
  }

  @Get('disergonomicos/catalogo')
  catalogoDisergonomicos() {
    return this.disergonomicosService.obtenerCatalogo();
  }

  @Get('disergonomicos/prefill')
  prefillDisergonomicos(
    @Query('proyecto_id', ParseUUIDPipe) proyectoId: string,
    @Query('dni') dni: string | undefined,
  ) {
    return this.disergonomicosService.obtenerPrefill(proyectoId, dni);
  }

  @Post('fichas/disergonomicos')
  @Idempotente()
  @RequiereAuth()
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.CREATED)
  guardarFichaDisergonomicos(
    @Body() dto: GuardarFichaDisergonomicosDto,
    @Request() req: PeticionConUsuario,
  ) {
    const usuarioId = req.user?.sub ?? null;
    return this.conEstadoRecalculado(
      this.disergonomicosService.guardar(dto, usuarioId),
    );
  }

  @Get('uso-pantallas/prefill')
  prefillUsoPantallas(
    @Query('proyecto_id', ParseUUIDPipe) proyectoId: string,
    @Query('dni') dni: string | undefined,
  ) {
    return this.usoPantallasService.obtenerPrefill(proyectoId, dni);
  }

  /** HT-43 (SIG-342): guardado de la ficha única de agentes con formulario diseñado. */
  @Post('fichas/dinamica')
  @Idempotente()
  @RequiereAuth()
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.CREATED)
  guardarFichaDinamica(
    @Body() dto: GuardarFichaDinamicaDto,
    @Request() req: PeticionConUsuario,
  ) {
    const usuarioId = req.user?.sub ?? null;
    return this.conEstadoRecalculado(
      this.fichaDinamicaService.guardar(dto, usuarioId),
    );
  }

  @Get('conflictos-sync')
  @RequiereAuth()
  @UseGuards(JwtAuthGuard, PermisosGuard)
  @RequierePermiso('campo', 'fichas_revisar')
  listarConflictosSync() {
    return this.fichaDinamicaService.listarConflictos();
  }

  @Get('conflictos-sync/:id')
  @RequiereAuth()
  @UseGuards(JwtAuthGuard, PermisosGuard)
  @RequierePermiso('campo', 'fichas_revisar')
  compararConflictoSync(@Param('id', ParseUUIDPipe) id: string) {
    return this.fichaDinamicaService.compararConflicto(id);
  }

  @Post('conflictos-sync/:id/resolver')
  @RequiereAuth()
  @UseGuards(JwtAuthGuard, PermisosGuard)
  @RequierePermiso('campo', 'fichas_revisar')
  @HttpCode(HttpStatus.OK)
  async resolverConflictoSync(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ResolverConflictoFichaDto,
    @Request() req: PeticionConUsuario,
  ) {
    const { fichaAplicadaId, ...resultado } =
      await this.fichaDinamicaService.resolverConflicto(id, dto, req.user!.sub);
    if (fichaAplicadaId && resultado.versionEdicion !== null) {
      await this.monitoreoService.recalcularEstadoFicha(
        fichaAplicadaId,
        false,
        resultado.versionEdicion,
      );
    }
    return resultado;
  }

  @Post('fichas/uso-pantallas')
  @Idempotente()
  @RequiereAuth()
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.CREATED)
  guardarFichaUsoPantallas(
    @Body() dto: GuardarFichaUsoPantallasDto,
    @Request() req: PeticionConUsuario,
  ) {
    const usuarioId = req.user?.sub ?? null;
    return this.conEstadoRecalculado(
      this.usoPantallasService.guardar(dto, usuarioId),
    );
  }

  @Get('psicosocial/catalogo')
  catalogoPsicosocial() {
    return this.psicosocialService.obtenerCatalogo();
  }

  @Get('psicosocial/prefill')
  prefillPsicosocial(
    @Query('proyecto_id', ParseUUIDPipe) proyectoId: string,
    @Query('dni') dni: string | undefined,
  ) {
    return this.psicosocialService.obtenerPrefill(proyectoId, dni);
  }

  @Post('fichas/psicosocial')
  @Idempotente()
  @RequiereAuth()
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.CREATED)
  guardarFichaPsicosocial(
    @Body() dto: GuardarFichaPsicosocialDto,
    @Request() req: PeticionConUsuario,
  ) {
    const usuarioId = req.user?.sub ?? null;
    return this.conEstadoRecalculado(
      this.psicosocialService.guardar(dto, usuarioId),
    );
  }

  @Get('iluminacion/catalogo')
  catalogoIluminacion() {
    return this.iluminacionService.obtenerCatalogo();
  }

  @Get('iluminacion/prefill')
  prefillIluminacion(
    @Query('proyecto_id', ParseUUIDPipe) proyectoId: string,
    @Request() req: PeticionConUsuario,
  ) {
    return this.iluminacionService.obtenerPrefill(
      proyectoId,
      req.user?.sub ?? null,
    );
  }

  @Post('fichas/iluminacion')
  @Idempotente()
  @RequiereAuth()
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.CREATED)
  guardarFichaIluminacion(
    @Body() dto: GuardarFichaIluminacionDto,
    @Request() req: PeticionConUsuario,
  ) {
    const usuarioId = req.user?.sub ?? null;
    return this.conEstadoRecalculado(
      this.iluminacionService.guardar(dto, usuarioId),
    );
  }

  @Get('radiacion-uv/catalogo')
  catalogoRadiacionUv() {
    return this.radiacionUvService.obtenerCatalogo();
  }

  @Get('radiacion-uv/equipos')
  buscarEquiposRadiacionUv(
    @Query('proyecto_id', ParseUUIDPipe) proyectoId: string,
    @Query('q') query?: string,
  ) {
    return this.radiacionUvService.buscarEquiposProyecto(proyectoId, query);
  }

  @Get('radiacion-uv/prefill')
  prefillRadiacionUv(
    @Query('proyecto_id', ParseUUIDPipe) proyectoId: string,
    @Query('dni') dni: string | undefined,
    @Request() req: PeticionConUsuario,
  ) {
    return this.radiacionUvService.obtenerPrefill(
      proyectoId,
      dni,
      req.user?.sub ?? null,
    );
  }

  @Post('fichas/radiacion-uv')
  @Idempotente()
  @RequiereAuth()
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.CREATED)
  guardarFichaRadiacionUv(
    @Body() dto: GuardarFichaRadiacionUvDto,
    @Request() req: PeticionConUsuario,
  ) {
    const usuarioId = req.user?.sub ?? null;
    return this.conEstadoRecalculado(
      this.radiacionUvService.guardar(dto, usuarioId),
    );
  }

  @Get('sonometria/prefill')
  prefillSonometria(
    @Query('proyecto_id', ParseUUIDPipe) proyectoId: string,
    @Request() req: PeticionConUsuario,
  ) {
    return this.sonometriaService.obtenerPrefill(
      proyectoId,
      req.user?.sub ?? null,
    );
  }

  @Post('fichas/sonometria')
  @Idempotente()
  @RequiereAuth()
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.CREATED)
  guardarFichaSonometria(
    @Body() dto: GuardarFichaSonometriaDto,
    @Request() req: PeticionConUsuario,
  ) {
    const usuarioId = req.user?.sub ?? null;
    return this.conEstadoRecalculado(
      this.sonometriaService.guardar(dto, usuarioId),
    );
  }

  @Get('vibracion-mano-brazo/prefill')
  prefillVibracionManoBrazo(
    @Query('proyecto_id', ParseUUIDPipe) proyectoId: string,
    @Query('dni') dni: string | undefined,
    @Request() req: PeticionConUsuario,
  ) {
    return this.vibracionManoBrazoService.obtenerPrefill(
      proyectoId,
      dni,
      req.user?.sub ?? null,
    );
  }

  @Post('fichas/vibracion-mano-brazo')
  @Idempotente()
  @RequiereAuth()
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.CREATED)
  guardarFichaVibracionManoBrazo(
    @Body() dto: GuardarFichaVibracionManoBrazoDto,
    @Request() req: PeticionConUsuario,
  ) {
    const usuarioId = req.user?.sub ?? null;
    return this.conEstadoRecalculado(
      this.vibracionManoBrazoService.guardar(dto, usuarioId),
    );
  }

  @Get('vibracion-cuerpo-completo/prefill')
  prefillVibracionCuerpoCompleto(
    @Query('proyecto_id', ParseUUIDPipe) proyectoId: string,
    @Query('dni') dni: string | undefined,
    @Request() req: PeticionConUsuario,
  ) {
    return this.vibracionCuerpoCompletoService.obtenerPrefill(
      proyectoId,
      dni,
      req.user?.sub ?? null,
    );
  }

  /**
   * Catálogo de equipos fuente de vibración disponibles para autocompletar la
   * ficha. Solo devuelve equipos si el proyecto pertenece a la sede TARMA.
   */
  @Get('vibracion-cuerpo-completo/equipos-fuente')
  equiposFuenteVibracionCuerpoCompleto(
    @Query('proyecto_id', ParseUUIDPipe) proyectoId: string,
  ) {
    return this.vibracionCuerpoCompletoService.listarEquiposFuentePorProyecto(
      proyectoId,
    );
  }

  @Post('fichas/vibracion-cuerpo-completo')
  @Idempotente()
  @RequiereAuth()
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.CREATED)
  guardarFichaVibracionCuerpoCompleto(
    @Body() dto: GuardarFichaVibracionCuerpoCompletoDto,
    @Request() req: PeticionConUsuario,
  ) {
    const usuarioId = req.user?.sub ?? null;
    return this.conEstadoRecalculado(
      this.vibracionCuerpoCompletoService.guardar(dto, usuarioId),
    );
  }

  /** Ficha de Vibración con plantilla Excel (borrador o generación, sin clave externa de equipo). */
  @Post('fichas/vibracion-plantilla')
  @Idempotente()
  @RequiereAuth()
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.CREATED)
  guardarFichaVibracionPlantilla(
    @Body() dto: GuardarFichaVibracionPlantillaDto,
    @Request() req: PeticionConUsuario,
  ) {
    const usuarioId = req.user?.sub ?? null;
    return this.vibracionPlantillaService.guardar(dto, usuarioId);
  }

  /** Fichas de Polvo, Arsénico, Humos Metálicos, Plomo y Metales Pesados con plantilla Excel.
   *  Comparten el endpoint de borrador y generación sin clave externa de equipo. */
  @Post('fichas/polvo')
  @Idempotente()
  @RequiereAuth()
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.CREATED)
  guardarFichaPolvo(
    @Body() dto: GuardarFichaPolvoDto,
    @Request() req: PeticionConUsuario,
  ) {
    const usuarioId = req.user?.sub ?? null;
    return this.polvoService.guardar(dto, usuarioId);
  }

  /** Regenera el PDF FICHA DE CAMPO de la cadena vinculada a la ficha dosimetría. */
  @Post('fichas/:id/cadena/regenerar-pdf')
  @LecturaFicha()
  @HttpCode(HttpStatus.OK)
  regenerarPdfCadenaDosimetria(@Param('id') fichaId: string) {
    return this.cadenasCustodiaService.regenerarPdfDesdeFicha(fichaId);
  }

  /** Descarga la FICHA DE CAMPO (plantilla 2 páginas). Siempre regenera antes de enviar. */
  @Get('fichas/:id/ficha-campo/pdf')
  @LecturaFicha()
  async descargarFichaCampoPdf(
    @Param('id', ParseUUIDPipe) fichaId: string,
    @Request() req: { user?: { email?: string } },
    @Res() res: Response,
  ) {
    const generadoPor = req.user?.email?.trim() || 'SIGMA';
    // HT-43-T04: una ficha con formulario diseñado no tiene plantilla propia;
    // su FICHA DE CAMPO se arma desde su definición.
    const { buffer, fileName, esBorrador } =
      (await this.fichaDinamicaExport.esFichaDinamica(fichaId))
        ? await this.fichaDinamicaExport.generarPdf(fichaId)
        : await this.cadenasCustodiaService.descargarPdfPorFicha(
            fichaId,
            generadoPor,
          );

    let pdfBuffer: Buffer | Uint8Array = buffer;
    if (esBorrador) {
      pdfBuffer = await this.estamparMarcaAguaBorrador(buffer);
    }

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.setHeader('Pragma', 'no-cache');
    // El nombre puede traer tildes/símbolos fuera de ASCII (p. ej. desde el
    // nombre del colaborador); un Content-Disposition crudo con esos
    // caracteres hace que Node lance ERR_INVALID_CHAR. Se envía un nombre
    // ASCII de respaldo más la variante UTF-8 (RFC 5987) para navegadores
    // modernos.
    const fileNameAscii = fileName
      .replace(/[^\x20-\x7E]/g, '_')
      .replace(/"/g, "'");
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${fileNameAscii}"; filename*=UTF-8''${encodeURIComponent(fileName)}`,
    );
    res.send(
      await this.versionExport.anotar(
        fichaId,
        Buffer.from(pdfBuffer),
        fileName,
      ),
    );
  }

  private async estamparMarcaAguaBorrador(buffer: Buffer): Promise<Uint8Array> {
    const pdfDoc = await PDFDocument.load(buffer);
    const pages = pdfDoc.getPages();
    for (const page of pages) {
      const { width, height } = page.getSize();
      const fontSize = Math.min(width, height) * 0.12;
      page.drawText('BORRADOR', {
        x: width / 2 - fontSize * 2.2,
        y: height / 2 - fontSize * 0.3,
        size: fontSize,
        color: rgb(0.85, 0.2, 0.2),
        opacity: 0.18,
        rotate: degrees(-45),
      });
    }
    return pdfDoc.save();
  }

  // Necesita `req.user`: sin él la ficha se guarda con `creadoPor` null, no cae
  // en ninguna tarjeta del grid de Borradores y sin embargo suma al KPI — de ahí
  // el "3 borradores" con todos los monitoristas en "Sin borradores". Desde el
  // cierre de los endpoints públicos lo garantiza el `JwtAuthGuard` global.
  @Post('fichas')
  @Idempotente()
  @RequiereAuth()
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.CREATED)
  crearFicha(@Body() dto: CrearFichaDto, @Request() req: PeticionConUsuario) {
    const usuarioId = req.user?.sub ?? null;
    return this.monitoreoService.crearFicha(dto, usuarioId);
  }

  @Get('fichas')
  listarFichas(@Query('proyecto_id') proyectoId?: string) {
    return this.monitoreoService.listarFichas(proyectoId);
  }

  /** Conteos por estado, agente y fecha: `fichas` solo devuelve las 100 más recientes. */
  @Get('fichas/resumen')
  resumenFichas() {
    return this.monitoreoService.resumenFichas();
  }

  /** Bandeja de borradores del usuario actual (administrador/lider_proyecto ven todos). */
  @Get('fichas/borradores')
  @RequiereAuth()
  @UseGuards(JwtAuthGuard)
  listarBorradores(
    @Query('proyecto_id') proyectoId: string | undefined,
    @Query('agente_id') agenteId: string | undefined,
    @Request() req: PeticionConUsuario,
  ) {
    return this.monitoreoService.listarBorradores(
      proyectoId,
      agenteId,
      req.user?.sub ?? null,
      req.user?.rolNombre ?? '',
    );
  }

  /** "Por completar" (excel_plantilla): cadenas que un monitorista de campo entregó
   *  con "Pasar a revisión". Cola compartida — cualquier monitorista del espacio
   *  puede verlas y completarlas, a diferencia de Borradores (privado). */
  @Get('fichas/pendientes-oficina')
  @RequiereAuth()
  @UseGuards(JwtAuthGuard)
  listarPendientesOficina(
    @Query('proyecto_id') proyectoId: string | undefined,
    @Query('agente_id') agenteId: string | undefined,
  ) {
    return this.monitoreoService.listarPendientesOficina(proyectoId, agenteId);
  }

  /** Bandeja de "Observadas" del monitorista: fichas devueltas por el líder para
   *  corregir y reenviar. Cada monitorista ve solo las suyas. */
  @Get('fichas/observadas')
  @RequiereAuth()
  @UseGuards(JwtAuthGuard)
  listarObservadas(
    @Query('proyecto_id') proyectoId: string | undefined,
    @Request() req: PeticionConUsuario,
  ) {
    return this.monitoreoService.listarFichasObservadas(
      req.user?.sub ?? null,
      req.user?.rolNombre ?? '',
      proyectoId,
    );
  }

  /** Grid de monitoristas con conteo de fichas observadas (líder/admin/owner). */
  @Get('monitoristas-con-observadas')
  @RequiereAuth()
  @UseGuards(JwtAuthGuard)
  listarMonitoristasConObservadas(
    @Query('proyecto_id') proyectoId: string | undefined,
    @Query('programa') programa: string | undefined,
    @Request() req: PeticionConUsuario,
  ) {
    return this.monitoreoService.listarMonitoristasConObservadas(
      req.user?.sub ?? null,
      req.user?.rolNombre ?? '',
      proyectoId,
      programa,
    );
  }

  /** Grid de monitoristas con conteo de borradores (líder/admin/owner). */
  @Get('monitoristas-con-borradores')
  @RequiereAuth()
  @UseGuards(JwtAuthGuard)
  listarMonitoristasConBorradores(
    @Query('proyecto_id') proyectoId: string | undefined,
    @Query('programa') programa: string | undefined,
    @Request() req: PeticionConUsuario,
  ) {
    return this.monitoreoService.listarMonitoristasConBorradores(
      req.user?.sub ?? null,
      req.user?.rolNombre ?? '',
      proyectoId,
      programa,
    );
  }

  /** Selector de carga de data: solo fichas con equipo, sin repetidos en pantalla. */
  @Get('fichas/carga-data/lista')
  listarFichasCargaData(@Query('proyecto_id') proyectoId?: string) {
    return this.monitoreoService.listarFichasCargaData(proyectoId);
  }

  @Get('fichas/export')
  async exportarFichas(
    @Query('proyecto_id') proyectoId: string | undefined,
    @Res() res: Response,
  ) {
    const { buffer, filename } =
      await this.monitoreoService.exportarFichasExcel(proyectoId);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(
      await this.identidad.aplicar(
        Buffer.from(buffer as unknown as Uint8Array),
        'base-datos.xlsx',
      ),
    );
  }

  @Get('fichas/firmas-pendientes')
  listarFichasFirmasPendientes() {
    return this.monitoreoService.listarFichasFirmasPendientes();
  }

  /** Bandeja de revisión (gabinete/líder/administrador): fichas completas/sincronizadas
   *  u observadas, acotadas al programa del usuario salvo administrador. */
  @Get('fichas/pendientes-revision')
  @RequiereAuth()
  @UseGuards(JwtAuthGuard, PermisosGuard)
  @RequierePermiso('campo', 'fichas_revisar')
  listarFichasPendientesRevision(
    @Request() req: PeticionConUsuario,
    @Query('programa') programa?: string,
  ) {
    return this.monitoreoService.listarFichasPendientesRevision(
      req.user?.rolNombre ?? '',
      req.user?.programaId ?? null,
      programa,
    );
  }

  /** Resumen de campos completos/pendientes + estado de firmas, para la ventana
   *  emergente que se abre al entrar a un borrador. */
  @Get('fichas/:id/completitud')
  evaluarCompletitudFicha(@Param('id', ParseUUIDPipe) id: string) {
    return this.monitoreoService.evaluarCompletitudFicha(id);
  }

  /** Envío manual del borrador a Informes, una vez que el monitorista revisó
   *  la ficha. Rechaza la ficha si le falta algún campo obligatorio (incluido el
   *  monitorista que la llenó); la imagen de firma es opcional. */
  @Post('fichas/:id/enviar-a-informes')
  @HttpCode(HttpStatus.OK)
  enviarFichaAInformes(@Param('id', ParseUUIDPipe) id: string) {
    return this.monitoreoService.enviarFichaAInformes(id);
  }

  /** "Cadenas revisadas" del monitorista: sus fichas aprobadas y las devueltas a
   *  corregir. No exige `fichas_revisar`: lo consulta quien creó la ficha. */
  @Get('fichas/revisadas-mias')
  @RequiereAuth()
  @UseGuards(JwtAuthGuard)
  listarFichasRevisadasMias(@Request() req: PeticionConUsuario) {
    return this.monitoreoService.listarFichasRevisadasDeUsuario(
      req.user?.sub ?? '',
      req.user?.rolNombre ?? '',
      req.user?.programaId ?? null,
    );
  }

  /** Fichas aprobadas cuya última acción de aprobación fue del usuario logueado. */
  @Get('fichas/aprobadas-por-mi')
  @RequiereAuth()
  @UseGuards(JwtAuthGuard, PermisosGuard)
  @RequierePermiso('campo', 'fichas_revisar')
  listarFichasAprobadasPorMi(@Request() req: PeticionConUsuario) {
    return this.monitoreoService.listarFichasAprobadasPorUsuario(
      req.user?.sub ?? '',
      req.user?.rolNombre ?? '',
      req.user?.programaId ?? null,
    );
  }

  /** Pestaña "Aprobadas" de la bandeja de gabinete: TODAS las cadenas del
   *  programa ya aprobadas, de cualquier gabinetista (no solo "por mí" como
   *  `aprobadas-por-mi`, que es para el módulo de Informes) — con quién la
   *  aprobó, para poder filtrar en el frontend por agente/gabinetista/fecha.
   *  Misma consulta que la bandeja de firma final, sin exigir esa capacidad. */
  @Get('fichas/aprobadas')
  @RequiereAuth()
  @UseGuards(JwtAuthGuard, PermisosGuard)
  @RequierePermiso('campo', 'fichas_revisar')
  listarFichasAprobadas() {
    return this.monitoreoService.listarFichasAprobadasDelPrograma();
  }

  /** "Base de Datos": tabla plana en el formato auditado del cliente, una
   *  fila por cadena aprobada del programa. Solo ROLES_BASE_DATOS. */
  @RequiereModulo('base_datos')
  @Get('base-datos')
  @RequiereAuth()
  @UseGuards(JwtAuthGuard, PermisosGuard)
  @RequierePermiso('campo', 'fichas_revisar')
  listarBaseDatos(@Request() req: PeticionConUsuario) {
    if (!ROLES_BASE_DATOS.includes(req.user?.rolNombre ?? '')) {
      throw new ForbiddenException('No tienes acceso a la Base de Datos.');
    }
    return this.baseDatosService.listar();
  }

  @RequiereModulo('base_datos')
  @Patch('base-datos/:id')
  @RequiereAuth()
  @UseGuards(JwtAuthGuard, PermisosGuard)
  @RequierePermiso('campo', 'fichas_revisar')
  actualizarBaseDatos(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: { codigo: string; valor: string },
    @Request() req: PeticionConUsuario,
  ) {
    if (!ROLES_BASE_DATOS.includes(req.user?.rolNombre ?? '')) {
      throw new ForbiddenException('No tienes acceso a la Base de Datos.');
    }
    if (!dto?.codigo)
      throw new BadRequestException('Falta el código de columna a editar.');
    return this.baseDatosService.actualizarOverride(
      id,
      dto.codigo,
      dto.valor ?? '',
    );
  }

  @RequiereModulo('base_datos')
  @Get('base-datos/export')
  @RequiereAuth()
  @UseGuards(JwtAuthGuard, PermisosGuard)
  @RequierePermiso('campo', 'fichas_revisar')
  async exportarBaseDatos(
    @Request() req: PeticionConUsuario,
    @Res() res: Response,
  ) {
    if (!ROLES_BASE_DATOS.includes(req.user?.rolNombre ?? '')) {
      throw new ForbiddenException('No tienes acceso a la Base de Datos.');
    }
    const buffer = await this.baseDatosService.exportarExcel();
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="base-datos-${(programaActual()?.codigo ?? 'espacio').toLowerCase()}.xlsx"`,
    );
    res.send(
      await this.identidad.aplicar(
        Buffer.from(buffer as unknown as Uint8Array),
        'base-datos.xlsx',
      ),
    );
  }

  /** Bandeja del aprobador firmante: las cadenas del programa ya aprobadas
   *  por gabinete (cualquier gabinetista), con si él ya la firmó. Solo en
   *  programas cuyo preset tiene firma final. */
  @RequiereModulo('cadenas_por_firmar')
  @Get('fichas/aprobadas-para-firmar')
  @RequiereAuth()
  @UseGuards(JwtAuthGuard, PermisosGuard)
  @RequierePermiso('campo', 'fichas_revisar')
  listarFichasAprobadasParaFirmar(@Request() req: PeticionConUsuario) {
    if (!ROLES_FIRMA_FINAL.includes(req.user?.rolNombre ?? '')) {
      throw new ForbiddenException(
        'Solo el aprobador firmante accede a esta bandeja.',
      );
    }
    return this.monitoreoService.listarFichasAprobadasDelPrograma(true);
  }

  /** El aprobador firmante marca una cadena aprobada como firmada por él: el
   *  próximo PDF exportado lleva también su firma. 422 si el preset del
   *  programa no tiene firma final. */
  @RequiereModulo('cadenas_por_firmar')
  // La URL con el nombre viejo del rol queda como alias para clientes con JS en caché.
  @Patch(['fichas/:id/firma-final', 'fichas/:id/firmar-admin-contrato'])
  @RequiereAuth()
  @UseGuards(JwtAuthGuard, PermisosGuard)
  @RequierePermiso('campo', 'fichas_revisar')
  firmarFinal(
    @Param('id', ParseUUIDPipe) id: string,
    @Request() req: PeticionConUsuario,
  ) {
    if (!ROLES_FIRMA_FINAL.includes(req.user?.rolNombre ?? '')) {
      throw new ForbiddenException(
        'Solo el aprobador firmante puede firmar cadenas.',
      );
    }
    return this.monitoreoService.firmarFinal(id, req.user?.sub ?? '');
  }

  @RequiereModulo('cadenas_por_firmar')
  @Patch([
    'fichas/:id/quitar-firma-final',
    'fichas/:id/quitar-firma-admin-contrato',
  ])
  @RequiereAuth()
  @UseGuards(JwtAuthGuard, PermisosGuard)
  @RequierePermiso('campo', 'fichas_revisar')
  quitarFirmaFinal(
    @Param('id', ParseUUIDPipe) id: string,
    @Request() req: PeticionConUsuario,
  ) {
    if (!ROLES_FIRMA_FINAL.includes(req.user?.rolNombre ?? '')) {
      throw new ForbiddenException(
        'Solo el aprobador firmante puede quitar su firma.',
      );
    }
    return this.monitoreoService.quitarFirmaFinal(id);
  }

  /** Detalle completo (campos + firmas) para la ventana emergente de revisión
   *  del monitorista en "Firmas pendientes → Capturadas". */
  @Get('fichas/:id/revision')
  obtenerDetalleFichaParaRevision(@Param('id', ParseUUIDPipe) id: string) {
    return this.monitoreoService.obtenerDetalleFichaParaRevision(id);
  }

  @Patch('fichas/:id/marcar-origen-offline')
  marcarFichaOrigenOffline(@Param('id', ParseUUIDPipe) id: string) {
    return this.monitoreoService.marcarFichaOrigenOffline(id);
  }

  /** El monitorista culmina su ficha y la envía a revisión (borrador/observado → completa). */
  @Patch('fichas/:id/enviar-revision')
  @RequiereAuth()
  @UseGuards(JwtAuthGuard)
  enviarRevisionFicha(
    @Param('id', ParseUUIDPipe) id: string,
    @Request() req: PeticionConUsuario,
  ) {
    return this.monitoreoService.enviarRevisionFicha(
      id,
      req.user?.sub ?? null,
      req.user?.rolNombre ?? '',
    );
  }

  @Patch('fichas/:id/aprobar')
  @RequiereAuth()
  @UseGuards(JwtAuthGuard, PermisosGuard)
  @RequierePermiso('campo', 'fichas_revisar')
  aprobarFicha(
    @Param('id', ParseUUIDPipe) id: string,
    @Request() req: PeticionConUsuario,
  ) {
    return this.monitoreoService.aprobarFicha(
      id,
      req.user?.sub ?? null,
      req.user?.rolNombre ?? '',
      req.user?.programaId ?? null,
    );
  }

  @Patch('fichas/:id/aprobar-informe')
  aprobarFichaEnInforme(
    @Param('id', ParseUUIDPipe) id: string,
    @Request() req: PeticionConUsuario,
  ) {
    return this.monitoreoService.aprobarFichaEnInforme(
      id,
      req.user?.sub ?? null,
    );
  }

  @Patch('fichas/:id/quitar-aprobado-informe')
  quitarAprobacionFichaEnInforme(@Param('id', ParseUUIDPipe) id: string) {
    return this.monitoreoService.quitarAprobacionFichaEnInforme(id);
  }

  @Patch('fichas/:id/observar')
  @RequiereAuth()
  @UseGuards(JwtAuthGuard, PermisosGuard)
  @RequierePermiso('campo', 'fichas_revisar')
  observarFicha(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ObservarFichaDto,
    @Request() req: PeticionConUsuario,
  ) {
    return this.monitoreoService.observarFicha(
      id,
      dto.comentario,
      req.user?.sub ?? null,
      req.user?.rolNombre ?? '',
      req.user?.programaId ?? null,
    );
  }

  @Patch('fichas/:id/anular')
  @RequiereAuth()
  @UseGuards(JwtAuthGuard, PermisosGuard)
  @RequierePermiso('campo', 'fichas_revisar')
  anularFicha(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AnularFichaDto,
    @Request() req: PeticionConUsuario,
  ) {
    return this.monitoreoService.anularFicha(
      id,
      dto.motivo,
      req.user?.sub ?? null,
      req.user?.rolNombre ?? '',
      req.user?.programaId ?? null,
    );
  }

  @Patch('fichas/:id/campos-generales')
  actualizarCamposGenericosFicha(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ActualizarCamposGenericosFichaDto,
  ) {
    return this.monitoreoService.actualizarCamposGenericosFicha(id, dto);
  }

  @Get('fichas/:id')
  obtenerFicha(@Param('id', ParseUUIDPipe) id: string) {
    return this.monitoreoService.obtenerFicha(id);
  }

  @Get('esquema-tablas')
  obtenerMapaTablas() {
    return this.monitoreoService.obtenerMapaTablasMonitoreo();
  }

  @Get('fichas/:id/sustento')
  obtenerSustentoFicha(@Param('id', ParseUUIDPipe) id: string) {
    return this.monitoreoService.obtenerSustentoFicha(id);
  }

  @Get('fichas/:id/archivos-equipo')
  listarArchivosEquipo(@Param('id', ParseUUIDPipe) id: string) {
    return this.monitoreoService.listarArchivosEquipo(id);
  }

  @Post('fichas/:id/archivos-equipo')
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(
    FileInterceptor('archivo', {
      storage: diskStorage({
        destination: (_req, _file, callback) => {
          const dir = join(process.cwd(), 'uploads', 'monitoreo-data');
          mkdirSync(dir, { recursive: true });
          callback(null, dir);
        },
        filename: (_req, file, callback) => {
          const unique = `${Date.now()}-${randomBytes(8).toString('hex')}`;
          callback(null, `${unique}${extname(file.originalname)}`);
        },
      }),
      limits: { fileSize: 25 * 1024 * 1024 },
      fileFilter: (_req, file, callback) => {
        const allowedExt = new Set([
          '.csv',
          '.txt',
          '.xls',
          '.xlsx',
          '.xml',
          '.json',
          '.zip',
          '.dat',
        ]);
        const ext = extname(file.originalname).toLowerCase();
        if (!allowedExt.has(ext)) {
          return callback(
            new BadRequestException(
              'Formato no permitido. Usa: csv, txt, xls, xlsx, xml, json, zip o dat.',
            ),
            false,
          );
        }
        callback(null, true);
      },
    }),
  )
  subirArchivoEquipo(
    @Param('id', ParseUUIDPipe) fichaId: string,
    @UploadedFile() archivo: Express.Multer.File,
    @Request() req: PeticionConUsuario,
  ) {
    if (!archivo) {
      throw new BadRequestException(
        'No se recibió archivo. Usa el campo "archivo".',
      );
    }
    const usuarioId = req.user?.sub ?? null;
    return this.monitoreoService.vincularArchivoEquipo(
      fichaId,
      archivo,
      usuarioId,
    );
  }

  @Get('fichas/:id/fotos')
  listarFotosFicha(@Param('id', ParseUUIDPipe) fichaId: string) {
    return this.monitoreoService.listarFotosFicha(fichaId);
  }

  @Post('fichas/:id/fotos')
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(
    // Primero la idempotencia: una repetición no vuelve a escribir el archivo.
    IdempotenciaInterceptor,
    FileInterceptor('foto', {
      storage: diskStorage({
        destination: (_req, _file, callback) => {
          const dir = join(process.cwd(), 'uploads', 'monitoreo-fotos');
          mkdirSync(dir, { recursive: true });
          callback(null, dir);
        },
        filename: (_req, file, callback) => {
          const unique = `${Date.now()}-${randomBytes(8).toString('hex')}`;
          callback(
            null,
            `${unique}${extname(file.originalname).toLowerCase()}`,
          );
        },
      }),
      // Ceiling por encima del límite real (15 MB, ver FotoCampoFilePipe) para
      // que sea el pipe quien rechace con un mensaje en español legible; solo
      // un archivo verdaderamente descomunal llega a tocar este límite crudo
      // de multer.
      limits: { fileSize: 20 * 1024 * 1024 },
      fileFilter: (_req, file, callback) => {
        // PDF admitido junto a imágenes: la columna "SUBIR PDF" de cada punto de
        // Sonometría con plantilla Excel usa este mismo endpoint (ver FotoCampoFilePipe).
        const allowedExt = new Set(['.jpg', '.jpeg', '.png', '.pdf']);
        const ext = extname(file.originalname).toLowerCase();
        if (!allowedExt.has(ext)) {
          return callback(
            new BadRequestException(
              'Formato no permitido. Usa JPG, PNG o PDF.',
            ),
            false,
          );
        }
        callback(null, true);
      },
    }),
  )
  subirFotoFicha(
    @Param('id', ParseUUIDPipe) fichaId: string,
    @UploadedFile(new FotoCampoFilePipe()) foto: Express.Multer.File,
    @Body('fotoNombre') fotoNombre: string | undefined,
    @Request() req: PeticionConUsuario,
  ) {
    const usuarioId = req.user?.sub ?? null;
    return this.monitoreoService.adjuntarFotoFicha(
      fichaId,
      foto,
      usuarioId,
      fotoNombre,
    );
  }

  @Patch('fichas/:id/fotos/:fotoId')
  actualizarFotoFicha(
    @Param('id', ParseUUIDPipe) fichaId: string,
    @Param('fotoId', ParseUUIDPipe) fotoId: string,
    @Body() dto: ActualizarFotoFichaDto,
  ) {
    return this.monitoreoService.actualizarFotoFicha(fichaId, fotoId, dto);
  }

  @Delete('fichas/:id/fotos/:fotoId')
  @HttpCode(HttpStatus.OK)
  eliminarFotoFicha(
    @Param('id', ParseUUIDPipe) fichaId: string,
    @Param('fotoId', ParseUUIDPipe) fotoId: string,
  ) {
    return this.monitoreoService.eliminarFotoFicha(fichaId, fotoId);
  }

  /** Elimina una ficha. El monitorista solo puede borrar sus propias fichas
   *  en borrador/observado; administrador, líder de proyecto y owner no tienen esa
   *  restricción (ver MonitoreoService.eliminarFicha). */
  @Delete('fichas/:id')
  @RequiereAuth()
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  eliminarFicha(
    @Param('id', ParseUUIDPipe) fichaId: string,
    @Request() req: PeticionConUsuario,
  ) {
    return this.monitoreoService.eliminarFicha(
      fichaId,
      req.user?.sub ?? null,
      req.user?.rolNombre ?? '',
    );
  }

  @Post('fichas/:fichaId/archivos-equipo/:archivoId/procesar')
  @HttpCode(HttpStatus.OK)
  procesarArchivoEquipo(
    @Param('fichaId', ParseUUIDPipe) fichaId: string,
    @Param('archivoId', ParseUUIDPipe) archivoId: string,
  ) {
    return this.monitoreoService.procesarArchivoEquipo(fichaId, archivoId);
  }

  @Get('fichas/:fichaId/archivos-equipo/:archivoId/serie')
  obtenerSerieArchivoEquipo(
    @Param('fichaId', ParseUUIDPipe) fichaId: string,
    @Param('archivoId', ParseUUIDPipe) archivoId: string,
  ) {
    return this.monitoreoService.obtenerSerieArchivoEquipo(fichaId, archivoId);
  }

  @Patch('fichas/:fichaId/archivos-equipo/:archivoId')
  actualizarArchivoEquipo(
    @Param('fichaId', ParseUUIDPipe) fichaId: string,
    @Param('archivoId', ParseUUIDPipe) archivoId: string,
    @Body() dto: ActualizarArchivoEquipoDto,
  ) {
    return this.monitoreoService.actualizarArchivoEquipo(
      fichaId,
      archivoId,
      dto,
    );
  }

  /** Requiere sesión: el panel de firmas necesita saber QUIÉN está firmando
   *  para preseleccionar al monitorista logueado y precargar su firma propia. */
  @Get('fichas/:id/firmas/contexto')
  @RequiereAuth()
  @UseGuards(JwtAuthGuard)
  contextoFirmas(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.monitoreoService.obtenerContextoFirmas(id, user);
  }

  @Get('fichas/:id/firmas')
  listarFirmas(@Param('id', ParseUUIDPipe) id: string) {
    return this.monitoreoService.listarFirmasFicha(id);
  }

  @Post('fichas/:id/firmas')
  @Idempotente()
  @HttpCode(HttpStatus.OK)
  guardarFirmas(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: GuardarFirmasDto,
    @Request() req: PeticionConUsuario,
  ) {
    return this.monitoreoService.guardarFirmas(id, dto, req.user?.sub ?? null);
  }

  /** Re-estampa en la ficha la firma propia vigente del monitorista logueado,
   *  cuando cambió su imagen en "Mi firma" después de haber firmado la ficha.
   *  Requiere sesión: la firma se toma del usuario, no del cuerpo del request. */
  @Post('fichas/:id/firmas/monitorista/actualizar')
  @RequiereAuth()
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.OK)
  actualizarFirmaMonitorista(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.monitoreoService.actualizarFirmaMonitoristaDesdeFirmaPropia(
      id,
      user,
    );
  }

  @Post('fichas/:id/firmas/pendiente')
  @HttpCode(HttpStatus.OK)
  marcarFirmasPendiente(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: FirmasPendienteDto,
  ) {
    return this.monitoreoService.marcarFirmasPendiente(id, dto);
  }

  @Delete('fichas/:id/firmas/:rol')
  @HttpCode(HttpStatus.OK)
  eliminarFirmaCapturada(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('rol') rol: string,
  ) {
    return this.monitoreoService.eliminarFirmaCapturada(id, rol);
  }

  // Misma razón que `crearFicha`: sin auth, toda ficha que entra por el sync
  // offline pierde a su monitorista. El frontend manda la cookie HttpOnly
  // (`credentials: 'include'` en campo-offline.ts), igual que los endpoints
  // especializados que ya exigen auth, así que el flujo offline no se rompe.
  @Post('fichas/sync')
  @Idempotente()
  @RequiereAuth()
  @UseGuards(JwtAuthGuard)
  @HttpCode(HttpStatus.CREATED)
  sincronizarOffline(
    @Body() body: SyncFichasDto,
    @Request() req: PeticionConUsuario,
  ) {
    const usuarioId = req.user?.sub ?? null;
    return this.monitoreoService.sincronizarOffline(body.fichas, usuarioId);
  }
}
