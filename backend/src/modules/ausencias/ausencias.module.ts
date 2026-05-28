import { Module } from '@nestjs/common';
import { AusenciasController } from './ausencias.controller';
import { AusenciasService } from './ausencias.service';
import { AusenciasUrgenteService } from './ausencias-urgente.service';
import { AusenciasSyncService } from './ausencias-sync.service'; // HU-10
import { AusenciasHu10PanelService } from './ausencias-hu10-panel.service'; // HU-10
import { RrhhApiKeyGuard } from './guards/rrhh-api-key.guard'; // HU-10
import { ProyectosModule } from '../proyectos/proyectos.module';
import { PersonalModule } from '../personal/personal.module';
import { EmosSyncModule } from '../emos-sync/emos-sync.module';

@Module({
  imports: [ProyectosModule, PersonalModule, EmosSyncModule],
  controllers: [AusenciasController],
  providers: [
    AusenciasService,
    AusenciasUrgenteService,
    AusenciasSyncService, // HU-10
    AusenciasHu10PanelService, // HU-10
    RrhhApiKeyGuard, // HU-10
  ],
  exports: [
    AusenciasService,
    AusenciasUrgenteService,
    AusenciasSyncService, // HU-10
    AusenciasHu10PanelService, // HU-10
  ],
})
export class AusenciasModule {}
