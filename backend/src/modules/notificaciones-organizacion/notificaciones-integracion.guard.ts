import { createHash, timingSafeEqual } from 'node:crypto';
import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Reflector } from '@nestjs/core';

export const ClaveNotificaciones = Reflector.createDecorator<
  'NOTIFICACIONES_EMO_SECRET' | 'NOTIFICACIONES_REBOTE_SECRET'
>();

@Injectable()
export class IntegracionNotificacionesGuard implements CanActivate {
  constructor(
    private readonly config: ConfigService,
    private readonly reflector: Reflector,
  ) {}

  canActivate(contexto: ExecutionContext) {
    const nombre = this.reflector.get(
      ClaveNotificaciones,
      contexto.getHandler(),
    );
    const clave = nombre && this.config.get<string>(nombre);
    const authorization = contexto
      .switchToHttp()
      .getRequest<{ headers: { authorization?: string } }>()
      .headers.authorization;
    if (!clave || clave.length < 32 || !authorization?.startsWith('Bearer ')) {
      throw new UnauthorizedException();
    }
    const huella = (valor: string) =>
      createHash('sha256').update(valor).digest();
    if (!timingSafeEqual(huella(clave), huella(authorization.slice(7))))
      throw new UnauthorizedException();
    return true;
  }
}
