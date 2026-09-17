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
 * Excepción: el rol `owner` cambia de espacio desde el selector, así que para
 * él manda el header aunque su usuario tenga `programa_id` (el owner real
 * está adscrito a SM); sin header, cae a su programa propio.
 */
const ROL_OWNER = 'owner';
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
    const header = req.headers[HEADER_PROGRAMA];
    const codigo = Array.isArray(header) ? header[0] : header;
    const porHeader = () => this.contexto.porCodigoPrograma(codigo ?? null);

    const token = extraerToken(req);
    if (token) {
      try {
        const payload = this.jwtService.verify<JwtPayload>(token, {
          secret: this.configService.get<string>('JWT_SECRET'),
        });
        const esOwner = payload.rolNombre === ROL_OWNER;
        if (esOwner) {
          const elegido = await porHeader();
          if (elegido) return elegido;
        }
        if (payload.programaId) {
          const propio = await this.contexto.porProgramaId(payload.programaId);
          if (propio) return propio;
        }
      } catch {
        // Token inválido/expirado: lo rechaza JwtAuthGuard si la ruta lo exige.
      }
    }

    return porHeader();
  }
}
