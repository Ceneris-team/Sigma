import {
  IsEmail,
  IsOptional,
  IsString,
  Length,
  Matches,
} from 'class-validator';

/**
 * Alta de un monitorista de campo desde "Administrar monitoristas".
 *
 * A diferencia de `CreateUsuarioDto` no lleva `rol`: el panel siempre crea
 * cuentas con rol Monitorista de campo, y eso lo fija el servicio. Así la líder
 * de campo puede sumar gente a su equipo sin que el endpoint sirva de atajo
 * para crear un administrador. Tampoco lleva `cargo`: la ficha de personal nace
 * con CARGO_MONITORISTA, y ese valor es además el que usa `_resolverFichaPorDni`
 * para distinguir las fichas creadas por este panel de las que manda RR. HH.
 */
export class CreateMonitoristaDto {
  @IsString()
  @Length(1, 100)
  apellidos!: string;

  @IsString()
  @Length(1, 100)
  nombres!: string;

  @IsEmail()
  @Length(1, 150)
  email!: string;

  /** Contraseña inicial; el monitorista la usa para su primer inicio de sesión. */
  @IsString()
  @Length(8, 100)
  contrasena!: string;

  /** Obligatorio: con el DNI se crea (o reutiliza) su ficha de `personal`, que
   *  es lo que permite asignarlo al equipo de un proyecto y que firme en campo. */
  @IsString()
  @Matches(/^\d{7,15}$/, {
    message: 'El DNI debe ser numérico y tener entre 7 y 15 dígitos',
  })
  dni!: string;

  /** Programa dueño de la cuenta. El panel trabaja sobre San Martín. */
  @IsOptional()
  @IsString()
  @Length(1, 20)
  programa?: string;
}
