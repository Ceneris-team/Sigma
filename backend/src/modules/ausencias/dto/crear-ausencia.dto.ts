import { IsEnum, IsUUID, IsOptional, IsString, MaxLength, IsDateString } from 'class-validator';

export class CrearAusenciaDto {
  @IsUUID('4')
  personalId: string;

  @IsEnum(['permiso', 'vacaciones'])
  tipo: 'permiso' | 'vacaciones';

  @IsDateString()
  fechaInicio: string;

  @IsDateString()
  fechaFin: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  motivo?: string;
}
