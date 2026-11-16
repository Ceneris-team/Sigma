import { Module } from '@nestjs/common';
import { DrizzleModule } from '../../db/drizzle.module';
import { PlantillasEntregablesController } from './plantillas-entregables.controller';
import { PlantillasEntregablesService } from './plantillas-entregables.service';
import { EntregablePdfService } from './entregable-pdf.service';
@Module({
  imports: [DrizzleModule],
  controllers: [PlantillasEntregablesController],
  providers: [PlantillasEntregablesService, EntregablePdfService],
  exports: [PlantillasEntregablesService, EntregablePdfService],
})
export class PlantillasEntregablesModule {}
