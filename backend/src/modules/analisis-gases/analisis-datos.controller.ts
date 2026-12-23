import { GuardarDetectorDto } from './dto/guardar-detector.dto';
import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Ip,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Res,
  UploadedFile,
  UploadedFiles,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { RequiereModuloEnEspacio } from '../../common/guards/modulo-activo.guard';
import { FileInterceptor, FilesInterceptor } from '../upload/multipart-seguro';
import type { Response } from 'express';
import { AnalisisDatosService } from './analisis-datos.service';
import { leerEleccionesDetectores } from './importacion/detectores-importacion';
import { leerEscenario } from './exposicion/analisis-datos-simulacion';
import {
  disposicionOriginal,
  nombreOriginalMultipart,
} from './importacion/archivo-original';
import { AnalisisDatosAsistenteService } from './asistente/analisis-datos-asistente.service';
import { AnalisisDatosReporteService } from './reporte/analisis-datos-reporte.service';
import { ConsultarAsistenteGasDto } from './dto/consultar-asistente-gas.dto';
import { ConversarAsistenteGasDto } from './dto/conversar-asistente-gas.dto';
import { GuardarUmbralGasDto } from './dto/guardar-umbral-gas.dto';
import { GuardarJustificacionAlarmaGasDto } from './dto/guardar-justificacion-alarma-gas.dto';
import { GuardarJustificacionGasDto } from './dto/guardar-justificacion-gas.dto';
import { GuardarRegistroSeguridadGasDto } from './dto/guardar-registro-seguridad-gas.dto';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { JwtPayload } from '../auth/jwt-payload.interface';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import {
  PermisosGuard,
  RequierePermiso,
} from '../../common/guards/permisos.guard';

const MAX_XLSX_BYTES = 25 * 1024 * 1024;
/** Blackline suelta cinco exports por jornada; el margen cubre subir dos turnos. */
const MAX_ARCHIVOS_LOTE = 12;

/** Conserva el acceso de los revisores y permite delegar solo estas lecturas. */
const RequiereImportarGases = () => RequierePermiso('campo', 'gases_importar', {
  modulo: 'campo', accion: 'fichas_revisar',
});

const RequiereConsultaGases = () => RequierePermiso('campo', 'gases_consultar', {
  modulo: 'campo', accion: 'fichas_revisar',
});

/**
 * "Análisis de datos" (proyecto Minsur): importación del export de Blackline y
 * series horarias de concentración por equipo y gas. Todo el análisis se
 * calcula en `AnalisisDatosService` (SQL); aquí solo se validan entradas.
 */
@UseGuards(JwtAuthGuard, PermisosGuard)
@RequierePermiso('campo', 'fichas_revisar')
@RequiereModuloEnEspacio('analisis_datos')
@Controller('monitoreo/analisis-datos')
export class AnalisisDatosController {
  constructor(
    private readonly analisisDatosService: AnalisisDatosService,
    private readonly asistente: AnalisisDatosAsistenteService,
    private readonly reporteService: AnalisisDatosReporteService,
  ) {}

  @Get('detectores')
  @RequierePermiso('equipos', 'ver')
  detectores() {
    return this.analisisDatosService.detectores();
  }

  @Post('detectores')
  @RequierePermiso('equipos', 'crear')
  registrarDetector(@Body() dto: GuardarDetectorDto) {
    return this.analisisDatosService.registrarDetector(dto);
  }

  @Put('detectores-inventario/:id/desactivar-duplicado')
  @RequierePermiso('equipos', 'editar')
  desactivarDetectorDuplicado(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: JwtPayload | undefined,
  ) {
    return this.analisisDatosService.desactivarDetectorDuplicado(
      id,
      user?.sub ?? null,
    );
  }

  @Put('detectores/:id')
  @RequierePermiso('equipos', 'editar')
  editarDetector(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: GuardarDetectorDto,
  ) {
    return this.analisisDatosService.registrarDetector(dto, id);
  }

  @Get('flota')
  flota(
    @Query('desde') desde: string,
    @Query('hasta') hasta: string,
    @Query('soloExcepciones') solo?: string,
  ) {
    if (solo !== undefined && !['true', 'false', '1', '0'].includes(solo))
      throw new BadRequestException('soloExcepciones debe ser true o false.');
    return this.analisisDatosService.flota({
      desde,
      hasta,
      soloExcepciones: solo === 'true' || solo === '1',
    });
  }

  /** Importaciones, series (equipo + gas) disponibles y umbrales del espacio. */
  @Get('resumen')
  @RequiereConsultaGases()
  resumen() {
    return this.analisisDatosService.resumen();
  }

  /**
   * Serie de un equipo y gas: lecturas crudas, media móvil de 15 min y
   * acumulado de la jornada, más horas y métricas de exposición.
   * La jornada no se pide: sale de lo que midió el detector.
   */
  @Get('serie')
  @RequiereConsultaGases()
  serie(
    @Query('equipo') equipo: string | undefined,
    @Query('gas') gas: string | undefined,
    @Query('desde') desde: string | undefined,
    @Query('hasta') hasta: string | undefined,
    @Query('comparar') comparar: string | undefined,
    @Query('escenario') escenario: string | undefined,
  ) {
    if (!equipo?.trim() || !gas?.trim())
      throw new BadRequestException('Indica equipo y gas.');
    return this.analisisDatosService.serie({
      equipo,
      gas,
      desde: desde?.trim() || undefined,
      hasta: hasta?.trim() || undefined,
      comparar: comparar === '1' || comparar === 'true',
      escenario: leerEscenario(escenario),
    });
  }

  /**
   * Reporte técnico ejecutivo en PDF, con el formato del reporte de alarmas
   * que hoy se entrega a mano: portada, un bloque por equipo y la tabla minuto
   * a minuto alrededor de cada alarma. Sin `equipo` entra un bloque por cada
   * uno con lecturas en el rango.
   */
  @Get('reporte')
  async reporte(
    @Query('equipo') equipo: string | undefined,
    @Query('desde') desde: string | undefined,
    @Query('hasta') hasta: string | undefined,
    @Res() res: Response,
  ) {
    const { buffer, nombreArchivo } = await this.reporteService.generarPdf({
      equipo: equipo?.trim() || undefined,
      desde: desde?.trim() || undefined,
      hasta: hasta?.trim() || undefined,
    });
    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${nombreArchivo}"`,
    );
    res.send(buffer);
  }

  /** HT-06: resumen de lecturas reales por día o turno del espacio actual. */
  @Get('jornadas/agrupadas')
  @RequiereConsultaGases()
  jornadasAgrupadas(
    @Query('desde') desde: string,
    @Query('hasta') hasta: string,
    @Query('agrupacion') agrupacion?: 'dia' | 'turno',
    @Query('inicioTurno') inicioTurno?: string,
    @Query('horasTurno') horasTurno?: string,
    @Query('equipo') equipo?: string,
    @Query('gas') gas?: string,
  ) {
    if (
      horasTurno !== undefined &&
      (typeof horasTurno !== 'string' || !/^(8|12)$/.test(horasTurno))
    ) {
      throw new BadRequestException(
        'La duración del turno debe ser 8 o 12 horas.',
      );
    }
    return this.analisisDatosService.jornadasAgrupadas({
      desde,
      hasta,
      agrupacion,
      inicioTurno,
      horasTurno: horasTurno === undefined ? undefined : Number(horasTurno),
      equipo,
      gas,
    });
  }

  /** HU-08: conformidad por equipo y día; sin fechas, último mes con lecturas. */
  @Get('jornadas')
  @RequiereConsultaGases()
  jornadas(
    @Query('desde') desde: string | undefined,
    @Query('hasta') hasta: string | undefined,
    @Query('equipo') equipo: string | undefined,
    @Query('trabajador') trabajador: string | undefined,
  ) {
    const texto = (v: string | undefined, campo: string) => {
      if (v !== undefined && typeof v !== 'string')
        throw new BadRequestException(`${campo} debe ser un texto.`);
      return v?.trim() || undefined;
    };
    return this.analisisDatosService.jornadas({
      desde: texto(desde, 'desde'),
      hasta: texto(hasta, 'hasta'),
      equipo: texto(equipo, 'equipo'),
      trabajador: texto(trabajador, 'trabajador'),
    });
  }

  /**
   * Jornadas de un equipo con lo que pide registrar SSOst0026 (hora de inicio
   * y fin, acompañante, evacuación) y los cruces de alarma que lo obligan.
   */
  @Get('seguridad')
  @RequiereConsultaGases()
  seguridad(
    @Query('equipo') equipo: string | undefined,
    @Query('desde') desde: string | undefined,
    @Query('hasta') hasta: string | undefined,
  ) {
    if (!equipo?.trim()) throw new BadRequestException('Indica el equipo.');
    return this.analisisDatosService.seguridad({
      equipo,
      desde: desde?.trim() || undefined,
      hasta: hasta?.trim() || undefined,
    });
  }

  /**
   * Alarmas de un rango horario (HU-02): cada tramo continuo fuera de límite
   * que pasa por `[desde, hasta)`, con sus horas al segundo y los límites
   * vigentes de cada gas.
   */
  @Get('alarmas')
  @RequiereConsultaGases()
  alarmasRango(
    @Query('equipo') equipo: string | undefined,
    @Query('desde') desde: string | undefined,
    @Query('hasta') hasta: string | undefined,
    @Query('gas') gas: string | undefined,
  ) {
    if (!equipo?.trim()) throw new BadRequestException('Indica el equipo.');
    if (!desde?.trim() || !hasta?.trim())
      throw new BadRequestException(
        'Indica la hora de inicio y de fin del rango.',
      );
    return this.analisisDatosService.alarmasRango({
      equipo,
      desde,
      hasta,
      gas: gas?.trim() || undefined,
    });
  }

  /** Crea o reemplaza el registro de una jornada (equipo + día). */
  @Put('seguridad')
  guardarRegistroSeguridad(
    @Body() dto: GuardarRegistroSeguridadGasDto,
    @CurrentUser() user: JwtPayload | undefined,
  ) {
    return this.analisisDatosService.guardarRegistroSeguridad(
      dto,
      user?.sub ?? null,
    );
  }

  /**
   * Qué modelo atiende la próxima pregunta (A, B… o el motor de reglas) y
   * cuántas consultas le quedan hoy. No llama a la IA: no gasta cuota.
   */
  @Get('asistente/estado')
  estadoAsistente() {
    return this.asistente.estadoPrograma();
  }

  /** Asistente IA: resumen, hallazgos, recomendaciones de comunicación y decisión de la serie. */
  @Post('asistente')
  @HttpCode(HttpStatus.OK)
  asistenteIa(
    @Body() dto: ConsultarAsistenteGasDto,
    @CurrentUser() user: JwtPayload | undefined,
  ) {
    const params = {
      equipo: dto.equipo,
      gas: dto.gas,
      desde: dto.desde?.trim() || undefined,
      hasta: dto.hasta?.trim() || undefined,
    };
    // El análisis se cachea por serie; `refrescar` es el botón "Volver a analizar".
    if (dto.soloCache) return this.asistente.analisisGuardado(params, user);
    return this.asistente.analizar(params, {
      refrescar: dto.refrescar ?? false,
      usuarioId: user?.sub ?? null,
      actor: user,
    });
  }

  /**
   * Chat sobre el equipo: el modelo pide las cifras de la pantalla con
   * herramientas de solo lectura, acotadas al equipo y rango del cuerpo y al
   * programa de la sesión. La última pregunta tiene que ser de la persona.
   */
  @Post('asistente/chat')
  @HttpCode(HttpStatus.OK)
  conversar(
    @Body() dto: ConversarAsistenteGasDto,
    @CurrentUser() user: JwtPayload | undefined,
  ) {
    if (dto.mensajes[dto.mensajes.length - 1]?.rol !== 'usuario')
      throw new BadRequestException(
        'El último mensaje tiene que ser la pregunta.',
      );
    return this.asistente.conversar(
      {
        equipo: dto.equipo,
        gas: dto.gas?.trim() || undefined,
        desde: dto.desde?.trim() || undefined,
        hasta: dto.hasta?.trim() || undefined,
      },
      dto.mensajes.map((m) => ({ rol: m.rol, texto: m.texto })),
      user,
    );
  }

  @Post('importar')
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(
    FileInterceptor('archivo', { limits: { fileSize: MAX_XLSX_BYTES } }),
  )
  importar(
    @UploadedFile() archivo: Express.Multer.File | undefined,
    @CurrentUser() user: JwtPayload | undefined,
    @Body('confirmarCadencia') confirmarCadencia?: string,
    @Body('detectores') detectores?: string,
  ) {
    if (!archivo)
      throw new BadRequestException(
        'No se recibió archivo. Usa el campo "archivo".',
      );
    if (!/\.(xlsx|xls|csv)$/i.test(archivo.originalname)) {
      throw new BadRequestException(
        'Solo se aceptan .xls o .xlsx de Hanwei, .xlsx de Blackline o .csv de Crowcon.',
      );
    }
    return this.analisisDatosService.importar(
      archivo.buffer,
      nombreOriginalMultipart(archivo.originalname),
      user?.sub ?? null,
      confirmarCadencia === 'true',
      leerEleccionesDetectores(detectores),
    );
  }

  @Post('revisar-detectores')
  @RequiereImportarGases()
  @HttpCode(HttpStatus.OK)
  @UseInterceptors(
    FilesInterceptor('archivos', MAX_ARCHIVOS_LOTE, {
      limits: { fileSize: MAX_XLSX_BYTES },
    }),
  )
  revisarDetectores(
    @UploadedFiles() archivos: Express.Multer.File[] | undefined,
  ) {
    if (!archivos?.length)
      throw new BadRequestException('No se recibió ningún archivo.');
    if (archivos.some((a) => !/\.(xlsx|xls|csv)$/i.test(a.originalname)))
      throw new BadRequestException(
        'Solo se aceptan archivos .xls, .xlsx o .csv.',
      );
    return this.analisisDatosService.revisarDetectores(
      archivos.map((a) => ({
        buffer: a.buffer,
        nombreArchivo: nombreOriginalMultipart(a.originalname),
      })),
    );
  }

  /**
   * Varios archivos de una vez. Blackline suelta cinco exports por jornada y
   * son la misma jornada vista de cinco maneras: subirlos de uno en uno abría
   * cinco avisos seguidos con el mismo hallazgo.
   */
  @Post('importar-lote')
  @RequiereImportarGases()
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(
    FilesInterceptor('archivos', MAX_ARCHIVOS_LOTE, {
      limits: { fileSize: MAX_XLSX_BYTES },
    }),
  )
  importarLote(
    @UploadedFiles() archivos: Express.Multer.File[] | undefined,
    @CurrentUser() user: JwtPayload | undefined,
    @Res({ passthrough: true }) res: Response,
    @Body('previsualizar') previsualizar?: string,
    @Body('confirmarCadencia') confirmarCadencia?: string,
    @Body('detectores') detectores?: string,
  ) {
    if (!archivos?.length)
      throw new BadRequestException(
        'No se recibió ningún archivo. Usa el campo "archivos".',
      );
    const invalido = archivos.find(
      (a) => !/\.(xlsx|xls|csv)$/i.test(a.originalname),
    );
    if (invalido) {
      throw new BadRequestException(
        `"${invalido.originalname}": solo se aceptan .xls o .xlsx de Hanwei, .xlsx de Blackline o .csv de Crowcon.`,
      );
    }
    const lote = archivos.map((a) => ({
      buffer: a.buffer,
      nombreArchivo: nombreOriginalMultipart(a.originalname),
    }));
    const elecciones = leerEleccionesDetectores(detectores);
    if (previsualizar === 'true') {
      res.status(HttpStatus.OK);
      return this.analisisDatosService.previsualizarLote(lote, elecciones);
    }
    return this.analisisDatosService.importarLote(
      lote,
      user?.sub ?? null,
      confirmarCadencia === 'true',
      elecciones,
    );
  }

  /** Estado rápido de cada gas de un equipo: horas con datos y horas fuera de límite. */
  @Get('estado-gases')
  @RequiereConsultaGases()
  estadoGases(
    @Query('equipo') equipo: string | undefined,
    @Query('desde') desde: string | undefined,
    @Query('hasta') hasta: string | undefined,
  ) {
    if (!equipo?.trim()) throw new BadRequestException('Indica el equipo.');
    return this.analisisDatosService.estadoGases({
      equipo,
      desde: desde?.trim() || undefined,
      hasta: hasta?.trim() || undefined,
    });
  }

  /** Qué aportes cubre lo ya importado y cuáles faltan. */
  @Get('cobertura')
  @RequiereConsultaGases()
  cobertura() {
    return this.analisisDatosService.cobertura();
  }

  /** Vacía el módulo: se van todos los archivos y sus lecturas; los umbrales y las notas se quedan. */
  @Delete('importaciones')
  limpiarImportaciones(
    @CurrentUser() user: JwtPayload | undefined,
    @Ip() ip: string,
  ) {
    return this.analisisDatosService.limpiarImportaciones(
      user?.sub ?? null,
      ip ?? null,
    );
  }

  @Get('importaciones/historial')
  historialImportaciones() {
    return this.analisisDatosService.historialImportaciones();
  }

  @Get('importaciones/:id/original')
  async descargarOriginal(
    @Param('id', ParseUUIDPipe) id: string,
    @Res() res: Response,
  ) {
    const original = await this.analisisDatosService.descargarOriginal(id);
    res.setHeader(
      'Content-Disposition',
      disposicionOriginal(original.nombreArchivo),
    );
    res.setHeader('Content-Type', original.tipoMime);
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('X-Archivo-SHA256', original.sha256);
    res.setHeader(
      'Access-Control-Expose-Headers',
      'Content-Disposition, X-Archivo-SHA256',
    );
    res.send(original.contenido);
  }

  @Delete('importaciones/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async eliminarImportacion(
    @Param('id', ParseUUIDPipe) id: string,
    @CurrentUser() user: JwtPayload | undefined,
    @Ip() ip: string,
  ) {
    await this.analisisDatosService.eliminarImportacion(
      id,
      user?.sub ?? null,
      ip ?? null,
    );
  }

  /**
   * Límites vigentes de un gas: los únicos editables. Cada cambio queda
   * auditado (HU-17). El DTO no admite los del equipo, que solo escribe la
   * importación: con `forbidNonWhitelisted`, mandarlos da 400.
   *
   * Editar exige su propio permiso, no el de consulta de la clase: mirar la
   * pantalla no autoriza a mover un setpoint del estándar (DEF-01, CP-035).
   */
  @RequierePermiso('campo', 'gases_configurar')
  @Put('umbrales/:gas')
  guardarUmbral(
    @Param('gas') gas: string,
    @Body() dto: GuardarUmbralGasDto,
    @CurrentUser() user: JwtPayload | undefined,
    @Ip() ip: string,
  ) {
    return this.analisisDatosService.guardarUmbral(
      gas,
      dto,
      user?.sub ?? null,
      ip ?? null,
    );
  }

  /** Quién cambió los límites vigentes de un gas, cuándo y de cuánto a cuánto (HU-17). */
  @Get('umbrales/:gas/historial')
  historialUmbral(@Param('gas') gas: string) {
    return this.analisisDatosService.historialUmbral(gas);
  }

  /**
   * HU-12: lo que solo ve la pantalla de Configuración. Exigen el permiso de
   * configurar, no el de consulta de la clase: sin él la pantalla no carga.
   */
  @RequierePermiso('campo', 'gases_configurar')
  @Get('configuracion/historial')
  historialConfiguracion() {
    return this.analisisDatosService.historialConfiguracion();
  }

  /** HU-12: lecturas bajo -tolerancia de cada equipo y gas en el rango (deriva de cero). */
  @RequierePermiso('campo', 'gases_configurar')
  @Get('configuracion/deriva')
  derivaCero(
    @Query('desde') desde: string | undefined,
    @Query('hasta') hasta: string | undefined,
  ) {
    return this.analisisDatosService.derivaCero({
      desde: desde?.trim() || undefined,
      hasta: hasta?.trim() || undefined,
    });
  }

  /** Justificación de una hora (texto vacío la borra). */
  @RequierePermiso('campo', 'gases_configurar')
  @Put('justificaciones')
  guardarJustificacion(
    @Body() dto: GuardarJustificacionGasDto,
    @CurrentUser() user: JwtPayload | undefined,
  ) {
    return this.analisisDatosService.guardarJustificacion(
      dto,
      user?.sub ?? null,
    );
  }

  /**
   * Justificación de una alarma concreta (texto vacío la borra). Va aparte de
   * la de la hora: la hora es una ventana de la pantalla y la alarma es el
   * hecho que el informe tiene que sustentar.
   */
  @RequierePermiso('campo', 'gases_configurar')
  @Put('alarmas/justificaciones')
  guardarJustificacionAlarma(
    @Body() dto: GuardarJustificacionAlarmaGasDto,
    @CurrentUser() user: JwtPayload | undefined,
  ) {
    return this.analisisDatosService.guardarJustificacionAlarma(
      dto,
      user?.sub ?? null,
    );
  }
}
