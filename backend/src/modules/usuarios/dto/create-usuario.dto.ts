import { IsEmail, IsIn, IsString, Length } from 'class-validator';
import { ROL_FRONTEND_VALUES } from '../usuarios.constants';
import type { RolFrontend } from '../usuarios.constants';

export class CreateUsuarioDto {
  @IsString()
  @Length(1, 150)
  nombre!: string;

  @IsEmail()
  @Length(1, 150)
  email!: string;

  @IsString()
  @Length(8, 100)
  contrasena!: string;

  @IsIn(ROL_FRONTEND_VALUES)
  rol!: RolFrontend;
}
