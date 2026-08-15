import {
  IsISO8601,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';

/**
 * Alta individual de un trabajador de planilla (San Martín). Cubre el caso que
 * la importación por Excel no resuelve: dar de alta a una persona suelta, p. ej.
 * un monitorista recién contratado al que hay que enlazar una cuenta de acceso.
 * Solo pide lo mínimo; el resto de campos de RR. HH. los completa la importación.
 */
export class CrearPersonalDto {
  @IsString()
  @Matches(/^\d{7,15}$/, { message: 'El DNI debe ser numérico y tener entre 7 y 15 dígitos' })
  dni!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  nombres!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  apellidos!: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  cargo?: string;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  areaNombre?: string;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  subAreaNombre?: string;

  @IsOptional()
  @IsString()
  @MaxLength(50)
  codSap?: string;

  /** Fecha de ingreso en formato YYYY-MM-DD. */
  @IsOptional()
  @IsISO8601({ strict: true }, { message: 'fechaIngreso debe tener formato YYYY-MM-DD' })
  fechaIngreso?: string;

  @IsOptional()
  @IsUUID('4', { message: 'sedeId debe ser un UUID válido' })
  sedeId?: string;
}
