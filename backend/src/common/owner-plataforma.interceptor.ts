/**
 * HT-21 (SIG-259): el owner administra TODOS los espacios (selector, alta de
 * programas y demos, configuración de cualquier espacio). En los controladores
 * que llevan este interceptor, si quien llama es owner, el handler corre con
 * el rol de plataforma; cualquier otro rol sigue limitado a su tenant por RLS.
 *
 * Corre después de los guards: `req.user` ya es el JWT validado. No se usa
 * para nada que no sea administración de espacios.
 */
import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from '@nestjs/common';
import { Observable, from, lastValueFrom } from 'rxjs';
import { esOwner } from './acceso-programa';
import { comoPlataforma } from '../db/contexto-rls';
import type { JwtPayload } from '../modules/auth/jwt-payload.interface';

@Injectable()
export class OwnerPlataformaInterceptor implements NestInterceptor {
  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const req = context.switchToHttp().getRequest<{ user?: JwtPayload }>();
    if (!esOwner(req.user)) return next.handle();
    return from(
      comoPlataforma('owner: administración de espacios', () =>
        lastValueFrom(next.handle(), { defaultValue: undefined }),
      ),
    );
  }
}
