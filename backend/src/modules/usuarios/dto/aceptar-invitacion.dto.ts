import { IsOptional, IsString, Matches, MaxLength } from 'class-validator';

export class TokenInvitacionDto {
  @IsString()
  @Matches(/^[A-Za-z0-9_-]{43}$/, {
    message: 'El enlace de invitación no es válido.',
  })
  token!: string;
}

export class AceptarInvitacionDto extends TokenInvitacionDto {
  @IsString()
  @Matches(/\S/, { message: 'Ingresa tus nombres.' })
  @MaxLength(100)
  nombres!: string;

  @IsString()
  @Matches(/\S/, { message: 'Ingresa tus apellidos.' })
  @MaxLength(100)
  apellidos!: string;

  @IsString()
  @MaxLength(72)
  contrasena!: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{7,15}$/, { message: 'El DNI debe tener entre 7 y 15 dígitos.' })
  dni?: string;
}
