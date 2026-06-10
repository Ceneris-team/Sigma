import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { memoryStorage } from 'multer';
import type { Response } from 'express';
import { SedesMinérasService } from './sedes-mineras.service';
import { Public } from '../auth/decorators/public.decorator';
import { CreateSedeDto } from './dto/create-sede.dto';
import { UpdateSedeDto } from './dto/update-sede.dto';

@Public()
@Controller('sedes-mineras')
export class SedesMinérasController {
  constructor(private readonly sedesService: SedesMinérasService) {}

  @Get()
  async listar(@Query('todas') todas?: string) {
    if (todas === '1' || todas === 'true') {
      return this.sedesService.listarCatalogo();
    }
    return this.sedesService.listarActivas();
  }

  @Post('sembrar-catalogo')
  async sembrarCatalogo() {
    return this.sedesService.sembrarCatalogo();
  }

  @Get(':id')
  async obtener(@Param('id', ParseUUIDPipe) id: string) {
    return this.sedesService.obtenerPorId(id);
  }

  @Get(':id/historial-mensual')
  async historialMensual(@Param('id', ParseUUIDPipe) id: string) {
    return this.sedesService.listarHistorialMensualSede(id);
  }

  @Get(':id/config-mes')
  async configMes(
    @Param('id', ParseUUIDPipe) id: string,
    @Query('anio_mes') anioMes: string,
  ) {
    if (!anioMes?.trim()) {
      throw new BadRequestException('Query anio_mes es obligatorio (YYYY-MM).');
    }
    return this.sedesService.resolverConfigParaMes(id, anioMes.trim());
  }

  @Get(':id/plantilla-excel')
  async plantillaSede(
    @Param('id', ParseUUIDPipe) id: string,
    @Res() res: Response,
  ) {
    const { buffer, filename } = await this.sedesService.generarPlantillaExcelSede(id);
    res.setHeader(
      'Content-Type',
      'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
    );
    res.setHeader('Content-Disposition', `attachment; filename="${filename}"`);
    res.send(Buffer.from(buffer));
  }

  @Post()
  async crear(@Body() dto: CreateSedeDto) {
    return this.sedesService.crear(dto);
  }

  @Patch(':id')
  async actualizar(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateSedeDto,
  ) {
    return this.sedesService.actualizar(id, dto);
  }

  @Post(':id/config-mensual')
  async guardarConfigSedeMes(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() body: {
      anio_mes: string;
      headcount: number;
      dias_traslado: number;
      dias_induccion: number;
    },
  ) {
    return this.sedesService.guardarConfigSedeMes(id, body.anio_mes, {
      headcount: body.headcount,
      dias_traslado: body.dias_traslado,
      dias_induccion: body.dias_induccion,
    });
  }

  @Delete(':id')
  async eliminar(@Param('id', ParseUUIDPipe) id: string) {
    return this.sedesService.eliminar(id);
  }

  @Post(':id/importar-excel')
  @UseInterceptors(
    FileInterceptor('archivo', {
      storage: memoryStorage(),
      limits: { fileSize: 5 * 1024 * 1024 },
      fileFilter: (_req, file, cb) => {
        const ok = /\.xlsx$/i.test(file.originalname);
        cb(ok ? null : new Error('Solo se aceptan archivos .xlsx'), ok);
      },
    }),
  )
  async importarExcelSede(
    @Param('id', ParseUUIDPipe) id: string,
    @UploadedFile() archivo: Express.Multer.File,
    @Query('anio_mes') anioMes?: string,
  ) {
    if (!archivo?.buffer?.length) {
      throw new BadRequestException('No se recibió ningún archivo.');
    }
    return this.sedesService.importarExcelSede(id, archivo.buffer, anioMes);
  }
}
