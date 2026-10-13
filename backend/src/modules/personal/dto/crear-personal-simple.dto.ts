import {
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';

/** Alta simplificada de personal (DNI, puesto, área) en el programa de la petición. */
export class CrearPersonalSimpleDto {
  @IsString()
  @Matches(/^\d{7,15}$/, {
    message: 'El DNI debe ser numérico y tener entre 7 y 15 dígitos',
  })
  dni: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  @Matches(/\p{L}/u, {
    message: 'Los nombres deben contener al menos una letra',
  })
  nombres: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  @Matches(/\p{L}/u, {
    message: 'Los apellidos deben contener al menos una letra',
  })
  apellidos: string;

  /** Puesto */
  @IsOptional()
  @IsString()
  @MaxLength(100)
  cargo?: string;

  /** Área */
  @IsOptional()
  @IsString()
  @MaxLength(150)
  areaNombre?: string;

  /** Código SAP del colaborador (usado, entre otras cosas, en el código de cadena de las fichas). */
  @IsOptional()
  @IsString()
  @MaxLength(50)
  codSap?: string;

  /** Si viene, se asigna de inmediato a este proyecto del programa. */
  @IsOptional()
  @IsUUID()
  proyectoId?: string;
}
