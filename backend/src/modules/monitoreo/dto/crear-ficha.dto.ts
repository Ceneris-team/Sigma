import { IsUUID, IsString, IsOptional, IsNumber, IsBoolean, IsDateString, Matches } from 'class-validator';

export class CrearFichaDto {
  @IsUUID()
  proyectoId: string;

  @IsUUID()
  personalId: string;

  @IsUUID()
  equipoId: string;

  @IsUUID()
  agenteId: string;

  @IsDateString()
  fechaCampo: string;

  @Matches(/^\d{2}:\d{2}$/)
  horaInicio: string;

  @Matches(/^\d{2}:\d{2}$/)
  horaFin: string;

  @IsString()
  dniEvaluado: string;

  @IsString()
  nombreEvaluado: string;

  @IsOptional()
  @IsString()
  puestoEvaluado?: string;

  @IsOptional()
  @IsString()
  areaEvaluado?: string;

  @IsOptional()
  @IsNumber()
  valorMin?: number;

  @IsOptional()
  @IsNumber()
  valorMax?: number;

  @IsOptional()
  @IsNumber()
  valorPico?: number;

  @IsOptional()
  @IsNumber()
  valorTwa?: number;

  @IsString()
  unidad: string;

  @IsOptional()
  @IsNumber()
  limitePermisible?: number;

  @IsOptional()
  @IsBoolean()
  superaLimite?: boolean;

  @IsOptional()
  @IsString()
  puntoMonitoreo?: string;

  @IsOptional()
  @IsBoolean()
  pendienteOffline?: boolean;

  @IsOptional()
  @IsString()
  notasCampo?: string;
}
