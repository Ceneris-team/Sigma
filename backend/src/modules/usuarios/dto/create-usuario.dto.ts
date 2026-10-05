import { IsEmail, IsIn, IsOptional, IsString, Length, Matches } from 'class-validator';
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

  /** Código del programa dueño del usuario. Por defecto, el de la petición. */
  @IsOptional()
  @IsString()
  @Length(1, 20)
  programa?: string;

  /**
   * DNI de la persona. Obligatorio para el rol monitorista: con él se resuelve
   * (o se crea) su ficha en `personal`, que es lo que permite asignarlo a un
   * proyecto — el equipo (`proyecto_personal`) referencia a `personal`, no a
   * `usuarios`.
   */
  @IsOptional()
  @IsString()
  @Matches(/^\d{7,15}$/, { message: 'El DNI debe ser numérico y tener entre 7 y 15 dígitos' })
  dni?: string;
}
