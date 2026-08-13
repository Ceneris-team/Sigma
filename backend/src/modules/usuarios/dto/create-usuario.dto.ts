import { IsEmail, IsIn, IsOptional, IsString, IsUUID, Length } from 'class-validator';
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

  /**
   * Ficha de planilla (`personal.id`) a la que se enlaza la cuenta.
   * Obligatorio para el rol monitorista: sin ella no se le puede asignar a un
   * proyecto, porque el equipo (`proyecto_personal`) referencia a `personal`.
   */
  @IsOptional()
  @IsUUID('4', { message: 'personalId debe ser un UUID válido' })
  personalId?: string;
}
