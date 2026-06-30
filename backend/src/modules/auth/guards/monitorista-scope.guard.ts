import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import type { Request } from 'express';
import { ExtractJwt } from 'passport-jwt';
import { TOKEN_COOKIE } from '../auth.controller';
import type { JwtPayload } from '../jwt-payload.interface';

const ROL_MONITORISTA = 'monitorista';

/**
 * Módulos a los que el rol Monitorista de Campo tiene acceso (mínimo privilegio):
 * - Fichas de Campo (acceso completo)
 * - Reportes de Campo (solo consulta)
 * - Equipos → Ver Equipos / Ver Calibraciones (solo consulta: sin registrar
 *   equipos, sin cargar certificados, sin editar estado)
 * - Emergencias → solo "Ausencias urgentes" (consulta del panel). El registro
 *   de interrupción (crear/adjuntar respaldo) es exclusivo de Líder de
 *   Proyecto / Administrador y queda fuera del alcance de este rol.
 * - Autenticación propia (login/me/logout)
 */
const RUTAS_PERMITIDAS_MONITORISTA: Array<{
  methods: string[] | '*';
  pattern: RegExp;
}> = [
  { methods: '*', pattern: /^\/auth(\/|$)/ },
  { methods: '*', pattern: /^\/monitoreo(\/|$)/ },
  { methods: ['GET'], pattern: /^\/reportes-campo(\/|$)/ },
  { methods: ['GET'], pattern: /^\/equipos(\/|$)/ },
  { methods: ['GET'], pattern: /^\/ausencias\/control-panel$/ },
  { methods: ['GET'], pattern: /^\/ausencias\/registro-reciente$/ },
  {
    methods: ['GET'],
    pattern: /^\/ausencias\/personal\/[^/]+\/historial-faltas$/,
  },
];

function extraerToken(req: Request): string | null {
  const fromCookie = (req as Request & { cookies?: Record<string, string> })
    .cookies?.[TOKEN_COOKIE];
  if (fromCookie) return fromCookie;
  return ExtractJwt.fromAuthHeaderAsBearerToken()(req);
}

/**
 * Guard global de alcance de rutas para el rol Monitorista de Campo.
 *
 * Aplica el principio de mínimo privilegio: si el token pertenece a un
 * usuario con rol "monitorista", solo permite continuar si la ruta
 * solicitada está en la whitelist. Para cualquier otro rol (o ausencia
 * de token válido) no interviene, dejando intacto el comportamiento
 * existente de cada endpoint.
 */
@Injectable()
export class MonitoristaScopeGuard implements CanActivate {
  constructor(
    private readonly jwtService: JwtService,
    private readonly configService: ConfigService,
  ) {}

  canActivate(context: ExecutionContext): boolean {
    const req = context.switchToHttp().getRequest<Request>();
    const token = extraerToken(req);
    if (!token) return true;

    let payload: JwtPayload;
    try {
      payload = this.jwtService.verify<JwtPayload>(token, {
        secret: this.configService.get<string>('JWT_SECRET'),
      });
    } catch {
      return true; // Token inválido/expirado: lo maneja JwtAuthGuard si la ruta lo requiere.
    }

    if (payload.rolNombre !== ROL_MONITORISTA) return true;

    const path = req.path;
    const method = req.method.toUpperCase();
    const permitido = RUTAS_PERMITIDAS_MONITORISTA.some(
      (regla) =>
        regla.pattern.test(path) &&
        (regla.methods === '*' || regla.methods.includes(method)),
    );

    if (!permitido) {
      throw new ForbiddenException(
        'No tienes permisos para acceder a este módulo.',
      );
    }
    return true;
  }
}
