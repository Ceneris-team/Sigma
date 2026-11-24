import { Module } from '@nestjs/common';
import { PushNotificationsModule } from '../push-notifications/push-notifications.module';
import { CanalesNotificacionService } from './canales-notificacion.service';
import { NotificacionesOrganizacionController } from './notificaciones.controller';
import { IntegracionNotificacionesGuard } from './notificaciones-integracion.guard';
import { NotificacionesOrganizacionService } from './notificaciones.service';

@Module({
  imports: [PushNotificationsModule],
  controllers: [NotificacionesOrganizacionController],
  providers: [
    CanalesNotificacionService,
    NotificacionesOrganizacionService,
    IntegracionNotificacionesGuard,
  ],
})
export class NotificacionesOrganizacionModule {}
