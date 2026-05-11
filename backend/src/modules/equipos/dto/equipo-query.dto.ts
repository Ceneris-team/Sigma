// src/modules/equipos/dto/equipo-query.dto.ts
import { IsOptional, IsEnum, IsString } from 'class-validator';
import { Transform } from 'class-transformer';

export enum EstadoCalibracionFilter {
  VIGENTE        = 'vigente',
  POR_VENCER     = 'por_vencer',
  VENCIDA        = 'vencida',
  SIN_CERTIFICADO = 'sin_certificado',
}

export enum EstadoOperatividadFilter {
  OPERATIVO           = 'operativo',
  INOPERATIVO         = 'inoperativo',
  EN_MANTENIMIENTO    = 'en_mantenimiento',
  PENDIENTE_REVISION  = 'pendiente_revision',
}

export class EquipoQueryDto {
  @IsOptional()
  @IsEnum(EstadoCalibracionFilter)
  estadoCalibracion?: EstadoCalibracionFilter;

  @IsOptional()
  @IsEnum(EstadoOperatividadFilter)
  estadoOperatividad?: EstadoOperatividadFilter;

  @IsOptional()
  @IsString()
  tipoEquipoId?: string;

  @IsOptional()
  @IsString()
  // búsqueda por número de serie o modelo
  busqueda?: string;
}