import { Module } from '@nestjs/common';
import { ConfiguracionEspacioModule } from '../configuracion-espacio/configuracion-espacio.module';
import { AnalisisDatosController } from './analisis-datos.controller';
import { AnalisisDatosService } from './analisis-datos.service';
import { AnalisisDatosAsistenteService } from './asistente/analisis-datos-asistente.service';
import { AnalisisDatosReporteService } from './reporte/analisis-datos-reporte.service';
import { proveedorIaProvider } from './asistente/ia/crear-proveedor-ia';
import { ImportacionGasesService } from './importacion/importacion.service';
import { ExposicionGasesService } from './exposicion/exposicion.service';
import { ExposicionRepositorio } from './exposicion/exposicion.repositorio';
import { JornadasGasesService } from './jornadas/jornadas.service';
import { UmbralesGasesService } from './umbrales/umbrales.service';

/**
 * Análisis de datos de gases (HT-09): la importación de los exports de los
 * detectores, la serie con STEL y TWA, las jornadas, los límites, el reporte y
 * el asistente. Vivía dentro de `monitoreo/`, que es el registro de fichas de
 * campo; no comparte nada con él salvo el prefijo de la ruta.
 *
 * Un servicio por área (importación, exposición, jornadas, umbrales, reporte y
 * asistente); `AnalisisDatosService` es la fachada que usa el controlador.
 *
 * La ruta sigue siendo `monitoreo/analisis-datos` para no cambiar el contrato
 * con el frontend ni con los scripts de QA.
 */
@Module({
  // ModulosActivosService, que pide el guard de @RequiereModuloEnEspacio.
  imports: [ConfiguracionEspacioModule],
  controllers: [AnalisisDatosController],
  providers: [
    ImportacionGasesService,
    ExposicionGasesService,
    ExposicionRepositorio,
    JornadasGasesService,
    UmbralesGasesService,
    AnalisisDatosService,
    AnalisisDatosAsistenteService,
    AnalisisDatosReporteService,
    proveedorIaProvider,
  ],
})
export class AnalisisGasesModule {}
