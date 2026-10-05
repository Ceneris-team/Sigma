import { Controller, Get, Post, Put, Delete, Param, Query, Body, Request, Res, UseGuards, UseInterceptors, UploadedFile, HttpCode, HttpStatus, BadRequestException } from '@nestjs/common';
import { ParseUUIDPipe } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import type { Response } from 'express';
import { PersonalService } from './personal.service';
import { HabilitacionesService } from './habilitaciones.service';
import { QueryPersonalDto } from './dto/query-personal.dto';
import { QueryDisponibilidadPeriodoDto } from './dto/query-disponibilidad-periodo.dto';
import { QueryHabilitacionesDto } from './dto/query-habilitaciones.dto';
import { GuardarHabilitacionDto } from './dto/guardar-habilitacion.dto';
import { CreateJornadaCampoDto } from './dto/create-jornada-campo.dto';
import { CreateAjusteDescansoDto } from './dto/create-ajuste-descanso.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { CenerisDbService } from '../emos-sync/services/ceneris-db.service';
import { PdfFilePipe } from '../equipos/pipes/pdf-file.pipe';
import { USUARIO_PLACEHOLDER_ID } from '../../common/usuario-sistema';
import { CrearPersonalDto } from './dto/crear-personal.dto';
import { AsignarProyectoMonitoristaDto } from './dto/asignar-proyecto-monitorista.dto';
import { CrearPersonalCerroVerdeDto } from './dto/crear-personal-cerro-verde.dto';
import { AsignarPersonalCerroVerdeDto } from './dto/asignar-personal-cerro-verde.dto';
import { PersonalSapService } from './personal-sap.service';
import { ActualizarPersonalSapDto } from './dto/actualizar-personal-sap.dto';
import { RequiereModulo } from '../../common/guards/modulo-activo.guard';

/**
 * Routes:
 *   GET /personal              → listado con filtros de disponibilidad y sede
 *   GET /trabajadores          → alias de /personal
 *   GET /personal/resumen      → conteo por estado
 *   GET /personal/emos         → estado EMO de todo el personal activo
 *   GET /personal/emos/resumen → resumen de EMOs (aptos, por vencer, etc.)
 *   GET /personal/:id/habilitaciones → HU-08 habilitaciones por sede
 *   POST/PUT /personal/:id/habilitaciones → carga y renovación (RRHH / Soporte)
 *   GET /personal/:id/emo      → EMO de un trabajador específico
 */
@UseGuards(JwtAuthGuard)
@Controller()
export class PersonalController {
  constructor(
    private readonly personalService: PersonalService,
    private readonly habilitacionesService: HabilitacionesService,
    private readonly cenerisDbService: CenerisDbService,
    private readonly personalSapService: PersonalSapService,
  ) { }

  /**
   * GET /personal
   * GET /trabajadores
   * SM-81: Retorna listado de personal activo con filtros de disponibilidad y sede.
   * SM-83: Solo retorna personal activo (activo = true).
   */
  @RequiereModulo('personal', 'campo', 'cronograma', 'horas_extra', 'emergencias')
  @Get(['personal', 'trabajadores'])
  findAll(@Query() query: QueryPersonalDto, @Request() req: any) {
    // Muro por programa: el espacio del usuario acota qué personal ve. El owner
    // (programaId null = sin restricción) los ve todos.
    const actor = req?.user
      ? { programaId: req.user.programaId ?? null, programaCodigo: req.user.programaCodigo ?? null }
      : null;
    return this.personalService.findAll(query, actor);
  }

  /**
   * POST /personal
   * Alta individual de un trabajador de planilla (San Martín), como alternativa
   * a la importación masiva por Excel.
   */
  @RequiereModulo('personal')
  @Post('personal')
  @HttpCode(HttpStatus.CREATED)
  crearPersonal(@Body() dto: CrearPersonalDto) {
    return this.personalService.crearIndividual(dto);
  }

  /**
   * GET /personal/usuarios-panel?programa=SM
   * Apartado "Monitoristas" de Ver personal: cuentas creadas en el panel del
   * espacio, con su proyecto asignado y su fecha de alta. `programa` acota al
   * espacio que pregunta; sin él devuelve los de todos los programas.
   */
  @RequiereModulo('personal')
  @Get('personal/usuarios-panel')
  listarUsuariosPanel(@Query('programa') programa?: string) {
    return this.personalService.listarUsuariosPanel(programa);
  }

  /**
   * GET /personal/proyectos-asignables
   * Proyectos abiertos, para el selector de proyecto del apartado Monitoristas.
   */
  @RequiereModulo('personal')
  @Get('personal/proyectos-asignables')
  listarProyectosAsignables() {
    return this.personalService.listarProyectosAsignables();
  }

  /**
   * PUT /personal/usuarios-panel/:usuarioId/proyecto
   * Asigna el proyecto de un monitorista (o lo deja sin proyecto con null).
   */
  @RequiereModulo('personal')
  @Put('personal/usuarios-panel/:usuarioId/proyecto')
  @HttpCode(HttpStatus.OK)
  asignarProyectoAMonitorista(
    @Param('usuarioId', ParseUUIDPipe) usuarioId: string,
    @Body() dto: AsignarProyectoMonitoristaDto,
    @Request() req: any,
  ) {
    const asignadoPor = req?.user?.sub ?? null;
    return this.personalService.asignarProyectoAMonitorista(
      usuarioId,
      dto.proyectoId ?? null,
      asignadoPor,
    );
  }

  /** GET /personal/resumen */
  @RequiereModulo('personal')
  @Get('personal/resumen')
  getResumen() {
    return this.personalService.getResumen();
  }

  /**
   * GET /personal/disponibilidad?desde=&hasta=&sedeId=&soloDisponibles=
   * Planificación: quién está disponible en un periodo (ausencias, descansos, proyectos).
   */
  @RequiereModulo('personal')
  @Get('personal/disponibilidad')
  consultarDisponibilidadPeriodo(@Query() query: QueryDisponibilidadPeriodoDto) {
    return this.personalService.consultarDisponibilidadPeriodo(query);
  }

  /** GET /personal/emos */
  @RequiereModulo('personal')
  @Get('personal/emos')
  getEmosPersonal() {
    return this.personalService.getEmosPersonal();
  }

  /** GET /personal/emos/resumen */
  @RequiereModulo('personal')
  @Get('personal/emos/resumen')
  getEmosResumen() {
    return this.personalService.getEmosResumen();
  }

  /** GET /personal/alertas — historial de alertas de vencimiento EMO (HU-11) */
  @RequiereModulo('personal')
  @Get('personal/alertas')
  getAlertas() {
    return this.personalService.getAlertas();
  }

  /**
   * GET /personal/ceneris
   * Trabajadores desde Ceneris (debe ir antes de :id).
   */
  @RequiereModulo('personal')
  @Get('personal/ceneris')
  getTrabajadoresCeneris(@Query('todos') todos?: string) {
    const soloActivos = todos !== 'true';
    return this.cenerisDbService.getTrabajadores(soloActivos);
  }

  /** GET /personal/export — Excel de trabajadores activos (hoja «Activos») */
  @RequiereModulo('personal')
  @Get('personal/export')
  async exportarActivos(@Res() res: Response) {
    const { buffer, filename } = await this.personalService.exportarActivosExcel();
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(buffer);
  }

  /** POST /personal/import — Carga trabajadores desde Excel (hoja «Activos») */
  @RequiereModulo('personal')
  @Post('personal/import')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileInterceptor('archivo', {
      storage: memoryStorage(),
      limits: { fileSize: 10 * 1024 * 1024 },
      fileFilter: (_req, file, cb) => {
        const ok = /\.xlsx$/i.test(file.originalname);
        cb(ok ? null : new Error('Solo se aceptan archivos .xlsx'), ok);
      },
    }),
  )
  async importarDesdeExcel(@UploadedFile() archivo: Express.Multer.File) {
    if (!archivo?.buffer?.length) {
      throw new BadRequestException('No se recibió ningún archivo.');
    }
    return this.personalService.importarDesdeExcel(archivo.buffer);
  }

  // ── Personal simplificado — Cerro Verde (DNI, puesto, área) ─────────────────

  /** GET /personal/cerro-verde — listado con su proyecto de Cerro Verde asignado */
  @RequiereModulo('personal')
  @Get('personal/cerro-verde')
  listarPersonalCerroVerde() {
    return this.personalService.listarCerroVerde();
  }

  /** POST /personal/cerro-verde — crea (o reutiliza por DNI) y asigna opcionalmente a un proyecto */
  @RequiereModulo('personal')
  @Post('personal/cerro-verde')
  @HttpCode(HttpStatus.CREATED)
  crearPersonalCerroVerde(@Body() dto: CrearPersonalCerroVerdeDto) {
    return this.personalService.crearParaCerroVerde(dto);
  }

  /** POST /personal/cerro-verde/:id/asignar — asigna un trabajador existente a un proyecto */
  @RequiereModulo('personal')
  @Post('personal/cerro-verde/:id/asignar')
  @HttpCode(HttpStatus.OK)
  asignarPersonalCerroVerde(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: AsignarPersonalCerroVerdeDto,
  ) {
    return this.personalService.asignarACerroVerde(id, dto.proyectoId);
  }

  /** DELETE /personal/cerro-verde/:id/asignar/:proyectoId — desasigna del proyecto */
  @RequiereModulo('personal')
  @Delete('personal/cerro-verde/:id/asignar/:proyectoId')
  @HttpCode(HttpStatus.OK)
  desasignarPersonalCerroVerde(
    @Param('id', ParseUUIDPipe) id: string,
    @Param('proyectoId', ParseUUIDPipe) proyectoId: string,
  ) {
    return this.personalService.desasignarDeCerroVerde(id, proyectoId);
  }

  /** DELETE /personal/cerro-verde/:id — elimina (soft-delete) al trabajador */
  @RequiereModulo('personal')
  @Delete('personal/cerro-verde/:id')
  @HttpCode(HttpStatus.OK)
  eliminarPersonalCerroVerde(@Param('id', ParseUUIDPipe) id: string) {
    return this.personalService.eliminarCerroVerde(id);
  }

  // ── Listado SAP de referencia (Cerro Verde) ─────────────────────────────────
  // Alimenta "Datos del Puesto y Personal Evaluado" de la ficha de campo: el
  // monitorista elige el puesto (posición SAP), eso filtra el buscador de
  // colaboradores y, al elegir a la persona, se autocompleta su superintendencia
  // (editable, y `SuperintendenciaSap` sigue avisando si la corrige y diverge).
  // Ver 0057_personal_sap.sql.

  /** POST /personal/sap/importar-excel — carga (upsert por código SAP) el listado de RRHH. */
  @RequiereModulo('personal')
  @Post('personal/sap/importar-excel')
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FileInterceptor('archivo', {
      storage: memoryStorage(),
      limits: { fileSize: 10 * 1024 * 1024 },
      fileFilter: (_req, file, cb) => {
        const ok = /\.xlsx$/i.test(file.originalname);
        cb(ok ? null : new Error('Solo se aceptan archivos .xlsx'), ok);
      },
    }),
  )
  async importarPersonalSap(@UploadedFile() archivo: Express.Multer.File) {
    if (!archivo?.buffer?.length) {
      throw new BadRequestException('No se recibió ningún archivo.');
    }
    return this.personalSapService.importarExcel(archivo.buffer);
  }

  /** GET /personal/sap?buscar=&page=&pageSize= — listado paginado/buscable para la tabla de administración. */
  @RequiereModulo('personal')
  @Get('personal/sap')
  listarPersonalSap(
    @Query('buscar') buscar?: string,
    @Query('page') page?: string,
    @Query('pageSize') pageSize?: string,
  ) {
    return this.personalSapService.listar({
      buscar,
      page: page ? Number(page) : undefined,
      pageSize: pageSize ? Number(pageSize) : undefined,
    });
  }

  /**
   * GET /personal/sap/catalogos — puestos y superintendencias distintos del
   * listado, para los desplegables de la ficha de campo.
   *
   * OJO: tiene que declararse ANTES de `personal/sap/:codSap`; si no, Nest
   * resuelve "catalogos" como un código SAP y esta ruta nunca se alcanza.
   */
  @RequiereModulo('personal', 'campo')
  @Get('personal/sap/catalogos')
  catalogosPersonalSap() {
    return this.personalSapService.listarCatalogos();
  }

  /**
   * GET /personal/sap/plantilla-excel — el formato que espera `importar-excel`,
   * precargado con el listado actual (ver `generarPlantillaExcel`).
   *
   * Igual que `catalogos`: tiene que declararse ANTES de `personal/sap/:codSap`,
   * o Nest resuelve "plantilla-excel" como un código SAP y devuelve null.
   */
  @RequiereModulo('personal')
  @Get('personal/sap/plantilla-excel')
  async plantillaPersonalSap(@Res() res: Response) {
    const buffer = await this.personalSapService.generarPlantillaExcel();
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', 'attachment; filename="formato-personal-sap.xlsx"');
    res.send(buffer);
  }

  /** GET /personal/sap/:codSap — datos SAP de referencia para un código (o null si no está importado). */
  @RequiereModulo('personal', 'campo')
  @Get('personal/sap/:codSap')
  buscarPersonalSap(@Param('codSap') codSap: string) {
    return this.personalSapService.buscarPorCodSap(codSap);
  }

  /** PUT /personal/sap/:codSap — corrige una fila ya importada (el código SAP es la clave, no se edita). */
  @RequiereModulo('personal')
  @Put('personal/sap/:codSap')
  actualizarPersonalSap(@Param('codSap') codSap: string, @Body() dto: ActualizarPersonalSapDto) {
    return this.personalSapService.actualizar(codSap, dto);
  }

  /** DELETE /personal/sap/:codSap — elimina una fila importada por error. */
  @RequiereModulo('personal')
  @Delete('personal/sap/:codSap')
  @HttpCode(HttpStatus.OK)
  eliminarPersonalSap(@Param('codSap') codSap: string) {
    return this.personalSapService.eliminar(codSap);
  }

  // ── HU-08: Habilitaciones por persona ───────────────────────────────────────

  /** GET /personal/:id/habilitaciones */
  @RequiereModulo('personal')
  @Get('personal/:id/habilitaciones')
  getHabilitaciones(
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: QueryHabilitacionesDto,
  ) {
    return this.habilitacionesService.getHabilitacionesPorPersonal(id, query);
  }

  /** POST /personal/:id/habilitaciones — carga inicial o nuevo documento */
  @RequiereModulo('personal')
  @Post('personal/:id/habilitaciones')
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(
    FileInterceptor('archivo', {
      storage: memoryStorage(),
      limits: { fileSize: 10 * 1024 * 1024 },
    }),
  )
  crearHabilitacion(
    @Param('id', ParseUUIDPipe) personalId: string,
    @Body() dto: GuardarHabilitacionDto,
    @UploadedFile(new PdfFilePipe()) archivo: Express.Multer.File,
  ) {
    const usuarioId = USUARIO_PLACEHOLDER_ID;
    return this.habilitacionesService.crearHabilitacion(
      personalId,
      dto,
      archivo,
      usuarioId,
    );
  }

  /** PUT /personal/:id/habilitaciones/:habilitacionId — renovación */
  @RequiereModulo('personal')
  @Put('personal/:id/habilitaciones/:habilitacionId')
  @UseInterceptors(
    FileInterceptor('archivo', {
      storage: memoryStorage(),
      limits: { fileSize: 10 * 1024 * 1024 },
    }),
  )
  renovarHabilitacion(
    @Param('id', ParseUUIDPipe) personalId: string,
    @Param('habilitacionId', ParseUUIDPipe) habilitacionId: string,
    @Body() dto: GuardarHabilitacionDto,
    @UploadedFile(new PdfFilePipe()) archivo: Express.Multer.File,
  ) {
    const usuarioId = USUARIO_PLACEHOLDER_ID;
    return this.habilitacionesService.renovarHabilitacion(
      personalId,
      habilitacionId,
      dto,
      archivo,
      usuarioId,
    );
  }

  /** GET /personal/dni/:dni — Perfil por DNI (cargo, área, sede del trabajador) */
  @RequiereModulo('personal', 'campo', 'horas_extra')
  @Get('personal/dni/:dni')
  findByDni(@Param('dni') dni: string) {
    return this.personalService.findByDni(dni);
  }

  /** GET /personal/:id — Detalle completo de un trabajador */
  @RequiereModulo('personal')
  @Get('personal/:id')
  findOne(@Param('id', ParseUUIDPipe) id: string) {
    return this.personalService.findOne(id);
  }

  /** GET /personal/:id/emo */
  @RequiereModulo('personal')
  @Get('personal/:id/emo')
  getEmoPersonal(@Param('id', ParseUUIDPipe) id: string) {
    return this.personalService.getEmoPersonal(id);
  }

  /** GET /personal/:id/emos */
  @RequiereModulo('personal')
  @Get('personal/:id/emos')
  getEmosPorPersonal(@Param('id', ParseUUIDPipe) id: string) {
    return this.personalService.getEmosPorPersonal(id);
  }

  // ── HU-09 SM-143: Jornadas de campo ───────────────────────────────────────

  /** POST /jornadas-campo — Registrar día de campo. */
  @RequiereModulo('personal')
  @Post('jornadas-campo')
  @HttpCode(HttpStatus.CREATED)
  registrarJornada(@Body() dto: CreateJornadaCampoDto, @Request() req: any) {
    const usuarioId = req.user?.sub ?? null;
    return this.personalService.registrarJornadaCampo(dto, usuarioId);
  }

  /** POST /ajustes-descanso — Ajuste manual excepcional con motivo obligatorio. */
  @RequiereModulo('personal')
  @Post('ajustes-descanso')
  @HttpCode(HttpStatus.CREATED)
  registrarAjuste(@Body() dto: CreateAjusteDescansoDto, @Request() req: any) {
    const usuarioId = req.user?.sub ?? null;
    return this.personalService.registrarAjusteDescanso(dto, usuarioId);
  }

  /** DELETE /personal/:id/jornadas/:proyectoId — elimina todas las jornadas de un proyecto para reemplazarlas */
  @RequiereModulo('personal')
  @Delete('personal/:id/jornadas/:proyectoId')
  limpiarJornadas(
    @Param('id', ParseUUIDPipe) personalId: string,
    @Param('proyectoId', ParseUUIDPipe) proyectoId: string,
  ) {
    return this.personalService.limpiarJornadasProyecto(personalId, proyectoId);
  }

  /** GET /personal/:id/jornadas — Historial de jornadas de campo del monitorista. */
  @RequiereModulo('personal')
  @Get('personal/:id/jornadas')
  getJornadas(@Param('id', ParseUUIDPipe) id: string) {
    return this.personalService.getJornadasPorPersonal(id);
  }

  /** GET /personal/:id/saldo-descanso — Saldo acumulado y período proyectado de descanso. */
  @RequiereModulo('personal')
  @Get('personal/:id/saldo-descanso')
  getSaldoDescanso(@Param('id', ParseUUIDPipe) id: string) {
    return this.personalService.getSaldoDescanso(id);
  }
}
