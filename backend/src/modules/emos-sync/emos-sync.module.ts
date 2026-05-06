import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { CenerisDbService } from './services/ceneris-db.service';
import { EmosSyncService } from './services/emos-sync.service';
import { EmosAlertService } from './services/emos-alert.service';
import { EmosSyncJob } from './jobs/emos-sync.job';

@Module({
  imports: [ScheduleModule.forRoot()],
  providers: [CenerisDbService, EmosSyncService, EmosAlertService, EmosSyncJob],
  exports: [EmosSyncService, CenerisDbService],
})
export class EmosSyncModule {}
