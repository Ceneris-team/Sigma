import {
  ConflictException,
  Inject,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { eq, ne, and } from 'drizzle-orm';
import { PostgresJsDatabase } from 'drizzle-orm/postgres-js';

import * as schema from '../../db/schema';
import { programas } from '../../db/schema/proyectos';
import { usuarios } from '../../db/schema/auth';
import { DB } from '../../db/tokens';
import { UpdateProgramaDto } from './dto/update-programa.dto';

export interface ProgramaResponse {
  id: string;
  nombre: string;
  codigo: string;
  ubicacion: string | null;
  responsable: {
    nombres: string;
    apellidos: string;
    email: string;
  } | null;
}

@Injectable()
export class ProgramasService {
  constructor(
    @Inject(DB)
    private readonly db: PostgresJsDatabase<typeof schema>,
  ) {}

  async obtenerPorCodigo(codigo: string): Promise<ProgramaResponse> {
    const [resultado] = await this.db
      .select({
        id: programas.id,
        nombre: programas.nombre,
        codigo: programas.codigo,
        ubicacion: programas.ubicacion,
        responsableNombres: usuarios.nombres,
        responsableApellidos: usuarios.apellidos,
        responsableEmail: usuarios.email,
      })
      .from(programas)
      .leftJoin(usuarios, eq(programas.responsableUsuarioId, usuarios.id))
      .where(eq(programas.codigo, codigo.toUpperCase()))
      .limit(1);

    if (!resultado) {
      throw new NotFoundException(`Programa con código ${codigo} no encontrado.`);
    }

    return this._mapear(resultado);
  }

  async actualizar(
    codigo: string,
    dto: UpdateProgramaDto,
  ): Promise<ProgramaResponse> {
    const [programa] = await this.db
      .select()
      .from(programas)
      .where(eq(programas.codigo, codigo.toUpperCase()))
      .limit(1);

    if (!programa) {
      throw new NotFoundException(`Programa con código ${codigo} no encontrado.`);
    }

    if (dto.codigo && dto.codigo.toUpperCase() !== programa.codigo) {
      const nuevoCodigo = dto.codigo.toUpperCase();
      const [existente] = await this.db
        .select({ id: programas.id })
        .from(programas)
        .where(and(eq(programas.codigo, nuevoCodigo), ne(programas.id, programa.id)))
        .limit(1);

      if (existente) {
        throw new ConflictException(`Ya existe un programa con el código ${nuevoCodigo}.`);
      }
    }

    await this.db
      .update(programas)
      .set({
        nombre: dto.nombre ?? programa.nombre,
        codigo: dto.codigo ? dto.codigo.toUpperCase() : programa.codigo,
        updatedAt: new Date().toISOString(),
      })
      .where(eq(programas.id, programa.id));

    return this.obtenerPorCodigo(dto.codigo ? dto.codigo.toUpperCase() : programa.codigo);
  }

  private _mapear(row: {
    id: string;
    nombre: string;
    codigo: string;
    ubicacion: string | null;
    responsableNombres: string | null;
    responsableApellidos: string | null;
    responsableEmail: string | null;
  }): ProgramaResponse {
    return {
      id: row.id,
      nombre: row.nombre,
      codigo: row.codigo,
      ubicacion: row.ubicacion,
      responsable: row.responsableEmail
        ? {
            nombres: row.responsableNombres ?? '',
            apellidos: row.responsableApellidos ?? '',
            email: row.responsableEmail,
          }
        : null,
    };
  }
}
