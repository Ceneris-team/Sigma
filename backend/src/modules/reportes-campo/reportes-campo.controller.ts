import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import { Public } from '../auth/decorators/public.decorator';
import { ReportesCampoService } from './reportes-campo.service';

@Public()
@Controller('reportes-campo')
export class ReportesCampoController {
  constructor(private readonly reportesCampoService: ReportesCampoService) {}

  @Get('proyectos')
  listarProyectosEnEjecucion() {
    return this.reportesCampoService.listarProyectosEnEjecucion();
  }

  @Get('proyectos/:proyectoId/avance-monitoristas')
  obtenerAvanceMonitoristas(@Param('proyectoId', ParseUUIDPipe) proyectoId: string) {
    return this.reportesCampoService.obtenerAvanceMonitoristas(proyectoId);
  }
}
