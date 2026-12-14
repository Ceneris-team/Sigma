import {
  BadRequestException,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  Res,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { RequiereModulo } from '../../common/guards/modulo-activo.guard';
import { FileInterceptor } from '../upload/multipart-seguro';
import type { Request, Response } from 'express';
import { memoryStorage } from 'multer';
import { HeadcountsService } from './headcounts.service';
import { QueryHeadcountsDto } from './dto/query-headcounts.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

/**
 * Headcounts del personal del cliente minero por proyecto, importados desde Excel (hoja «Activos»).
 *
 *   POST   /proyectos/:proyectoId/headcounts/import                    → carga/actualiza desde Excel
 *   GET    /proyectos/:proyectoId/headcounts                           → listado con filtros
 *   GET    /proyectos/:proyectoId/headcounts/resumen                   → totales por área/contrato
 *   DELETE /proyectos/:proyectoId/headcounts/:id                       → elimina un registro
 *   GET    /proyectos/:proyectoId/headcounts/importaciones             → historial de archivos importados
 *   GET    /proyectos/:proyectoId/headcounts/importaciones/:id/preview → vista previa del Excel original
 *   GET    /proyectos/:proyectoId/headcounts/importaciones/:id/descargar → descarga del Excel original
 *   POST   /proyectos/:proyectoId/headcounts/sincronizar-personal       → crea/asigna en Personal (Recursos)
 */
@UseGuards(JwtAuthGuard)
@RequiereModulo('cronograma')
@Controller('proyectos/:proyectoId/headcounts')
export class HeadcountsController {
  constructor(private readonly headcountsService: HeadcountsService) {}

  @Post('import')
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
  async importar(
    @Param('proyectoId', new ParseUUIDPipe()) proyectoId: string,
    @UploadedFile() archivo: Express.Multer.File,
    @Req() req: Request & { user?: any },
  ) {
    if (!archivo?.buffer?.length) {
      throw new BadRequestException('No se recibió ningún archivo.');
    }
    const usuarioId = req.user?.sub ?? null;
    return this.headcountsService.importarExcel(proyectoId, archivo.buffer, archivo.originalname, usuarioId);
  }

  @Get()
  async listar(
    @Param('proyectoId', new ParseUUIDPipe()) proyectoId: string,
    @Query() filtros: QueryHeadcountsDto,
  ) {
    return this.headcountsService.listar(proyectoId, filtros);
  }

  @Get('resumen')
  async resumen(@Param('proyectoId', new ParseUUIDPipe()) proyectoId: string) {
    return this.headcountsService.resumen(proyectoId);
  }

  @Get('importaciones')
  async listarImportaciones(@Param('proyectoId', new ParseUUIDPipe()) proyectoId: string) {
    return this.headcountsService.listarImportaciones(proyectoId);
  }

  @Post('sincronizar-personal')
  @HttpCode(HttpStatus.OK)
  async sincronizarPersonal(
    @Param('proyectoId', new ParseUUIDPipe()) proyectoId: string,
    @Req() req: Request & { user?: any },
  ) {
    const usuarioId = req.user?.sub ?? null;
    return this.headcountsService.sincronizarConPersonal(proyectoId, usuarioId);
  }

  @Get('importaciones/:importacionId/preview')
  async previewImportacion(
    @Param('proyectoId', new ParseUUIDPipe()) proyectoId: string,
    @Param('importacionId', new ParseUUIDPipe()) importacionId: string,
  ) {
    return this.headcountsService.previsualizarImportacion(proyectoId, importacionId);
  }

  @Get('importaciones/:importacionId/descargar')
  async descargarImportacion(
    @Param('proyectoId', new ParseUUIDPipe()) proyectoId: string,
    @Param('importacionId', new ParseUUIDPipe()) importacionId: string,
    @Res() res: Response,
  ) {
    const { buffer, nombreOriginal } = await this.headcountsService.obtenerArchivoImportacion(proyectoId, importacionId);
    res.setHeader('Content-Type', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet');
    res.setHeader('Content-Disposition', `attachment; filename="${nombreOriginal}"`);
    res.send(buffer);
  }

  @Delete(':headcountId')
  async eliminar(
    @Param('proyectoId', new ParseUUIDPipe()) proyectoId: string,
    @Param('headcountId', new ParseUUIDPipe()) headcountId: string,
  ) {
    await this.headcountsService.eliminar(proyectoId, headcountId);
    return { ok: true };
  }
}
