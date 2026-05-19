import {
  IsArray,
  ArrayNotEmpty,
  ArrayMaxSize,
  IsString,
  IsOptional,
  IsDateString,
  Matches,
} from 'class-validator';

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export class AsignarPersonalDto {
  @IsArray()
  @ArrayNotEmpty({ message: 'Debe seleccionar al menos un trabajador.' })
  @ArrayMaxSize(50, { message: 'No se pueden asignar más de 50 trabajadores a la vez.' })
  @IsString({ each: true })
  @Matches(UUID_REGEX, { each: true, message: 'Cada personalId debe ser un UUID válido.' })
  personalIds!: string[];

  @IsOptional()
  @IsString()
  rolEnProyecto?: string;

  @IsOptional()
  @IsDateString({}, { message: 'fechaAsignacion debe ser una fecha ISO válida (YYYY-MM-DD).' })
  fechaAsignacion?: string;
}
