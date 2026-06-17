import { Module } from '@nestjs/common';
import { DrizzleModule } from '../../db/drizzle.module';
import { ProyectosModule } from '../proyectos/proyectos.module';
import { ComercialController } from './comercial.controller';
import { ComercialService } from './comercial.service';

@Module({
  imports: [DrizzleModule, ProyectosModule],
  controllers: [ComercialController],
  providers: [ComercialService],
  exports: [ComercialService],
})
export class ComercialModule {}
