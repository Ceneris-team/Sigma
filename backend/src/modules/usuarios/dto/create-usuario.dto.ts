import { IsEmail, IsIn, IsOptional, IsString, Length } from 'class-validator';
import { ROL_FRONTEND_VALUES } from '../usuarios.constants';
import type { RolFrontend } from '../usuarios.constants';

export class CreateUsuarioDto {
  @IsString()
  @Length(1, 100)
  apellidos!: string;

  @IsString()
  @Length(1, 100)
  nombres!: string;

  @IsEmail()
  @Length(1, 150)
  email!: string;

  @IsString()
  @Length(8, 100)
  contrasena!: string;

  @IsIn(ROL_FRONTEND_VALUES)
  rol!: RolFrontend;

  /** Código del programa dueño del usuario (SM, CV…). Por defecto SM. */
  @IsOptional()
  @IsString()
  @Length(1, 20)
  programa?: string;
}
