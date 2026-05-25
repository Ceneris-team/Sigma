import { IsDateString, IsEnum, IsOptional, IsString, IsUUID, MaxLength } from 'class-validator';

/** HU-45 — registro en campo; HU-10 — incluye permiso y vacaciones (pendiente RRHH). */
export class CrearAusenciaUrgenteDto {
  @IsUUID('4')
  personalId: string;

  @IsEnum(['permiso', 'vacaciones', 'enfermedad', 'emergencia'])
  tipo: 'permiso' | 'vacaciones' | 'enfermedad' | 'emergencia';

  @IsDateString()
  fechaInicio: string;

  @IsDateString()
  fechaFin: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  motivo?: string;
}
