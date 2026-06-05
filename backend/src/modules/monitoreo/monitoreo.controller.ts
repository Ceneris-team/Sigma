import {
  BadRequestException,
  Controller,
  Get,
  Post,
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
} from '@nestjs/common';
import type { Response } from 'express';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { extname, join } from 'path';
import { mkdirSync } from 'fs';
import { randomBytes } from 'crypto';
import { MonitoreoService } from './monitoreo.service';
import { MonitoreoDosimetriaService } from './monitoreo-dosimetria.service';
import { GuardarFichaDosimetriaDto } from './dto/guardar-ficha-dosimetria.dto';
import { CrearFichaDto } from './dto/crear-ficha.dto';
import { FirmasPendienteDto, GuardarFirmasDto } from './dto/guardar-firmas.dto';
import { SyncFichasDto } from './dto/sync-fichas.dto';
import { Public } from '../auth/decorators/public.decorator';

@Public()
@Controller('monitoreo')
export class MonitoreoController {
  constructor(
    private readonly monitoreoService: MonitoreoService,
    private readonly dosimetriaService: MonitoreoDosimetriaService,
  ) {}

  @Get('agentes')
  listarAgentes() {
    return this.monitoreoService.listarAgentes();
  }

  @Get('equipos')
  buscarEquipos(
    @Query('q') query?: string,
    @Query('tipo_equipo_id') tipoEquipoId?: string,
  ) {
    return this.monitoreoService.buscarEquipos(query, tipoEquipoId);
  }

  @Get('personal/buscar')
  buscarPersonalPorPrefijo(@Query('q') q?: string) {
    return this.monitoreoService.buscarPersonalPorPrefijo(q ?? '');
  }

  @Get('personal/:dni')
  buscarPersonalPorDni(@Param('dni') dni: string) {
    return this.monitoreoService.buscarPersonalPorDni(dni);
  }

  /** Headcount / lista de activos por DNI (mismo payload enriquecido). */
  @Get('headcount/:dni')
  buscarHeadcountPorDni(@Param('dni') dni: string) {
    return this.monitoreoService.buscarPersonalPorDni(dni);
  }

  @Get('proyectos')
  listarProyectos() {
    return this.monitoreoService.listarProyectos();
  }

  @Get('dosimetria/codigo-cadena')
  codigoCadenaDosimetria(@Query('proyecto_id', ParseUUIDPipe) proyectoId: string) {
    return this.dosimetriaService.generarCodigoCadena(proyectoId);
  }

  @Get('dosimetria/prefill')
  prefillDosimetria(
    @Query('proyecto_id', ParseUUIDPipe) proyectoId: string,
    @Query('dni') dni: string | undefined,
    @Request() req: any,
  ) {
    return this.dosimetriaService.obtenerPrefill(proyectoId, dni, req.user?.sub ?? null);
  }

  @Post('fichas/dosimetria')
  @HttpCode(HttpStatus.CREATED)
  guardarFichaDosimetria(@Body() dto: GuardarFichaDosimetriaDto, @Request() req: any) {
    const usuarioId = req.user?.sub ?? null;
    return this.dosimetriaService.guardar(dto, usuarioId);
  }

  @Post('fichas')
  @HttpCode(HttpStatus.CREATED)
  crearFicha(@Body() dto: CrearFichaDto, @Request() req: any) {
    const usuarioId = req.user?.sub ?? null;
    return this.monitoreoService.crearFicha(dto, usuarioId);
  }

  @Get('fichas')
  listarFichas(@Query('proyecto_id') proyectoId?: string) {
    return this.monitoreoService.listarFichas(proyectoId);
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
    res.send(buffer);
  }

  @Get('fichas/firmas-pendientes')
  listarFichasFirmasPendientes() {
    return this.monitoreoService.listarFichasFirmasPendientes();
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
        const allowedExt = new Set(['.csv', '.txt', '.xls', '.xlsx', '.xml', '.json', '.zip', '.dat']);
        const ext = extname(file.originalname).toLowerCase();
        if (!allowedExt.has(ext)) {
          return callback(
            new BadRequestException('Formato no permitido. Usa: csv, txt, xls, xlsx, xml, json, zip o dat.'),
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
    @Request() req: any,
  ) {
    if (!archivo) {
      throw new BadRequestException('No se recibió archivo. Usa el campo "archivo".');
    }
    const usuarioId = req.user?.sub ?? null;
    return this.monitoreoService.vincularArchivoEquipo(fichaId, archivo, usuarioId);
  }

  @Post('fichas/:fichaId/archivos-equipo/:archivoId/procesar')
  @HttpCode(HttpStatus.OK)
  procesarArchivoEquipo(
    @Param('fichaId', ParseUUIDPipe) fichaId: string,
    @Param('archivoId', ParseUUIDPipe) archivoId: string,
  ) {
    return this.monitoreoService.procesarArchivoEquipo(fichaId, archivoId);
  }

  @Get('fichas/:id/firmas/contexto')
  contextoFirmas(@Param('id', ParseUUIDPipe) id: string) {
    return this.monitoreoService.obtenerContextoFirmas(id);
  }

  @Get('fichas/:id/firmas')
  listarFirmas(@Param('id', ParseUUIDPipe) id: string) {
    return this.monitoreoService.listarFirmasFicha(id);
  }

  @Post('fichas/:id/firmas')
  @HttpCode(HttpStatus.OK)
  guardarFirmas(@Param('id', ParseUUIDPipe) id: string, @Body() dto: GuardarFirmasDto) {
    return this.monitoreoService.guardarFirmas(id, dto);
  }

  @Post('fichas/:id/firmas/pendiente')
  @HttpCode(HttpStatus.OK)
  marcarFirmasPendiente(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: FirmasPendienteDto,
  ) {
    return this.monitoreoService.marcarFirmasPendiente(id, dto);
  }

  @Post('fichas/sync')
  @HttpCode(HttpStatus.CREATED)
  sincronizarOffline(@Body() body: SyncFichasDto, @Request() req: any) {
    const usuarioId = req.user?.sub ?? null;
    return this.monitoreoService.sincronizarOffline(body.fichas, usuarioId);
  }
}
