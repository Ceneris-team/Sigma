import {
  IsString,
  IsUUID,
  IsDateString,
  IsOptional,
  MaxLength,
  MinLength,
} from 'class-validator';

export class ActualizarProyectoBasicoDto {
  @IsOptional()
  @IsString()
  @MinLength(3)
  @MaxLength(300)
  nombre?: string;

  @IsOptional()
  @IsUUID()
  sedeMineraId?: string;

  // Alternativa a sedeMineraId: nombre de sede escrito libremente; el backend
  // la busca en el catálogo (sin distinguir mayúsculas) o la crea si no existe.
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(200)
  sedeNombre?: string;

  @IsOptional()
  @IsDateString()
  fechaInicio?: string; // ISO: 'YYYY-MM-DD'

  @IsOptional()
  @IsDateString()
  fechaFin?: string; // ISO: 'YYYY-MM-DD'
}
