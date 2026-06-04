import { Module } from '@nestjs/common';
import { HorasExtraController } from './horas-extra.controller';
import { HorasExtraService } from './horas-extra.service';
import { DrizzleModule } from '../../db/drizzle.module';
import { ProyectosModule } from '../proyectos/proyectos.module';
import { PersonalModule } from '../personal/personal.module';

@Module({
  imports: [DrizzleModule, ProyectosModule, PersonalModule],
  controllers: [HorasExtraController],
  providers: [HorasExtraService],
  exports: [HorasExtraService],
})
export class HorasExtraModule {}
