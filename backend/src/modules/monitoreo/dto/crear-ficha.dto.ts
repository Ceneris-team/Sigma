import { IsUUID, IsString, IsOptional, IsNumber, IsBoolean, IsDateString, Matches, MaxLength } from 'class-validator';

/** DNI peruano: solo dígitos, máximo 8 caracteres */
export const DNI_TRABAJADOR_REGEX = /^\d{1,8}$/;

export class CrearFichaDto {
  @IsUUID()
  proyectoId: string;

  @IsOptional()
  @IsUUID()
  personalId?: string;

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
  @MaxLength(8)
  @Matches(DNI_TRABAJADOR_REGEX, {
    message: 'El DNI debe ser numérico y tener como máximo 8 dígitos',
  })
  dniEvaluado: string;

  @IsOptional()
  @IsString()
  nombreEvaluado?: string;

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
