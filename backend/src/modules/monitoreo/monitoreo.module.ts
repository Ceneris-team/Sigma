import { Module, forwardRef } from '@nestjs/common';
import { MonitoreoController } from './monitoreo.controller';
import { MonitoreoService } from './monitoreo.service';
import { DrizzleModule } from '../../db/drizzle.module';
import { InformesModule } from '../informes/informes.module';
import { CadenasCustodiaModule } from '../cadenas-custodia/cadenas-custodia.module';
import { MonitoreoDosimetriaService } from './monitoreo-dosimetria.service';

@Module({
  imports: [DrizzleModule, forwardRef(() => InformesModule), forwardRef(() => CadenasCustodiaModule)],
  controllers: [MonitoreoController],
  providers: [MonitoreoService, MonitoreoDosimetriaService],
  exports: [MonitoreoService, MonitoreoDosimetriaService],
})
export class MonitoreoModule {}
