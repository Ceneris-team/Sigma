// src/modules/equipos/dto/equipo-query.dto.ts
import { IsOptional, IsEnum, IsString, IsInt, Min, Max, IsIn } from 'class-validator';
import { Type } from 'class-transformer';
import { TIPOS_UBICACION, type TipoUbicacion } from './tipo-ubicacion.enum';

export enum EstadoCalibracionFilter {
  VIGENTE         = 'vigente',
  POR_VENCER      = 'por_vencer',
  VENCIDA         = 'vencida',
  SIN_CERTIFICADO = 'sin_certificado',
}

export enum EstadoOperatividadFilter {
  OPERATIVO          = 'operativo',
  INOPERATIVO        = 'inoperativo',
  EN_MANTENIMIENTO   = 'en_mantenimiento',
  PENDIENTE_REVISION = 'pendiente_revision',
}

export enum CertificadoFilter {
  CON = 'con',
  SIN = 'sin',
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
  // búsqueda por número de serie o nombre de modelo
  busqueda?: string;

  @IsOptional()
  @IsIn(TIPOS_UBICACION)
  ubicacion?: TipoUbicacion;

  // Filtra por presencia de certificado de calibración:
  //   'con' → cualquier estado distinto de sin_certificado
  //   'sin' → solo sin_certificado
  @IsOptional()
  @IsEnum(CertificadoFilter)
  certificado?: CertificadoFilter;

  // ── Paginación ──────────────────────────────────────────────────────────────
  // Se agrega aquí porque la lista de equipos para HU-01 puede crecer mucho.
  // El frontend envía ?page=1&limit=20 por defecto.

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  page?: number = 1;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number = 20;
}