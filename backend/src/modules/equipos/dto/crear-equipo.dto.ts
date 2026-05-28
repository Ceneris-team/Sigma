// src/modules/equipos/dto/crear-equipo.dto.ts
import {
  IsString,
  IsNotEmpty,
  IsOptional,
  IsUUID,
  MaxLength,
  IsEnum,
  IsIn,
} from 'class-validator';
import { TIPOS_UBICACION, type TipoUbicacion } from './tipo-ubicacion.enum';

export enum EstadoOperatividadDto {
  OPERATIVO          = 'operativo',
  INOPERATIVO        = 'inoperativo',
  EN_MANTENIMIENTO   = 'en_mantenimiento',
  PENDIENTE_REVISION = 'pendiente_revision',
}

export class CrearEquipoDto {
  @IsUUID()
  @IsNotEmpty()
  tipoEquipoId: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(100)
  numeroSerie: string;

  @IsString()
  @IsOptional()
  @MaxLength(150)
  nombreModelo?: string;

  @IsString()
  @IsOptional()
  @MaxLength(100)
  marca?: string;

  @IsEnum(EstadoOperatividadDto)
  @IsOptional()
  estadoOperatividad?: EstadoOperatividadDto;

  @IsIn(TIPOS_UBICACION)
  @IsOptional()
  ubicacion?: TipoUbicacion;
}
