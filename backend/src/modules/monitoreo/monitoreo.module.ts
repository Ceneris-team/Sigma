import { Module, forwardRef } from '@nestjs/common';
import { MonitoreoController } from './monitoreo.controller';
import { AnalisisDatosController } from './analisis-datos.controller';
import { MonitoreoService } from './monitoreo.service';
import { DrizzleModule } from '../../db/drizzle.module';
import { InformesModule } from '../informes/informes.module';
import { CadenasCustodiaModule } from '../cadenas-custodia/cadenas-custodia.module';
import { PushNotificationsModule } from '../push-notifications/push-notifications.module';
import { ConfiguracionEspacioModule } from '../configuracion-espacio/configuracion-espacio.module';
import { MonitoreoDosimetriaService } from './monitoreo-dosimetria.service';
import { MonitoreoSiliceService } from './monitoreo-silice.service';
import { MonitoreoSonometriaService } from './monitoreo-sonometria.service';
import { MonitoreoVibracionManoBrazoService } from './monitoreo-vibracion-mano-brazo.service';
import { MonitoreoVibracionCuerpoCompletoService } from './monitoreo-vibracion-cuerpo-completo.service';
import { MonitoreoVibracionPlantillaService } from './monitoreo-vibracion-plantilla.service';
import { MonitoreoPolvoService } from './monitoreo-polvo.service';
import { MonitoreoGasesService } from './monitoreo-gases.service';
import { MonitoreoBiologicosService } from './monitoreo-biologicos.service';
import { MonitoreoEstresTermicoCalorService } from './monitoreo-estres-termico-calor.service';
import { MonitoreoEstresTermicoFrioService } from './monitoreo-estres-termico-frio.service';
import { MonitoreoDisergonomicosService } from './monitoreo-disergonomicos.service';
import { MonitoreoPsicosocialService } from './monitoreo-psicosocial.service';
import { MonitoreoIluminacionService } from './monitoreo-iluminacion.service';
import { MonitoreoRadiacionUvService } from './monitoreo-radiacion-uv.service';
import { MonitoreoUsoPantallasService } from './monitoreo-uso-pantallas.service';
import { MonitoreoFichaDinamicaService } from './monitoreo-ficha-dinamica.service';
import { MonitoreoFichaDinamicaExportService } from './monitoreo-ficha-dinamica-export.service';
import { CodigosFichaService } from './codigos-ficha.service';
import { DosimetriaPdfService } from './dosimetria-pdf.service';
import { SonometriaPdfService } from './sonometria-pdf.service';
import { DosimetriaExportService } from './dosimetria-export.service';
import { DosimetriaPdfExportService } from './dosimetria-pdf-export.service';
import { VibracionPdfExtraccionService } from './vibracion-pdf-extraccion.service';
import { VibracionCvExportService } from './vibracion-cv-export.service';
import { VibracionCvPdfExportService } from './vibracion-cv-pdf-export.service';
import { HojaExcelPdfService } from './hoja-excel-pdf.service';
import { FirmaAprobadorService } from './firma-aprobador.service';
import { BaseDatosService } from './base-datos.service';
import { ExportacionExcelService } from './exportacion-excel.service';
import { ExportacionExcelController } from './exportacion-excel.controller';
import { AnalisisDatosService } from './analisis-datos.service';
import { AnalisisDatosAsistenteService } from './analisis-datos-asistente.service';
import { AnalisisDatosReporteService } from './analisis-datos-reporte.service';
import { proveedorIaProvider } from './ia/crear-proveedor-ia';
import { PolvoExportService } from './polvo-export.service';
import { PolvoPdfExportService } from './polvo-pdf-export.service';
import { ArsenicoExportService } from './arsenico-export.service';
import { ArsenicoPdfExportService } from './arsenico-pdf-export.service';
import { HumosMetalicosExportService } from './humos-metalicos-export.service';
import { HumosMetalicosPdfExportService } from './humos-metalicos-pdf-export.service';
import { PlomoExportService } from './plomo-export.service';
import { PlomoPdfExportService } from './plomo-pdf-export.service';
import { NeblinaAcidaExportService } from './neblina-acida-export.service';
import { NeblinaAcidaPdfExportService } from './neblina-acida-pdf-export.service';
import { MetalesPesadosExportService } from './metales-pesados-export.service';
import { MetalesPesadosPdfExportService } from './metales-pesados-pdf-export.service';
import { IluminacionCvExportService } from './iluminacion-cv-export.service';
import { IluminacionCvPdfExportService } from './iluminacion-cv-pdf-export.service';
import { GasesVocExportService } from './gases-voc-export.service';
import { GasesVocPdfExportService } from './gases-voc-pdf-export.service';
import { GasesSo2H2sExportService } from './gases-so2-h2s-export.service';
import { GasesSo2H2sPdfExportService } from './gases-so2-h2s-pdf-export.service';
import { AcidoInorganicoVolatilExportService } from './acido-inorganico-volatil-export.service';
import { AcidoInorganicoVolatilPdfExportService } from './acido-inorganico-volatil-pdf-export.service';
import { GasesVocBlacklineExportService } from './gases-voc-blackline-export.service';
import { GasesVocBlacklinePdfExportService } from './gases-voc-blackline-pdf-export.service';
import { SonometriaCvExportService } from './sonometria-cv-export.service';
import { SonometriaCvPdfExportService } from './sonometria-cv-pdf-export.service';
import { VersionAgenteExportService } from './version-agente-export.service';

@Module({
  imports: [
    DrizzleModule,
    forwardRef(() => InformesModule),
    forwardRef(() => CadenasCustodiaModule),
    PushNotificationsModule,
    // PresetExportGuard de los endpoints fichas/:id/export/*.
    ConfiguracionEspacioModule,
  ],
  controllers: [
    MonitoreoController,
    AnalisisDatosController,
    ExportacionExcelController,
  ],
  providers: [
    VersionAgenteExportService,
    MonitoreoService,
    CodigosFichaService,
    MonitoreoDosimetriaService,
    MonitoreoSiliceService,
    MonitoreoSonometriaService,
    MonitoreoVibracionManoBrazoService,
    MonitoreoVibracionCuerpoCompletoService,
    MonitoreoVibracionPlantillaService,
    MonitoreoPolvoService,
    MonitoreoGasesService,
    MonitoreoBiologicosService,
    MonitoreoEstresTermicoCalorService,
    MonitoreoEstresTermicoFrioService,
    MonitoreoDisergonomicosService,
    MonitoreoPsicosocialService,
    MonitoreoIluminacionService,
    MonitoreoRadiacionUvService,
    MonitoreoUsoPantallasService,
    MonitoreoFichaDinamicaService,
    MonitoreoFichaDinamicaExportService,
    DosimetriaPdfService,
    SonometriaPdfService,
    DosimetriaExportService,
    HojaExcelPdfService,
    FirmaAprobadorService,
    BaseDatosService,
    ExportacionExcelService,
    AnalisisDatosService,
    AnalisisDatosAsistenteService,
    AnalisisDatosReporteService,
    proveedorIaProvider,
    DosimetriaPdfExportService,
    VibracionPdfExtraccionService,
    VibracionCvExportService,
    VibracionCvPdfExportService,
    PolvoExportService,
    PolvoPdfExportService,
    ArsenicoExportService,
    ArsenicoPdfExportService,
    HumosMetalicosExportService,
    HumosMetalicosPdfExportService,
    PlomoExportService,
    PlomoPdfExportService,
    NeblinaAcidaExportService,
    NeblinaAcidaPdfExportService,
    MetalesPesadosExportService,
    MetalesPesadosPdfExportService,
    IluminacionCvExportService,
    IluminacionCvPdfExportService,
    GasesVocExportService,
    GasesVocPdfExportService,
    GasesSo2H2sExportService,
    GasesSo2H2sPdfExportService,
    AcidoInorganicoVolatilExportService,
    AcidoInorganicoVolatilPdfExportService,
    GasesVocBlacklineExportService,
    GasesVocBlacklinePdfExportService,
    SonometriaCvExportService,
    SonometriaCvPdfExportService,
  ],
  exports: [
    MonitoreoService,
    CodigosFichaService,
    MonitoreoDosimetriaService,
    MonitoreoSiliceService,
    MonitoreoSonometriaService,
    MonitoreoVibracionManoBrazoService,
    MonitoreoVibracionCuerpoCompletoService,
    MonitoreoVibracionPlantillaService,
    MonitoreoPolvoService,
    MonitoreoGasesService,
    MonitoreoBiologicosService,
    MonitoreoEstresTermicoCalorService,
    MonitoreoEstresTermicoFrioService,
    MonitoreoDisergonomicosService,
    MonitoreoPsicosocialService,
    MonitoreoIluminacionService,
    MonitoreoRadiacionUvService,
    MonitoreoUsoPantallasService,
    MonitoreoFichaDinamicaService,
  ],
})
export class MonitoreoModule {}
