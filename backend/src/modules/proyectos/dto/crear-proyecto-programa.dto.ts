import { IsString, IsUUID, IsDateString, MaxLength, MinLength } from 'class-validator';

export class CrearProyectoProgramaDto {
  @IsString()
  @MinLength(3)
  @MaxLength(300)
  nombre: string;

  @IsUUID()
  sedeMineraId: string;

  @IsDateString()
  fechaInicio: string; // ISO: 'YYYY-MM-DD'

  @IsDateString()
  fechaFin: string; // ISO: 'YYYY-MM-DD'
}
