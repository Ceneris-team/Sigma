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
 * - Fichas de Campo (acceso completo, salvo las exclusiones de abajo)
 * - Reportes de Campo (solo consulta)
 * - Equipos → Ver Equipos / Ver Calibraciones (solo consulta: sin registrar
 *   equipos, sin cargar certificados, sin editar estado)
 * - Emergencias → solo "Ausencias urgentes" (consulta del panel). El registro
 *   de interrupción (crear/adjuntar respaldo) es exclusivo de Líder de
 *   Proyecto / Administrador y queda fuera del alcance de este rol.
 * - Informes técnicos → consulta de agentes y fichas (salvo exclusiones).
 * - Proyectos → solo consulta (selector de proyecto en Campo/Informes).
 * - Catálogos de opciones de fichas → acceso completo (consulta y gestión).
 * - Autenticación propia (login/me/logout)
 */
const RUTAS_PERMITIDAS_MONITORISTA: Array<{
  methods: string[] | '*';
  pattern: RegExp;
}> = [
  // HT-11: solo lectura. UploadDownloadService comprueba permiso vigente y
  // pertenencia de la entidad al programa activo; no habilita subidas.
  { methods: ['GET', 'HEAD'], pattern: /^\/uploads\// },
  { methods: '*', pattern: /^\/auth(\/|$)/ },
  {
    methods: ['GET'],
    pattern: /^\/notificaciones-organizacion\/mis-preferencias$/,
  },
  {
    methods: ['PUT'],
    pattern: /^\/notificaciones-organizacion\/mis-preferencias\/[^/]+$/,
  },
  { methods: ['POST', 'DELETE'], pattern: /^\/push-tokens$/ },
  { methods: '*', pattern: /^\/monitoreo(\/|$)/ },
  { methods: ['GET'], pattern: /^\/reportes-campo(\/|$)/ },
  { methods: ['GET'], pattern: /^\/equipos(\/|$)/ },
  { methods: ['PATCH'], pattern: /^\/equipos\/[^/]+\/estado$/ },
  { methods: ['DELETE'], pattern: /^\/equipos\/[^/]+$/ },
  { methods: ['GET'], pattern: /^\/proyectos(\/|$)/ },
  { methods: ['GET'], pattern: /^\/ausencias\/control-panel$/ },
  { methods: ['GET'], pattern: /^\/ausencias\/registro-reciente$/ },
  {
    methods: ['GET'],
    pattern: /^\/ausencias\/personal\/[^/]+\/historial-faltas$/,
  },
  { methods: '*', pattern: /^\/informes(\/|$)/ },
  // Personal simplificado del programa: listar, crear y asignar/desasignar.
  { methods: ['GET', 'POST', 'DELETE'], pattern: /^\/personal\/simple(\/|$)/ },
  // Listado SAP de referencia: buscar/validar superintendencia al armar una
  // cadena, y administrar el listado (importar/listar/editar/eliminar) desde
  // la pantalla de Personal del espacio, accesible a este rol.
  { methods: '*', pattern: /^\/personal\/sap(\/|$)/ },
  // Catálogos de opciones de fichas (marca/modelo, jornada, régimen, etc.):
  // el monitorista puede tanto leerlos (para llenar la ficha) como
  // administrarlos (alta/edición/baja de opciones).
  { methods: '*', pattern: /^\/catalogos(\/|$)/ },
  // Lo que pinta el shell de su espacio: marca (nombre, icono, color) y menú.
  // El servicio comprueba que el espacio sea el suyo.
  {
    methods: ['GET'],
    pattern: /^\/configuracion-espacio\/[^/]+\/(marca|navegacion)$/,
  },
];

/**
 * Excepciones dentro de los prefijos permitidos arriba: acciones de
 * aprobación/programación reservadas a Líder de Proyecto / Administrador.
 * Se evalúan antes que la whitelist, así que ganan siempre.
 *
 * DELETE /monitoreo/fichas/:id NO está aquí: el monitorista sí puede llegar
 * a la ruta, pero `MonitoreoService.eliminarFicha` exige que sea el dueño
 * (creadoPor) y que la ficha siga en borrador/observado antes de borrarla.
 */
const RUTAS_EXCLUIDAS_MONITORISTA: Array<{
  methods: string[] | '*';
  pattern: RegExp;
}> = [
  {
    methods: ['PATCH'],
    pattern: /^\/monitoreo\/fichas\/[^/]+\/aprobar-informe$/,
  },
  {
    methods: ['PATCH'],
    pattern: /^\/monitoreo\/fichas\/[^/]+\/quitar-aprobado-informe$/,
  },
  { methods: ['PATCH'], pattern: /^\/informes\/aprobar$/ },
  { methods: '*', pattern: /^\/informes\/proyecto\/[^/]+\/programados$/ },
];

function extraerToken(req: Request): string | null {
  const cookies: unknown = req.cookies;
  const fromCookie =
    cookies && typeof cookies === 'object'
      ? (cookies as Record<string, unknown>)[TOKEN_COOKIE]
      : null;
  if (typeof fromCookie === 'string' && fromCookie) return fromCookie;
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
    const coincide = (regla: { methods: string[] | '*'; pattern: RegExp }) =>
      regla.pattern.test(path) &&
      (regla.methods === '*' || regla.methods.includes(method));

    const excluido = RUTAS_EXCLUIDAS_MONITORISTA.some(coincide);
    const permitido = !excluido && RUTAS_PERMITIDAS_MONITORISTA.some(coincide);

    if (!permitido) {
      throw new ForbiddenException(
        'No tienes permisos para acceder a este módulo.',
      );
    }
    return true;
  }
}
