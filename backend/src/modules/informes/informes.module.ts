import { Module } from '@nestjs/common';
import { InformesController } from './informes.controller';
import { InformesService } from './informes.service';
import { PdfGeneratorService } from './services/pdf-generator.service';
import { DrizzleModule } from '../../db/drizzle.module';
import { MonitoreoModule } from '../monitoreo/monitoreo.module';

@Module({
  imports: [DrizzleModule, MonitoreoModule],
  controllers: [InformesController],
  providers: [InformesService, PdfGeneratorService],
  exports: [InformesService],
})
export class InformesModule {}
