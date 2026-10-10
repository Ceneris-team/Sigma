import { Module } from '@nestjs/common';
import { ScheduleModule } from '@nestjs/schedule';
import { PushTokensController } from './push-tokens.controller';
import { PushNotificationService } from './push-notifications.service';
import { DrizzleModule } from '../../db/drizzle.module';

@Module({
  imports: [DrizzleModule, ScheduleModule.forRoot()],
  controllers: [PushTokensController],
  providers: [PushNotificationService],
  exports: [PushNotificationService],
})
export class PushNotificationsModule {}
