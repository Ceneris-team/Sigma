import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { AnalisisDatosService } from './analisis-datos.service';
import { GuardarUmbralGasDto } from './dto/guardar-umbral-gas.dto';
import { GuardarJustificacionGasDto } from './dto/guardar-justificacion-gas.dto';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { JwtPayload } from '../auth/jwt-payload.interface';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermisosGuard, RequierePermiso } from '../../common/guards/permisos.guard';

const MAX_XLSX_BYTES = 25 * 1024 * 1024;

/**
 * "Análisis de datos" (Cerro Verde): importación del export de Blackline y
 * series horarias de concentración por equipo y gas. Todo el análisis se
 * calcula en `AnalisisDatosService` (SQL); aquí solo se validan entradas.
 */
@UseGuards(JwtAuthGuard, PermisosGuard)
@RequierePermiso('campo', 'fichas_revisar')
@Controller('monitoreo/analisis-datos')
export class AnalisisDatosController {
  constructor(private readonly analisisDatosService: AnalisisDatosService) {}

  /** Importaciones, series (equipo + gas) disponibles y umbrales del espacio. */
  @Get('resumen')
  resumen() {
    return this.analisisDatosService.resumen();
  }

  /** Serie en malla de 5 min, horas y métricas de exposición de un equipo y gas. */
  @Get('serie')
  serie(
    @Query('equipo') equipo: string | undefined,
    @Query('gas') gas: string | undefined,
    @Query('desde') desde: string | undefined,
    @Query('hasta') hasta: string | undefined,
  ) {
    if (!equipo?.trim() || !gas?.trim()) throw new BadRequestException('Indica equipo y gas.');
    return this.analisisDatosService.serie({
      equipo,
      gas,
      desde: desde?.trim() || undefined,
      hasta: hasta?.trim() || undefined,
    });
  }

  @Post('importar')
  @HttpCode(HttpStatus.CREATED)
  @UseInterceptors(FileInterceptor('archivo', { limits: { fileSize: MAX_XLSX_BYTES } }))
  importar(@UploadedFile() archivo: Express.Multer.File | undefined, @CurrentUser() user: JwtPayload | undefined) {
    if (!archivo) throw new BadRequestException('No se recibió archivo. Usa el campo "archivo".');
    if (!/\.(xlsx|csv)$/i.test(archivo.originalname)) {
      throw new BadRequestException('Solo se aceptan archivos .xlsx (export de Blackline) o .csv (export de Crowcon).');
    }
    return this.analisisDatosService.importar(archivo.buffer, archivo.originalname, user?.sub ?? null);
  }

  @Delete('importaciones/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async eliminarImportacion(@Param('id', ParseUUIDPipe) id: string) {
    await this.analisisDatosService.eliminarImportacion(id);
  }

  @Put('umbrales/:gas')
  guardarUmbral(@Param('gas') gas: string, @Body() dto: GuardarUmbralGasDto) {
    return this.analisisDatosService.guardarUmbral(gas, dto);
  }

  /** Justificación de una hora (texto vacío la borra). */
  @Put('justificaciones')
  guardarJustificacion(@Body() dto: GuardarJustificacionGasDto, @CurrentUser() user: JwtPayload | undefined) {
    return this.analisisDatosService.guardarJustificacion(dto, user?.sub ?? null);
  }
}
