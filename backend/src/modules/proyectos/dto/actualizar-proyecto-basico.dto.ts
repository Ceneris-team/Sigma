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

  @IsOptional()
  @IsDateString()
  fechaInicio?: string; // ISO: 'YYYY-MM-DD'

  @IsOptional()
  @IsDateString()
  fechaFin?: string; // ISO: 'YYYY-MM-DD'
}
