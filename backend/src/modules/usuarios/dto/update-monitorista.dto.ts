import {
  IsBoolean,
  IsEmail,
  IsOptional,
  IsString,
  Length,
  Matches,
  ValidateIf,
} from 'class-validator';

/**
 * Campos que la líder de campo puede corregir de un monitorista desde
 * "Administrar monitoristas". Es un subconjunto de `UpdateUsuarioDto` (cuenta)
 * más los datos de la ficha de `personal` que se muestran en el panel; nunca
 * toca rol ni contraseña — eso sigue siendo exclusivo de owner/administrador.
 */
export class UpdateMonitoristaDto {
  @IsString()
  @Length(1, 100)
  apellidos!: string;

  @IsString()
  @Length(1, 100)
  nombres!: string;

  @IsEmail()
  @Length(1, 150)
  email!: string;

  /** Omitir la clave deja el enlace con `personal` como está. Un monitorista no
   *  puede quedarse sin DNI (lo rechaza UsuariosService). */
  @IsOptional()
  @ValidateIf((_o, value) => value !== null && value !== '')
  @IsString()
  @Matches(/^\d{7,15}$/, {
    message: 'El DNI debe ser numérico y tener entre 7 y 15 dígitos',
  })
  dni?: string | null;

  /** Datos de la ficha de personal. Ausentes = no se tocan; vacíos = se limpian. */
  @IsOptional()
  @IsString()
  @Length(0, 100)
  cargo?: string | null;

  @IsOptional()
  @IsString()
  @Length(0, 150)
  areaNombre?: string | null;

  /** Cuenta habilitada para entrar a la plataforma. */
  @IsOptional()
  @IsBoolean()
  activo?: boolean;
}
