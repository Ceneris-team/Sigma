import { Module, forwardRef } from '@nestjs/common';
import { PlantillasEntregablesModule } from '../plantillas-entregables/plantillas-entregables.module';
import { InformesController } from './informes.controller';
import { InformesService } from './informes.service';
import { PdfGeneratorService } from './services/pdf-generator.service';
import { DrizzleModule } from '../../db/drizzle.module';
import { MonitoreoModule } from '../monitoreo/monitoreo.module';
import { CadenasCustodiaModule } from '../cadenas-custodia/cadenas-custodia.module';
import { ReportesCampoModule } from '../reportes-campo/reportes-campo.module';

@Module({
  imports: [DrizzleModule, PlantillasEntregablesModule, forwardRef(() => MonitoreoModule), CadenasCustodiaModule, ReportesCampoModule],
  controllers: [InformesController],
  providers: [InformesService, PdfGeneratorService],
  exports: [InformesService],
})
export class InformesModule {}
