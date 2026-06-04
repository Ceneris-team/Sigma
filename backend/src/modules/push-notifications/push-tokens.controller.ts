import {
  Controller,
  Post,
  Delete,
  Param,
  Body,
  Request,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { PushNotificationService } from './push-notifications.service';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

@UseGuards(JwtAuthGuard)
@Controller('push-tokens')
export class PushTokensController {
  constructor(private readonly service: PushNotificationService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  registrar(
    @Body() body: { token: string; plataforma?: 'fcm' | 'apns' | 'web'; dispositivo?: string },
    @Request() req: any,
  ) {
    const usuarioId = req.user?.sub;
    return this.service.registrarToken(usuarioId, body.token, body.plataforma ?? 'fcm', body.dispositivo);
  }

  @Delete()
  @HttpCode(HttpStatus.OK)
  eliminar(@Body() body: { token: string }, @Request() req: any) {
    const usuarioId = req.user?.sub;
    return this.service.eliminarToken(usuarioId, body.token);
  }
}
