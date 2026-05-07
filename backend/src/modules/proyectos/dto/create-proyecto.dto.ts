import {
  IsString,
  IsUUID,
  IsDateString,
  IsOptional,
  MaxLength,
  MinLength,
} from 'class-validator';

export class CreateProyectoDto {
  @IsString()
  @MinLength(3)
  @MaxLength(300)
  nombre: string;

  @IsUUID()
  clienteId: string;

  @IsUUID()
  sedeMineraId: string;

  @IsDateString()
  fechaInicio: string; // ISO: 'YYYY-MM-DD'

  @IsDateString()
  fechaFin: string; // ISO: 'YYYY-MM-DD'

  @IsOptional()
  @IsString()
  @MaxLength(150)
  tipoServicio?: string;
}