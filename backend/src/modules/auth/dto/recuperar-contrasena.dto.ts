import { IsEmail, IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class RecuperarContrasenaDto {
  @IsEmail({}, { message: 'El correo no tiene un formato válido.' })
  @IsNotEmpty({ message: 'El correo es obligatorio.' })
  @MaxLength(150)
  email: string;
}

/**
 * La política de contraseña (largo, letras y números, distinta del correo) se
 * aplica en el servicio con `validarContrasena`, que necesita el correo de la
 * cuenta. Aquí solo se descarta lo que no es texto o es absurdamente largo.
 */
export class RestablecerContrasenaDto {
  @IsString()
  @IsNotEmpty({ message: 'Falta el token del enlace.' })
  @MaxLength(200)
  token: string;

  @IsString()
  @IsNotEmpty({ message: 'La contraseña es obligatoria.' })
  @MaxLength(200)
  password: string;
}
