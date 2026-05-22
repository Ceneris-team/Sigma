import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { CenerisDbService } from './services/ceneris-db.service';
import { EmosSyncService } from './services/emos-sync.service';
import { EmosAlertService } from './services/emos-alert.service';
import { EmailService } from './services/email.service';
import { EmosSyncJob } from './jobs/emos-sync.job';
import { EmosSyncController } from './emos-sync.controller';

@Module({
  imports: [ScheduleModule.forRoot()],
  controllers: [EmosSyncController],
  providers: [CenerisDbService, EmosSyncService, EmosAlertService, EmailService, EmosSyncJob],
  exports: [EmosSyncService, CenerisDbService, EmailService],
})
export class EmosSyncModule {}
