import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { and, desc, eq, isNull, ne, sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import {
  esOwner,
  exigirAdministrarPrograma,
  type Actor,
} from '../../common/acceso-programa';
import {
  codigoProgramaEfectivo,
  programaActual,
} from '../../common/programa-contexto';
import * as schema from '../../db/schema';
import { DB } from '../../db/tokens';
import { comoPlataforma, comoTenant } from '../../db/contexto-rls';
import { AuthCorreoService } from '../auth/auth-correo.service';
import { validarContrasena } from '../auth/recuperacion-contrasena';
import { generarTokenOpaco, hashToken } from '../auth/sesiones';
import {
  bloquearCupo,
  exigirCupo,
  type UsuariosTransaction,
} from './cupo-usuarios';
import { AceptarInvitacionDto } from './dto/aceptar-invitacion.dto';
import { EmitirInvitacionDto } from './dto/emitir-invitacion.dto';
import {
  ROL_FRONTEND_A_DB,
  ROL_FRONTEND_VALUES,
  rolDbAFrontend,
} from './usuarios.constants';
import { ROL_REQUIERE_PERSONAL, UsuariosService } from './usuarios.service';

const { invitacionesOrganizacion, organizaciones, programas, roles, usuarios } =
  schema;
type Database = PostgresJsDatabase<typeof schema>;
const invitaciones = invitacionesOrganizacion;
const MENSAJE_INVITACION_INVALIDA = 'El enlace de invitación ya no es válido.';
const ROLES_INVITABLES = new Set<string>(Object.values(ROL_FRONTEND_A_DB));

function tokenVigente(token: string) {
  return and(
    eq(invitacionesOrganizacion.tokenHash, hashToken(token)),
    isNull(invitacionesOrganizacion.consumidaEn),
    isNull(invitacionesOrganizacion.revocadaEn),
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

  private async resolverOrganizacion(
    programa: string | undefined,
    actor: Actor,
  ) {
    const destino = programa
      ? eq(programas.codigo, codigoProgramaEfectivo(programa))
      : actor.programaId || (esOwner(actor) && programaActual()?.id);
    if (!destino) {
      throw new BadRequestException(
        'Indica el programa o entra desde un espacio.',
      );
    }

    const [organizacion] = await this.db
      .select({
        id: organizaciones.id,
        nombre: organizaciones.nombre,
        estado: organizaciones.estado,
        suspendidaEn: organizaciones.suspendidaEn,
        programaActivo: programas.activo,
      })
      .from(programas)
      .innerJoin(organizaciones, eq(programas.tenantId, organizaciones.id))
      .where(typeof destino === 'string' ? eq(programas.id, destino) : destino)
      .limit(1);
    if (!organizacion)
      throw new NotFoundException('Organización no encontrada.');
    exigirAdministrarPrograma(actor, organizacion);
    return organizacion;
  }

  private exigirOrganizacionActiva(organizacion: {
    programaActivo: boolean;
    estado: string;
    suspendidaEn: string | null;
  }) {
    if (!organizacion.programaActivo || organizacion.estado === 'inactivo') {
      throw new BadRequestException(
        'La organización no admite invitaciones mientras esté inactiva.',
      );
    }
    // SS-44 (DEF-27): la suspensión vive en suspendida_en (0133), no en estado.
    if (organizacion.suspendidaEn) {
      throw new BadRequestException(
        'La organización no admite invitaciones mientras esté suspendida.',
      );
    }
  }

  async emitir(dto: EmitirInvitacionDto, actor: Actor) {
    const organizacion = await this.resolverOrganizacion(dto.programa, actor);
    this.exigirOrganizacionActiva(organizacion);
    if (!ROL_FRONTEND_VALUES.includes(dto.rol)) {
      throw new BadRequestException('Rol de invitación no válido.');
    }
    const [rol] = await this.db
      .select({ id: roles.id, etiqueta: roles.etiqueta })
      .from(roles)
      .where(
        and(
          eq(roles.nombre, ROL_FRONTEND_A_DB[dto.rol]),
          eq(roles.activo, true),
        ),
      )
      .limit(1);
    if (!rol) throw new BadRequestException('Rol de invitación no disponible.');

    const email = dto.email.trim().toLowerCase();
    return this.db.transaction(async (tx) => {
      const plan = await bloquearCupo(tx, organizacion.id);
      await this.exigirCorreoDisponible(tx, email);
      await exigirCupo(tx, organizacion.id, plan, { exigeLimite: true });
      const token = generarTokenOpaco();
      const tokenHash = hashToken(token);
      const [invitacion] = await tx
        .insert(invitaciones)
        .values({ tenantId: organizacion.id, email, rolId: rol.id, tokenHash })
        .onConflictDoUpdate({
          target: [invitaciones.tenantId, invitaciones.email],
          set: {
            rolId: rol.id,
            ...this.nuevaVigencia(tokenHash),
            revocadaEn: null,
          },
          setWhere: and(
            isNull(invitaciones.consumidaEn),
            sql`
            (${invitaciones.revocadaEn} IS NOT NULL OR ${invitaciones.expiraEn} <= clock_timestamp())
          `,
          ),
        })
        .returning({ id: invitaciones.id, expiraEn: invitaciones.expiraEn });
      if (!invitacion) {
        throw new ConflictException(
          'Ya existe una invitación para ese correo. Revisa su estado en el panel.',
        );
      }
      await this.enviarCorreo(email, organizacion.nombre, rol.etiqueta, token);
      return { ...invitacion, email, rol: dto.rol };
    });
  }

  async listar(programa: string | undefined, actor: Actor) {
    const organizacion = await this.resolverOrganizacion(programa, actor);
    const filas = await this.db
      .select({
        id: invitaciones.id,
        email: invitaciones.email,
        rol: roles.nombre,
        expiraEn: invitaciones.expiraEn,
        estado: sql<'aceptada' | 'revocada' | 'vencida' | 'pendiente'>`case
        when ${invitaciones.consumidaEn} is not null then 'aceptada'
        when ${invitaciones.revocadaEn} is not null then 'revocada'
        when ${invitaciones.expiraEn} <= clock_timestamp() then 'vencida'
        else 'pendiente' end`,
      })
      .from(invitaciones)
      .innerJoin(roles, eq(roles.id, invitaciones.rolId))
      .where(eq(invitaciones.tenantId, organizacion.id))
      .orderBy(desc(invitaciones.emitidaEn), desc(invitaciones.id));
    return filas.map((fila) => ({ ...fila, rol: rolDbAFrontend(fila.rol) }));
  }

  async reenviar(id: string, programa: string | undefined, actor: Actor) {
    const organizacion = await this.resolverOrganizacion(programa, actor);
    this.exigirOrganizacionActiva(organizacion);
    await this.db.transaction(async (tx) => {
      const plan = await bloquearCupo(tx, organizacion.id);
      const [fila] = await tx
        .select({
          email: invitaciones.email,
          rol: roles.nombre,
          rolEtiqueta: roles.etiqueta,
          rolActivo: roles.activo,
          consumidaEn: invitaciones.consumidaEn,
          revocadaEn: invitaciones.revocadaEn,
        })
        .from(invitaciones)
        .innerJoin(roles, eq(roles.id, invitaciones.rolId))
        .where(
          and(
            eq(invitaciones.id, id),
            eq(invitaciones.tenantId, organizacion.id),
          ),
        );
      if (!fila) throw new NotFoundException('Invitación no encontrada.');
      if (fila.consumidaEn || fila.revocadaEn) {
        throw new ConflictException(
          'Solo se pueden reenviar invitaciones pendientes o vencidas.',
        );
      }
      if (!fila.rolActivo || !ROLES_INVITABLES.has(fila.rol)) {
        throw new BadRequestException('Rol de invitación no disponible.');
      }
      await this.exigirCorreoDisponible(tx, fila.email);
      await exigirCupo(tx, organizacion.id, plan, {
        exigeLimite: true,
        excluirInvitacion: id,
      });
      const token = generarTokenOpaco();
      await tx
        .update(invitaciones)
        .set(this.nuevaVigencia(hashToken(token)))
        .where(
          and(
            eq(invitaciones.id, id),
            eq(invitaciones.tenantId, organizacion.id),
          ),
        );
      await this.enviarCorreo(
        fila.email,
        organizacion.nombre,
        fila.rolEtiqueta,
        token,
      );
    });
  }

  async revocar(id: string, programa: string | undefined, actor: Actor) {
    const organizacion = await this.resolverOrganizacion(programa, actor);
    await this.db.transaction(async (tx) => {
      await bloquearCupo(tx, organizacion.id);
      const [fila] = await tx
        .select({
          consumidaEn: invitaciones.consumidaEn,
          revocadaEn: invitaciones.revocadaEn,
        })
        .from(invitaciones)
        .where(
          and(
            eq(invitaciones.id, id),
            eq(invitaciones.tenantId, organizacion.id),
          ),
        );
      if (!fila) throw new NotFoundException('Invitación no encontrada.');
      if (fila.consumidaEn)
        throw new ConflictException('La invitación ya fue aceptada.');
      if (fila.revocadaEn) return;
      await tx
        .update(invitaciones)
        .set({ revocadaEn: sql`clock_timestamp()` })
        .where(
          and(
            eq(invitaciones.id, id),
            eq(invitaciones.tenantId, organizacion.id),
          ),
        );
    });
  }

  private nuevaVigencia(tokenHash: string) {
    return {
      tokenHash,
      emitidaEn: sql`statement_timestamp()`,
      expiraEn: sql`statement_timestamp() + interval '72 hours'`,
    };
  }

  private async exigirCorreoDisponible(tx: UsuariosTransaction, email: string) {
    const [usuario] = await tx
      .select({ id: usuarios.id })
      .from(usuarios)
      .where(sql`lower(${usuarios.email}) = ${email}`)
      .limit(1);
    if (usuario)
      throw new ConflictException(
        'Ese correo no está disponible para una invitación.',
      );
  }

  private async enviarCorreo(
    email: string,
    organizacion: string,
    rol: string,
    token: string,
  ) {
    try {
      await this.correo.enviarInvitacion({ email, organizacion, rol, token });
    } catch {
      // La transacción conserva el enlace anterior si falla el reenvío.
      throw new ServiceUnavailableException(
        'No se pudo enviar el correo de invitación. Intenta nuevamente.',
      );
    }
  }

  async consultar(token: string) {
    // SS-44: igual que aceptar(). Quien consulta no tiene sesión ni tenant y,
    // con RLS, la consulta sin contexto no veía ninguna invitación (siempre 400).
    const [porToken] = await comoPlataforma(
      'consultar invitación: ubicar el token',
      () =>
        this.db
          .select({ tenantId: invitaciones.tenantId })
          .from(invitaciones)
          .where(tokenVigente(token)),
    );
    if (!porToken) throw new BadRequestException(MENSAJE_INVITACION_INVALIDA);
    return comoTenant(porToken.tenantId, () => this.consultarEnTenant(token));
  }

  private async consultarEnTenant(token: string) {
    const [invitacion] = await this.db
      .select({
        organizacion: organizaciones.nombre,
        email: invitacionesOrganizacion.email,
        rol: roles.nombre,
      })
      .from(invitacionesOrganizacion)
      .innerJoin(
        organizaciones,
        eq(organizaciones.id, invitacionesOrganizacion.tenantId),
      )
      .innerJoin(programas, eq(programas.id, invitacionesOrganizacion.tenantId))
      .innerJoin(roles, eq(roles.id, invitacionesOrganizacion.rolId))
      .where(
        and(
          tokenVigente(token),
          ne(organizaciones.estado, 'inactivo'),
          // SS-44 (DEF-27): una organización suspendida no admite altas.
          isNull(organizaciones.suspendidaEn),
          eq(programas.activo, true),
          eq(roles.activo, true),
        ),
      )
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
    // HT-21: quien acepta no tiene sesión ni tenant. Solo el token se busca en
    // todas las organizaciones; el alta corre con el tenant de la invitación.
    const [porToken] = await comoPlataforma('aceptar invitación: ubicar el token', () =>
      this.db
        .select({ tenantId: invitaciones.tenantId })
        .from(invitaciones)
        .where(tokenVigente(dto.token)),
    );
    if (!porToken) throw new BadRequestException(MENSAJE_INVITACION_INVALIDA);
    await comoTenant(porToken.tenantId, () => this.aceptarEnTenant(dto));
  }

  private async aceptarEnTenant(dto: AceptarInvitacionDto): Promise<void> {
    await this.db.transaction(async (tx) => {
      const [candidata] = await tx
        .select({ tenantId: invitaciones.tenantId })
        .from(invitaciones)
        .where(tokenVigente(dto.token));
      if (!candidata)
        throw new BadRequestException(MENSAJE_INVITACION_INVALIDA);
      const plan = await bloquearCupo(tx, candidata.tenantId);
      const invitacion = await this.consumir(dto.token, tx);
      const motivo = validarContrasena(dto.contrasena, invitacion.email);
      if (motivo) throw new BadRequestException(motivo);

      const [destino] = await tx
        .select({ programaId: programas.id, rolDb: roles.nombre })
        .from(programas)
        .innerJoin(organizaciones, eq(organizaciones.id, programas.tenantId))
        .innerJoin(roles, eq(roles.id, invitacion.rolId))
        .where(
          and(
            eq(programas.id, invitacion.tenantId),
            ne(organizaciones.estado, 'inactivo'),
            // SS-44 (DEF-27): una organización suspendida no admite altas.
            isNull(organizaciones.suspendidaEn),
            eq(programas.activo, true),
            eq(roles.activo, true),
          ),
        )
        .limit(1);
      if (!destino || !ROLES_INVITABLES.has(destino.rolDb)) {
        throw new BadRequestException(MENSAJE_INVITACION_INVALIDA);
      }

      await this.exigirCorreoDisponible(tx, invitacion.email);
      await exigirCupo(tx, invitacion.tenantId, plan, { exigeLimite: true });

      await this.usuariosService.registrarCuenta(
        {
          ...destino,
          email: invitacion.email,
          rolId: invitacion.rolId,
          nombres: dto.nombres,
          apellidos: dto.apellidos,
          contrasena: dto.contrasena,
          dni: destino.rolDb === ROL_REQUIERE_PERSONAL ? dto.dni : undefined,
        },
        tx,
      );
    });
  }

  private async consumir(token: string, tx: UsuariosTransaction) {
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
