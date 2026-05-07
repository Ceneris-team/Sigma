import { Module } from '@nestjs/common';
import { SedesMinérasController } from './sedes-mineras.controller';
import { SedesMinérasService } from './sedes-mineras.service';

@Module({
  controllers: [SedesMinérasController],
  providers: [SedesMinérasService],
  exports: [SedesMinérasService],
})
export class SedesMinérasModule {}