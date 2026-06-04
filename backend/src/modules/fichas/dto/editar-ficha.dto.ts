import { IsString, IsOptional, IsNumber, IsBoolean, IsDateString, Matches } from 'class-validator';
import type { EstadoFicha } from '../types/ficha.types';

export class EditarFichaDto {
  @IsOptional()
  @IsDateString()
  fechaCampo?: string;

  @IsOptional()
  @Matches(/^\d{2}:\d{2}$/)
  horaInicio?: string;

  @IsOptional()
  @Matches(/^\d{2}:\d{2}$/)
  horaFin?: string;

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

  @IsOptional()
  @IsString()
  unidad?: string;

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
  @IsString()
  notasCampo?: string;

  @IsOptional()
  @IsString()
  estado?: EstadoFicha;
}
