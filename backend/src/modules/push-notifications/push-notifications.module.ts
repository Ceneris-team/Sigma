import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { PushTokensController } from './push-tokens.controller';
import { PushNotificationService } from './push-notifications.service';
import { AusenciasTempranasCron } from './ausencias-tempranas.cron';
import { DrizzleModule } from '../../db/drizzle.module';

@Module({
  imports: [DrizzleModule, ScheduleModule.forRoot()],
  controllers: [PushTokensController],
  providers: [PushNotificationService, AusenciasTempranasCron],
  exports: [PushNotificationService, AusenciasTempranasCron],
})
export class PushNotificationsModule {}
