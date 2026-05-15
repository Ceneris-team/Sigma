// src/modules/equipos/dto/actualizar-estado.dto.ts
import {
  IsEnum,
  IsOptional,
  IsString,
  IsDateString,
  MaxLength,
} from 'class-validator';

export enum EstadoOperatividadDto {
  OPERATIVO          = 'operativo',
  INOPERATIVO        = 'inoperativo',
  EN_MANTENIMIENTO   = 'en_mantenimiento',
  PENDIENTE_REVISION = 'pendiente_revision',
}

export enum UbicacionEquipoDto {
  EN_OFICINA        = 'en_oficina',
  ASIGNADO_PROYECTO = 'asignado_proyecto',
  EN_MANTENIMIENTO  = 'en_mantenimiento',
  EXTRAVIADO        = 'extraviado',
}

export class ActualizarEstadoDto {
  @IsEnum(EstadoOperatividadDto)
  @IsOptional()
  estadoOperatividad?: EstadoOperatividadDto;

  @IsEnum(UbicacionEquipoDto)
  @IsOptional()
  ubicacion?: UbicacionEquipoDto;

  @IsString()
  @IsOptional()
  @MaxLength(500)
  motivo?: string;

  @IsDateString()
  @IsOptional()
  fechaRetornoEstimada?: string;
}
