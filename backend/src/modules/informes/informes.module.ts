import { Module } from '@nestjs/common';
import { InformesController } from './informes.controller';
import { InformesService } from './informes.service';
import { PdfGeneratorService } from './services/pdf-generator.service';
import { DrizzleModule } from '../../db/drizzle.module';

@Module({
  imports: [DrizzleModule],
  controllers: [InformesController],
  providers: [InformesService, PdfGeneratorService],
  exports: [InformesService],
})
export class InformesModule {}
