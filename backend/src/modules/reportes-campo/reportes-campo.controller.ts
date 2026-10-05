import { Controller, Get, Param, ParseUUIDPipe } from '@nestjs/common';
import { RequiereModulo } from '../../common/guards/modulo-activo.guard';
import { ReportesCampoService } from './reportes-campo.service';

@RequiereModulo('informes')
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
