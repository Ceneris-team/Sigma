import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { hash } from 'bcrypt';
import { eq, ne, and } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';

import * as schema from '../../db/schema';
import { roles, usuarios } from '../../db/schema/auth';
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
}

const BCRYPT_ROUNDS = 12;

function normalizarEmail(email: string): string {
  return email.trim().toLowerCase();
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
      .select({
        id: usuarios.id,
        nombres: usuarios.nombres,
        apellidos: usuarios.apellidos,
        email: usuarios.email,
        rolNombre: roles.nombre,
      })
      .from(usuarios)
      .innerJoin(roles, eq(usuarios.rolId, roles.id))
      .where(programaId ? eq(usuarios.programaId, programaId) : undefined)
      .orderBy(usuarios.apellidos, usuarios.nombres);

    return filas.map(this._mapear);
  }

  async crear(dto: CreateUsuarioDto): Promise<UsuarioResponse> {
    const email = normalizarEmail(dto.email);
    await this._verificarEmailDisponible(email);

    const rolId = await this._resolverRolId(ROL_FRONTEND_A_DB[dto.rol]);
    const programa = await this._resolverPrograma(dto.programa ?? 'SM');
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
      })
      .returning({ id: usuarios.id });

    return this._obtenerPorId(creado.id);
  }

  async actualizar(id: string, dto: UpdateUsuarioDto): Promise<UsuarioResponse> {
    await this._verificarExiste(id);
    const email = normalizarEmail(dto.email);
    await this._verificarEmailDisponible(email, id);

    await this.db
      .update(usuarios)
      .set({
        nombres: dto.nombres.trim(),
        apellidos: dto.apellidos.trim(),
        email,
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
    const rolId = await this._resolverRolId(ROL_FRONTEND_A_DB[dto.rol]);

    await this.db
      .update(usuarios)
      .set({ rolId, updatedAt: new Date().toISOString() })
      .where(eq(usuarios.id, id));

    return this._obtenerPorId(id);
  }

  private async _obtenerPorId(id: string): Promise<UsuarioResponse> {
    const [fila] = await this.db
      .select({
        id: usuarios.id,
        nombres: usuarios.nombres,
        apellidos: usuarios.apellidos,
        email: usuarios.email,
        rolNombre: roles.nombre,
      })
      .from(usuarios)
      .innerJoin(roles, eq(usuarios.rolId, roles.id))
      .where(eq(usuarios.id, id))
      .limit(1);

    if (!fila) throw new NotFoundException('Usuario no encontrado');
    return this._mapear(fila);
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
    };
  }
}
