import { Module } from '@nestjs/common';
import { AusenciasController } from './ausencias.controller';
import { AusenciasService } from './ausencias.service';
import { AusenciasUrgenteService } from './ausencias-urgente.service';
import { ProyectosModule } from '../proyectos/proyectos.module';
import { PersonalModule } from '../personal/personal.module';
import { EmosSyncModule } from '../emos-sync/emos-sync.module';

@Module({
  imports: [ProyectosModule, PersonalModule, EmosSyncModule],
  controllers: [AusenciasController],
  providers: [AusenciasService, AusenciasUrgenteService],
  exports: [AusenciasService, AusenciasUrgenteService],
})
export class AusenciasModule {}
