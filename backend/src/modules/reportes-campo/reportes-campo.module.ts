import { Module } from '@nestjs/common';
import { DrizzleModule } from '../../db/drizzle.module';
import { ReportesCampoController } from './reportes-campo.controller';
import { ReportesCampoService } from './reportes-campo.service';

@Module({
  imports: [DrizzleModule],
  controllers: [ReportesCampoController],
  providers: [ReportesCampoService],
  exports: [ReportesCampoService],
})
export class ReportesCampoModule {}
