import {
  BadRequestException,
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { hash } from 'bcrypt';
import { eq, ne, and, or, ilike, isNotNull, sql } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';

import * as schema from '../../db/schema';
import { personal, roles, usuarios } from '../../db/schema/auth';
import { programas } from '../../db/schema/proyectos';
import { DB } from '../../db/tokens';
import { CambiarRolDto } from './dto/cambiar-rol.dto';
import { CreateUsuarioDto } from './dto/create-usuario.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { UpdateUsuarioDto } from './dto/update-usuario.dto';
import { ROL_FRONTEND_A_DB, rolDbAFrontend } from './usuarios.constants';

export interface UsuarioResponse {
  id: string;
  nombre: string;
  nombres: string;
  apellidos: string;
  email: string;
  rol: ReturnType<typeof rolDbAFrontend>;
  /** Ficha de planilla enlazada (`usuarios.personal_id`). Es lo que permite que
   *  el usuario aparezca en el equipo de un proyecto: `proyecto_personal`
   *  referencia a `personal`, no a `usuarios`. */
  personalId: string | null;
  personalNombre: string | null;
  personalDni: string | null;
}

/** Trabajador de planilla ofrecido en el selector del alta de usuario. */
export interface PersonalVinculable {
  id: string;
  dni: string;
  nombre: string;
  cargo: string | null;
  /** Ya enlazado a OTRA cuenta: se muestra deshabilitado en vez de ocultarlo,
   *  para que se entienda por qué no está disponible. */
  usuarioVinculado: string | null;
}

const BCRYPT_ROUNDS = 12;

/** Rol que obliga a tener ficha de planilla: es quien firma fichas en campo y
 *  debe poder asignarse al equipo de un proyecto desde Cronograma. */
const ROL_REQUIERE_PERSONAL = 'monitorista';

const MENSAJE_SIN_PERSONAL =
  'Un monitorista debe estar enlazado a un trabajador de planilla para poder asignarlo ' +
  'a un proyecto. Si no aparece en la lista, regístrelo primero en Personal → Ver personal → Importar Excel.';

function normalizarEmail(email: string): string {
  return email.trim().toLowerCase();
}

function nombrePersonal(p: { apellidos: string | null; nombres: string | null }): string {
  return [p.apellidos ?? '', p.nombres ?? ''].map((s) => s.trim()).filter(Boolean).join(', ');
}

@Injectable()
export class UsuariosService {
  constructor(
    @Inject(DB)
    private readonly db: PostgresJsDatabase<typeof schema>,
  ) {}

  /**
   * Lista usuarios; con `programaCodigo` (SM, CV…) filtra solo los del programa,
   * para que cada espacio del selector vea únicamente sus propios usuarios.
   */
  async listar(programaCodigo?: string): Promise<UsuarioResponse[]> {
    let programaId: string | undefined;
    if (programaCodigo) {
      const programa = await this._resolverPrograma(programaCodigo);
      programaId = programa.id;
    }

    const filas = await this.db
      .select(this._columnasUsuario())
      .from(usuarios)
      .innerJoin(roles, eq(usuarios.rolId, roles.id))
      .leftJoin(personal, eq(usuarios.personalId, personal.id))
      .where(programaId ? eq(usuarios.programaId, programaId) : undefined)
      .orderBy(usuarios.apellidos, usuarios.nombres);

    return filas.map(this._mapear);
  }

  /**
   * Trabajadores de planilla que se pueden enlazar a una cuenta. Se devuelven
   * también los ya enlazados a otra cuenta (marcados con `usuarioVinculado`)
   * para que quede claro por qué no están disponibles, en vez de que
   * "desaparezcan" del buscador sin explicación.
   */
  async listarPersonalVinculable(q?: string): Promise<PersonalVinculable[]> {
    const termino = q?.trim();
    const filtroTexto = termino
      ? or(
          ilike(personal.dni, `%${termino}%`),
          ilike(personal.nombres, `%${termino}%`),
          ilike(personal.apellidos, `%${termino}%`),
          ilike(sql`${personal.apellidos} || ' ' || ${personal.nombres}`, `%${termino}%`),
        )
      : undefined;

    const filas = await this.db
      .select({
        id: personal.id,
        dni: personal.dni,
        nombres: personal.nombres,
        apellidos: personal.apellidos,
        cargo: personal.cargo,
        usuarioNombres: usuarios.nombres,
        usuarioApellidos: usuarios.apellidos,
      })
      .from(personal)
      .leftJoin(usuarios, eq(usuarios.personalId, personal.id))
      .where(filtroTexto ? and(eq(personal.activo, true), filtroTexto) : eq(personal.activo, true))
      .orderBy(personal.apellidos, personal.nombres)
      .limit(50);

    return filas.map((f) => ({
      id: f.id,
      dni: f.dni,
      nombre: nombrePersonal(f),
      cargo: f.cargo,
      usuarioVinculado: f.usuarioNombres
        ? nombrePersonal({ apellidos: f.usuarioApellidos, nombres: f.usuarioNombres })
        : null,
    }));
  }

  async crear(dto: CreateUsuarioDto): Promise<UsuarioResponse> {
    const email = normalizarEmail(dto.email);
    await this._verificarEmailDisponible(email);

    const rolDb = ROL_FRONTEND_A_DB[dto.rol];
    const rolId = await this._resolverRolId(rolDb);
    const programa = await this._resolverPrograma(dto.programa ?? 'SM');

    // Antes del hash: bcrypt con 12 rondas es caro y no vale la pena pagarlo
    // para una petición que va a ser rechazada.
    if (rolDb === ROL_REQUIERE_PERSONAL && !dto.personalId) {
      throw new BadRequestException(MENSAJE_SIN_PERSONAL);
    }
    if (dto.personalId) await this._verificarPersonalVinculable(dto.personalId);

    const passwordHash = await hash(dto.contrasena, BCRYPT_ROUNDS);

    const [creado] = await this.db
      .insert(usuarios)
      .values({
        rolId,
        nombres: dto.nombres.trim(),
        apellidos: dto.apellidos.trim(),
        email,
        passwordHash,
        activo: true,
        programaId: programa.id,
        personalId: dto.personalId ?? null,
      })
      .returning({ id: usuarios.id });

    return this._obtenerPorId(creado.id);
  }

  async actualizar(id: string, dto: UpdateUsuarioDto): Promise<UsuarioResponse> {
    await this._verificarExiste(id);
    const email = normalizarEmail(dto.email);
    await this._verificarEmailDisponible(email, id);

    // `personalId` ausente = no se toca el enlace; null explícito = se desenlaza.
    const cambiaPersonal = dto.personalId !== undefined;
    if (cambiaPersonal) {
      if (dto.personalId) {
        await this._verificarPersonalVinculable(dto.personalId, id);
      } else if (await this._tieneRol(id, ROL_REQUIERE_PERSONAL)) {
        throw new BadRequestException(MENSAJE_SIN_PERSONAL);
      }
    }

    await this.db
      .update(usuarios)
      .set({
        nombres: dto.nombres.trim(),
        apellidos: dto.apellidos.trim(),
        email,
        ...(cambiaPersonal ? { personalId: dto.personalId ?? null } : {}),
        updatedAt: new Date().toISOString(),
      })
      .where(eq(usuarios.id, id));

    return this._obtenerPorId(id);
  }

  async resetearContrasena(id: string, dto: ResetPasswordDto): Promise<UsuarioResponse> {
    await this._verificarExiste(id);
    const passwordHash = await hash(dto.contrasena, BCRYPT_ROUNDS);

    await this.db
      .update(usuarios)
      .set({ passwordHash, updatedAt: new Date().toISOString() })
      .where(eq(usuarios.id, id));

    return this._obtenerPorId(id);
  }

  async eliminar(id: string): Promise<void> {
    await this._verificarExiste(id);
    await this.db.delete(usuarios).where(eq(usuarios.id, id));
  }

  async cambiarRol(id: string, dto: CambiarRolDto): Promise<UsuarioResponse> {
    await this._verificarExiste(id);
    const rolDb = ROL_FRONTEND_A_DB[dto.rol];
    const rolId = await this._resolverRolId(rolDb);

    // Promover a monitorista sin ficha de planilla reabriría el mismo hueco que
    // el alta ya cierra: cuenta que entra al sistema pero no puede asignarse a
    // ningún proyecto ni figurar en el equipo.
    if (rolDb === ROL_REQUIERE_PERSONAL) {
      const [fila] = await this.db
        .select({ personalId: usuarios.personalId })
        .from(usuarios)
        .where(eq(usuarios.id, id))
        .limit(1);
      if (!fila?.personalId) throw new BadRequestException(MENSAJE_SIN_PERSONAL);
    }

    await this.db
      .update(usuarios)
      .set({ rolId, updatedAt: new Date().toISOString() })
      .where(eq(usuarios.id, id));

    return this._obtenerPorId(id);
  }

  private _columnasUsuario() {
    return {
      id: usuarios.id,
      nombres: usuarios.nombres,
      apellidos: usuarios.apellidos,
      email: usuarios.email,
      rolNombre: roles.nombre,
      personalId: usuarios.personalId,
      personalNombres: personal.nombres,
      personalApellidos: personal.apellidos,
      personalDni: personal.dni,
    };
  }

  private async _obtenerPorId(id: string): Promise<UsuarioResponse> {
    const [fila] = await this.db
      .select(this._columnasUsuario())
      .from(usuarios)
      .innerJoin(roles, eq(usuarios.rolId, roles.id))
      .leftJoin(personal, eq(usuarios.personalId, personal.id))
      .where(eq(usuarios.id, id))
      .limit(1);

    if (!fila) throw new NotFoundException('Usuario no encontrado');
    return this._mapear(fila);
  }

  private async _tieneRol(usuarioId: string, rolNombre: string): Promise<boolean> {
    const [fila] = await this.db
      .select({ rolNombre: roles.nombre })
      .from(usuarios)
      .innerJoin(roles, eq(usuarios.rolId, roles.id))
      .where(eq(usuarios.id, usuarioId))
      .limit(1);
    return fila?.rolNombre === rolNombre;
  }

  /** La ficha debe existir, estar activa y no pertenecer ya a otra cuenta:
   *  dos usuarios apuntando al mismo trabajador harían ambiguo quién firma. */
  private async _verificarPersonalVinculable(
    personalId: string,
    excluirUsuarioId?: string,
  ): Promise<void> {
    const [ficha] = await this.db
      .select({ id: personal.id, activo: personal.activo })
      .from(personal)
      .where(eq(personal.id, personalId))
      .limit(1);
    if (!ficha) throw new NotFoundException('El trabajador de planilla seleccionado no existe.');
    if (!ficha.activo) {
      throw new BadRequestException('El trabajador de planilla seleccionado está inactivo.');
    }

    const condicion = excluirUsuarioId
      ? and(eq(usuarios.personalId, personalId), ne(usuarios.id, excluirUsuarioId))
      : eq(usuarios.personalId, personalId);
    const [ocupado] = await this.db
      .select({ nombres: usuarios.nombres, apellidos: usuarios.apellidos })
      .from(usuarios)
      .where(and(condicion, isNotNull(usuarios.personalId)))
      .limit(1);
    if (ocupado) {
      throw new ConflictException(
        `Ese trabajador ya está enlazado a la cuenta de ${nombrePersonal(ocupado)}.`,
      );
    }
  }

  private async _verificarExiste(id: string): Promise<void> {
    const [fila] = await this.db.select({ id: usuarios.id }).from(usuarios).where(eq(usuarios.id, id)).limit(1);
    if (!fila) throw new NotFoundException('Usuario no encontrado');
  }

  private async _verificarEmailDisponible(email: string, excluirId?: string): Promise<void> {
    const condicion = excluirId
      ? and(eq(usuarios.email, email), ne(usuarios.id, excluirId))
      : eq(usuarios.email, email);
    const [existente] = await this.db.select({ id: usuarios.id }).from(usuarios).where(condicion).limit(1);
    if (existente) throw new ConflictException(`Ya existe un usuario con el email ${email}.`);
  }

  private async _resolverPrograma(codigo: string): Promise<{ id: string }> {
    const [programa] = await this.db
      .select({ id: programas.id })
      .from(programas)
      .where(eq(programas.codigo, codigo.trim().toUpperCase()))
      .limit(1);
    if (!programa) throw new NotFoundException(`Programa con código ${codigo} no encontrado`);
    return programa;
  }

  private async _resolverRolId(rolNombre: string): Promise<string> {
    const [rol] = await this.db.select({ id: roles.id }).from(roles).where(eq(roles.nombre, rolNombre)).limit(1);
    if (!rol) throw new NotFoundException(`Rol ${rolNombre} no encontrado`);
    return rol.id;
  }

  private _mapear(fila: {
    id: string;
    nombres: string;
    apellidos: string;
    email: string;
    rolNombre: string;
    personalId: string | null;
    personalNombres: string | null;
    personalApellidos: string | null;
    personalDni: string | null;
  }): UsuarioResponse {
    const nombres = fila.nombres ?? '';
    const apellidos = fila.apellidos ?? '';
    return {
      id: fila.id,
      nombres,
      apellidos,
      nombre: [apellidos, nombres].filter(Boolean).join(', '),
      email: fila.email,
      rol: rolDbAFrontend(fila.rolNombre),
      personalId: fila.personalId,
      personalNombre: fila.personalId
        ? nombrePersonal({ apellidos: fila.personalApellidos, nombres: fila.personalNombres })
        : null,
      personalDni: fila.personalDni,
    };
  }
}
