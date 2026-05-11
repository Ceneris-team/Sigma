import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import type { Request } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { PermisosGuard, RequierePermiso } from '../../common/guards/permisos.guard';
import { CronogramaService } from './cronograma.service';
import { ActivarCronogramaDto } from './dto/activar-cronograma.dto';
import { PreviewBloquesQueryDto } from './dto/preview-bloques-query.dto';

@UseGuards(JwtAuthGuard, PermisosGuard)
@Controller('cronograma')
export class CronogramaController {
  constructor(private readonly cronogramaService: CronogramaService) {}

  /**
   * GET /cronograma/preview-bloques
   * Calcula bloques sin persistir — se llama en tiempo real desde el frontend.
   */
  @Get('preview-bloques')
  @RequierePermiso('proyectos', 'ver')
  @HttpCode(HttpStatus.OK)
  previewBloques(@Query() query: PreviewBloquesQueryDto) {
    return this.cronogramaService.previewBloques(query);
  }

  /**
   * POST /cronograma/proyectos/:proyectoId/activar
   * Persiste los bloques y vincula el sustento documental.
   */
  @Post('proyectos/:proyectoId/activar')
  @RequierePermiso('cronograma', 'registrar_dias')
  @HttpCode(HttpStatus.CREATED)
  activarCronograma(
    @Param('proyectoId', ParseUUIDPipe) proyectoId: string,
    @Body() dto: ActivarCronogramaDto,
    @Req() req: Request & { user: any },
  ) {
    return this.cronogramaService.activarCronograma(
      proyectoId,
      dto,
      req.user.sub,
    );
  }

  /**
   * GET /cronograma/proyectos/:proyectoId/bloques
   * Devuelve los bloques ya persistidos de un proyecto.
   */
  @Get('proyectos/:proyectoId/bloques')
  @RequierePermiso('proyectos', 'ver')
  @HttpCode(HttpStatus.OK)
  getBloques(@Param('proyectoId', ParseUUIDPipe) proyectoId: string) {
    return this.cronogramaService.getBloquesByProyecto(proyectoId);
  }
}