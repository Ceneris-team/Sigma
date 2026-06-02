import { IsDateString, IsOptional, IsUUID, IsIn } from 'class-validator';

export class QueryDisponibilidadPeriodoDto {
  @IsDateString()
  desde: string;

  @IsDateString()
  hasta: string;

  @IsOptional()
  @IsUUID()
  sedeId?: string;

  /** Si es "true", solo devuelve trabajadores sin bloqueos en el periodo. */
  @IsOptional()
  @IsIn(['true', 'false'])
  soloDisponibles?: string;
}
