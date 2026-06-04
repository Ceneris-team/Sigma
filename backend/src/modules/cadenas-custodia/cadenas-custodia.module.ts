import { Module } from '@nestjs/common';
import { CadenasCustodiaController } from './cadenas-custodia.controller';
import { CadenasCustodiaService } from './cadenas-custodia.service';
import { CadenasCustodiaPdfService } from './cadenas-custodia-pdf.service';
import { DrizzleModule } from '../../db/drizzle.module';
import { MonitoreoModule } from '../monitoreo/monitoreo.module';

@Module({
  imports: [DrizzleModule, MonitoreoModule],
  controllers: [CadenasCustodiaController],
  providers: [CadenasCustodiaService, CadenasCustodiaPdfService],
  exports: [CadenasCustodiaService, CadenasCustodiaPdfService],
})
export class CadenasCustodiaModule {}
