import { IsDateString, IsEnum, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

/** HU-45 — ausencia inesperada en tiempo real (enfermedad o emergencia). */
export class CrearAusenciaUrgenteDto {
  @IsUUID('4')
  personalId: string;

  @IsEnum(['enfermedad', 'emergencia'])
  tipo: 'enfermedad' | 'emergencia';

  @IsDateString()
  fechaInicio: string;

  @IsDateString()
  fechaFin: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  motivo?: string;
}
