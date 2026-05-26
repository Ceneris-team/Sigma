import {
  Controller,
  Get,
  Post,
  Param,
  Query,
  Body,
  Request,
  ParseUUIDPipe,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { MonitoreoService } from './monitoreo.service';
import { CrearFichaDto } from './dto/crear-ficha.dto';
import { Public } from '../auth/decorators/public.decorator';

@Public()
@Controller('monitoreo')
export class MonitoreoController {
  constructor(private readonly monitoreoService: MonitoreoService) {}

  @Get('agentes')
  listarAgentes() {
    return this.monitoreoService.listarAgentes();
  }

  @Get('equipos')
  buscarEquipos(@Query('q') query?: string) {
    return this.monitoreoService.buscarEquipos(query);
  }

  @Get('personal/:dni')
  buscarPersonalPorDni(@Param('dni') dni: string) {
    return this.monitoreoService.buscarPersonalPorDni(dni);
  }

  @Get('proyectos')
  listarProyectos() {
    return this.monitoreoService.listarProyectos();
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

  @Get('fichas/:id')
  obtenerFicha(@Param('id', ParseUUIDPipe) id: string) {
    return this.monitoreoService.obtenerFicha(id);
  }

  @Post('fichas/sync')
  @HttpCode(HttpStatus.CREATED)
  sincronizarOffline(@Body() body: { fichas: CrearFichaDto[] }, @Request() req: any) {
    const usuarioId = req.user?.sub ?? null;
    return this.monitoreoService.sincronizarOffline(body.fichas, usuarioId);
  }
}
