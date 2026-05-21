import {
  Controller,
  Post,
  Get,
  Param,
  Body,
  ParseUUIDPipe,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { ProyectosService } from './proyectos.service';
import { RegistrarMetasDto } from './dto/registrar-metas.dto';
import { Public } from '../auth/decorators/public.decorator';

/**
 * HU-48 — Metas de monitoreo bajo prefijo /api/proyectos
 */
@Public()
@Controller('api/proyectos')
export class MetasMonitoreoController {
  constructor(private readonly proyectosService: ProyectosService) {}

  @Get('agentes/monitoreo')
  listarAgentesMonitoreo() {
    return this.proyectosService.listarAgentesMonitoreo();
  }

  @Get(':id/metas')
  listarMetas(@Param('id', ParseUUIDPipe) id: string) {
    return this.proyectosService.listarMetas(id);
  }

  @Post(':id/metas')
  @HttpCode(HttpStatus.CREATED)
  registrarMetas(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RegistrarMetasDto,
  ) {
    return this.proyectosService.registrarMetas(id, dto);
  }
}
