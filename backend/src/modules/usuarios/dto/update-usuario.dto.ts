import { IsEmail, IsOptional, IsString, IsUUID, Length, ValidateIf } from 'class-validator';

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
   * Ficha de planilla enlazada. Omitir la clave deja el enlace como está;
   * enviarla en null lo quita (no permitido si el usuario es monitorista).
   */
  @IsOptional()
  @ValidateIf((_o, value) => value !== null)
  @IsUUID('4', { message: 'personalId debe ser un UUID válido' })
  personalId?: string | null;
}
