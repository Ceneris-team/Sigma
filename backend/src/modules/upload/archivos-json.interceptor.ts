import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { from, lastValueFrom } from 'rxjs';
import type { Request } from 'express';
import { AlmacenamientoService } from './almacenamiento.service';
import { archivosBase64 } from './cuotas';

@Injectable()
export class ArchivosJsonInterceptor implements NestInterceptor {
  constructor(private readonly seguridad: AlmacenamientoService) {}
  intercept(context: ExecutionContext, next: CallHandler) {
    const req = context.switchToHttp().getRequest<Request>();
    if (
      !req.is([
        'application/json',
        'application/x-www-form-urlencoded',
        'application/*+json',
      ]) ||
      ['GET', 'HEAD', 'OPTIONS'].includes(req.method)
    )
      return next.handle();
    const archivos = archivosBase64(req.body);
    if (!archivos.length) return next.handle();
    return from(
      this.seguridad.proteger(
        archivos,
        () => Promise.resolve(),
        () => lastValueFrom(next.handle()),
      ),
    );
  }
}
