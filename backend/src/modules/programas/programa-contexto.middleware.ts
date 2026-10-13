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
 * que los servicios lo lean con `programaActual()`. Corre antes que los guards,
 * también en las dos rutas que siguen siendo públicas (login y el sync de RRHH).
 *
 * Prioridad: programa del JWT > null. El header `X-Programa` solo lo mira el
 * rol `owner`, que cambia de espacio desde el selector: para él manda el
 * header aunque su usuario tenga `programa_id` (el owner real está adscrito a
 * otro programa); sin header, cae a su programa propio.
 *
 * Un usuario con sesión que no es owner y no tiene programa propio (o cuyo
 * programa ya no existe) resuelve `null`: el header no le sirve para apuntar a
 * otro programa. Con TENANCY_ESTRICTA eso es no ver nada, que es lo correcto;
 * sin la bandera es el contexto compartido de siempre.
 *
 * SIN JWT VÁLIDO EL HEADER SE IGNORA POR COMPLETO. Antes no: una petición sin
 * sesión podía elegir de qué cliente leer mandando `X-Programa` a mano, y
 * mientras hubo 150 endpoints públicos eso era un selector de tenant abierto.
 * Ahora una petición sin sesión (o con token caducado o falsificado) resuelve
 * `null`, el mismo contexto compartido que tenía antes de que existieran los
 * demos, y las rutas que exigen sesión mueren después en el `JwtAuthGuard`.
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

    // Sin cookie ni Bearer no hay nada que verificar: el header no basta para
    // elegir un espacio. Devolver null y no mirarlo siquiera.
    const token = extraerToken(req);
    if (!token) return null;

    let payload: JwtPayload;
    try {
      payload = this.jwtService.verify<JwtPayload>(token, {
        secret: this.configService.get<string>('JWT_SECRET'),
      });
    } catch {
      // Token inválido o expirado: se trata igual que no traer ninguno. La
      // petición la rechaza después JwtAuthGuard si la ruta exige sesión.
      return null;
    }

    if (payload.rolNombre === ROL_OWNER) {
      // El owner sí cambia de espacio desde el selector, y su token lo acredita.
      const elegido = await porHeader();
      if (elegido) return elegido;
    }
    if (payload.programaId) {
      const propio = await this.contexto.porProgramaId(payload.programaId);
      if (propio) return propio;
    }

    // Sesión válida sin programa propio y sin ser owner: el header no elige
    // espacio. Antes se respetaba y era la última puerta para leer otro
    // programa (un demo, por ejemplo) con solo tener sesión.
    return null;
  }
}
