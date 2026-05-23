import {
  CanActivate,
  ExecutionContext,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Request } from 'express';

/** HU-10 — valida API key del webhook RRHH */
@Injectable()
export class RrhhApiKeyGuard implements CanActivate {
  constructor(private readonly configService: ConfigService) {}

  canActivate(context: ExecutionContext): boolean {
    const expected = this.configService.get<string>('RRHH_SYNC_API_KEY');
    if (!expected) {
      throw new UnauthorizedException(
        'Webhook RRHH no configurado (RRHH_SYNC_API_KEY).',
      );
    }

    const req = context.switchToHttp().getRequest<Request>();
    const headerKey =
      (req.headers['x-api-key'] as string | undefined) ??
      (req.headers['x-rrhh-api-key'] as string | undefined);

    const auth = req.headers.authorization;
    const bearer =
      typeof auth === 'string' && auth.startsWith('Bearer ')
        ? auth.slice(7)
        : undefined;

    const provided = headerKey ?? bearer;
    if (!provided || provided !== expected) {
      throw new UnauthorizedException('API key de RRHH inválida.');
    }

    return true;
  }
}
