import { IsBoolean, IsEmail, IsOptional, IsString, Length, Matches, ValidateIf } from 'class-validator';

export class UpdateUsuarioDto {
  @IsString()
  @Length(1, 100)
  apellidos!: string;

  @IsString()
  @Length(1, 100)
  nombres!: string;

  @IsEmail()
  @Length(1, 150)
  email!: string;

  /**
   * DNI de la persona, con el que se resuelve su ficha en `personal`. Omitir la
   * clave deja el enlace como está; enviarla vacía o en null lo quita (no
   * permitido si el usuario es monitorista).
   */
  @IsOptional()
  @ValidateIf((_o, value) => value !== null && value !== '')
  @IsString()
  @Matches(/^\d{7,15}$/, { message: 'El DNI debe ser numérico y tener entre 7 y 15 dígitos' })
  dni?: string | null;

  @IsOptional()
  @IsBoolean()
  activo?: boolean;
}
