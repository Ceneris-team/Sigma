import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { and, eq, isNull, ne, sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import { esOwner, exigirAdministrarPrograma, type Actor } from '../../common/acceso-programa';
import { codigoProgramaEfectivo, programaActual } from '../../common/programa-contexto';
import * as schema from '../../db/schema';
import { DB } from '../../db/tokens';
import { AuthCorreoService } from '../auth/auth-correo.service';
import { validarContrasena } from '../auth/recuperacion-contrasena';
import { generarTokenOpaco, hashToken } from '../auth/sesiones';
import { AceptarInvitacionDto } from './dto/aceptar-invitacion.dto';
import { EmitirInvitacionDto } from './dto/emitir-invitacion.dto';
import { ROL_FRONTEND_A_DB, ROL_FRONTEND_VALUES } from './usuarios.constants';
import { ROL_REQUIERE_PERSONAL, UsuariosService } from './usuarios.service';

const { invitacionesOrganizacion, organizaciones, programas, roles, usuarios } = schema;
type Database = PostgresJsDatabase<typeof schema>;
type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0];
const MENSAJE_INVITACION_INVALIDA = 'El enlace de invitación ya no es válido.';
const ROLES_INVITABLES = new Set<string>(Object.values(ROL_FRONTEND_A_DB));

function tokenVigente(token: string) {
  return and(
    eq(invitacionesOrganizacion.tokenHash, hashToken(token)),
    isNull(invitacionesOrganizacion.consumidaEn),
    sql`${invitacionesOrganizacion.expiraEn} > clock_timestamp()`,
  );
}

@Injectable()
export class InvitacionesService {
  constructor(
    @Inject(DB) private readonly db: Database,
    private readonly correo: AuthCorreoService,
    private readonly usuariosService: UsuariosService,
  ) {}

  async emitir(dto: EmitirInvitacionDto, actor: Actor) {
    const destino = dto.programa
      ? eq(programas.codigo, codigoProgramaEfectivo(dto.programa))
      : actor.programaId || (esOwner(actor) && programaActual()?.id);
    if (!destino) {
      throw new BadRequestException('Indica el programa o entra desde un espacio.');
    }

    const [organizacion] = await this.db
      .select({
        id: organizaciones.id,
        nombre: organizaciones.nombre,
        estado: organizaciones.estado,
        programaActivo: programas.activo,
      })
      .from(programas)
      .innerJoin(organizaciones, eq(programas.tenantId, organizaciones.id))
      .where(typeof destino === 'string' ? eq(programas.id, destino) : destino)
      .limit(1);
    if (!organizacion) throw new NotFoundException('Organización no encontrada.');
    exigirAdministrarPrograma(actor, organizacion);
    if (!organizacion.programaActivo || organizacion.estado === 'inactivo') {
      throw new BadRequestException('La organización no admite invitaciones mientras esté inactiva.');
    }

    if (!ROL_FRONTEND_VALUES.includes(dto.rol)) {
      throw new BadRequestException('Rol de invitación no válido.');
    }
    const [rol] = await this.db
      .select({ id: roles.id })
      .from(roles)
      .where(and(eq(roles.nombre, ROL_FRONTEND_A_DB[dto.rol]), eq(roles.activo, true)))
      .limit(1);
    if (!rol) throw new BadRequestException('Rol de invitación no disponible.');

    const email = dto.email.trim().toLowerCase();
    const [usuario] = await this.db
      .select({ id: usuarios.id })
      .from(usuarios)
      .where(sql`lower(${usuarios.email}) = ${email}`)
      .limit(1);
    if (usuario) throw new ConflictException('Ese correo no está disponible para una invitación.');

    const token = generarTokenOpaco();
    const tokenHash = hashToken(token);
    const [invitacion] = await this.db
      .insert(invitacionesOrganizacion)
      .values({ tenantId: organizacion.id, email, rolId: rol.id, tokenHash })
      .onConflictDoUpdate({
        target: [invitacionesOrganizacion.tenantId, invitacionesOrganizacion.email],
        set: {
          rolId: rol.id,
          tokenHash,
          emitidaEn: sql`statement_timestamp()`,
          expiraEn: sql`statement_timestamp() + interval '72 hours'`,
          consumidaEn: null,
        },
        setWhere: sql`${invitacionesOrganizacion.expiraEn} <= clock_timestamp()`,
      })
      .returning({
        id: invitacionesOrganizacion.id,
        expiraEn: invitacionesOrganizacion.expiraEn,
      });
    if (!invitacion) {
      throw new ConflictException('Ya existe una invitación vigente para ese correo.');
    }

    try {
      await this.correo.enviarInvitacion({ email, organizacion: organizacion.nombre, token });
    } catch {
      // Si falló el envío, se puede reintentar. Solo se retira esta emisión.
      await this.db.delete(invitacionesOrganizacion).where(
        and(
          eq(invitacionesOrganizacion.id, invitacion.id),
          eq(invitacionesOrganizacion.tokenHash, tokenHash),
          isNull(invitacionesOrganizacion.consumidaEn),
        ),
      );
      throw new ServiceUnavailableException('No se pudo enviar el correo de invitación. Intenta nuevamente.');
    }

    return { ...invitacion, email, rol: dto.rol };
  }

  async consultar(token: string) {
    const [invitacion] = await this.db
      .select({
        organizacion: organizaciones.nombre,
        email: invitacionesOrganizacion.email,
        rol: roles.nombre,
      })
      .from(invitacionesOrganizacion)
      .innerJoin(organizaciones, eq(organizaciones.id, invitacionesOrganizacion.tenantId))
      .innerJoin(programas, eq(programas.id, invitacionesOrganizacion.tenantId))
      .innerJoin(roles, eq(roles.id, invitacionesOrganizacion.rolId))
      .where(and(
        tokenVigente(token),
        ne(organizaciones.estado, 'inactivo'),
        eq(programas.activo, true),
        eq(roles.activo, true),
      ))
      .limit(1);
    if (!invitacion || !ROLES_INVITABLES.has(invitacion.rol)) {
      throw new BadRequestException(MENSAJE_INVITACION_INVALIDA);
    }
    return {
      organizacion: invitacion.organizacion,
      email: invitacion.email,
      requiereDni: invitacion.rol === ROL_REQUIERE_PERSONAL,
    };
  }

  async aceptar(dto: AceptarInvitacionDto): Promise<void> {
    await this.db.transaction(async (tx) => {
      const invitacion = await this.consumir(dto.token, tx);
      const motivo = validarContrasena(dto.contrasena, invitacion.email);
      if (motivo) throw new BadRequestException(motivo);

      const [destino] = await tx
        .select({ programaId: programas.id, rolDb: roles.nombre })
        .from(programas)
        .innerJoin(organizaciones, eq(organizaciones.id, programas.tenantId))
        .innerJoin(roles, eq(roles.id, invitacion.rolId))
        .where(and(
          eq(programas.id, invitacion.tenantId),
          ne(organizaciones.estado, 'inactivo'),
          eq(programas.activo, true),
          eq(roles.activo, true),
        ))
        .limit(1);
      if (!destino || !ROLES_INVITABLES.has(destino.rolDb)) {
        throw new BadRequestException(MENSAJE_INVITACION_INVALIDA);
      }

      const [cuenta] = await tx
        .select({ id: usuarios.id })
        .from(usuarios)
        .where(sql`lower(${usuarios.email}) = ${invitacion.email}`)
        .limit(1);
      if (cuenta) throw new ConflictException('El correo de la invitación ya está asociado a una cuenta.');

      await this.usuariosService.registrarCuenta({
        ...destino,
        email: invitacion.email,
        rolId: invitacion.rolId,
        nombres: dto.nombres,
        apellidos: dto.apellidos,
        contrasena: dto.contrasena,
        dni: destino.rolDb === ROL_REQUIERE_PERSONAL ? dto.dni : undefined,
      }, tx);
    });
  }

  private async consumir(token: string, tx: Transaction) {
    const [invitacion] = await tx
      .update(invitacionesOrganizacion)
      .set({ consumidaEn: sql`clock_timestamp()` })
      .where(tokenVigente(token))
      .returning({
        id: invitacionesOrganizacion.id,
        tenantId: invitacionesOrganizacion.tenantId,
        email: invitacionesOrganizacion.email,
        rolId: invitacionesOrganizacion.rolId,
      });
    if (!invitacion) {
      throw new BadRequestException(MENSAJE_INVITACION_INVALIDA);
    }
    return invitacion;
  }
}
