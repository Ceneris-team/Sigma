import { Module, forwardRef } from '@nestjs/common';
import { MonitoreoController } from './monitoreo.controller';
import { MonitoreoService } from './monitoreo.service';
import { DrizzleModule } from '../../db/drizzle.module';
import { InformesModule } from '../informes/informes.module';

@Module({
  imports: [DrizzleModule, forwardRef(() => InformesModule)],
  controllers: [MonitoreoController],
  providers: [MonitoreoService],
  exports: [MonitoreoService],
})
export class MonitoreoModule {}
