import { Module } from '@nestjs/common';
import { DrizzleModule } from '../../db/drizzle.module';
import { ProgramasController } from './programas.controller';
import { ProgramasService } from './programas.service';

@Module({
  imports: [DrizzleModule],
  controllers: [ProgramasController],
  providers: [ProgramasService],
  exports: [ProgramasService],
})
export class ProgramasModule {}
