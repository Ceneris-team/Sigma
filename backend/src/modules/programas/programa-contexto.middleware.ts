import { Injectable, NestMiddleware } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { NextFunction, Request, Response } from 'express';
import { ExtractJwt } from 'passport-jwt';

import {
  HEADER_PROGRAMA,
  REQUEST_PROGRAMA_KEY,
  programaContextoStorage,
  type ProgramaContexto,
} from '../../common/programa-contexto';
import { TOKEN_COOKIE } from '../auth/auth.controller';
import type { JwtPayload } from '../auth/jwt-payload.interface';
import { ProgramaContextoService } from './programa-contexto.service';

function extraerToken(req: Request): string | null {
  const fromCookie = (req as Request & { cookies?: Record<string, string> })
    .cookies?.[TOKEN_COOKIE];
  if (fromCookie) return fromCookie;
  return ExtractJwt.fromAuthHeaderAsBearerToken()(req);
}

/**
 * Middleware global que NUNCA bloquea: resuelve el contexto de programa de la
 * petición (ver `common/programa-contexto.ts`), lo deja en `req.programa`
 * (decorador @ProgramaActual) y lo publica en `programaContextoStorage` para
 * que los servicios lo lean con `programaActual()`. Corre también en rutas
 * @Public, que son la mayoría del backend.
 *
 * Prioridad: programa del JWT > header `X-Programa` > null (compartido).
 */
@Injectable()
export class ProgramaContextoMiddleware implements NestMiddleware {
  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
    private readonly contexto: ProgramaContextoService,
  ) {}

  async use(req: Request, _res: Response, next: NextFunction): Promise<void> {
    let ctx: ProgramaContexto | null = null;
    try {
      ctx = await this.resolver(req);
    } catch {
      ctx = null; // Sin BD o programa desconocido: comportamiento compartido.
    }
    (req as Request & Record<string, unknown>)[REQUEST_PROGRAMA_KEY] = ctx;
    programaContextoStorage.run(ctx, () => next());
  }

  private async resolver(req: Request): Promise<ProgramaContexto | null> {
    const token = extraerToken(req);
    if (token) {
      try {
        const payload = this.jwtService.verify<JwtPayload>(token, {
          secret: this.configService.get<string>('JWT_SECRET'),
        });
        if (payload.programaId) {
          const propio = await this.contexto.porProgramaId(payload.programaId);
          if (propio) return propio;
        }
      } catch {
        // Token inválido/expirado: lo rechaza JwtAuthGuard si la ruta lo exige.
      }
    }

    const header = req.headers[HEADER_PROGRAMA];
    const codigo = Array.isArray(header) ? header[0] : header;
    return this.contexto.porCodigoPrograma(codigo ?? null);
  }
}
