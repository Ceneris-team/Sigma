import {
  IsArray,
  ArrayNotEmpty,
  IsUUID,
  IsInt,
  Min,
  Max,
  IsOptional,
  IsNumber,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';

export class MetaAgenteDto {
  @IsUUID()
  agenteId: string;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(9999)
  puntosRequeridos: number;

  /** Alias aceptado por compatibilidad con spec (puntos_asignados) */
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(9999)
  puntosAsignados?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  metaPuntosPorDia?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(9999)
  diasCampoEstimados?: number;
}

export class RegistrarMetasDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(99999)
  puntosTotalesProyecto: number;

  @IsArray()
  @ArrayNotEmpty({ message: 'Debe registrar al menos una meta por agente.' })
  @ValidateNested({ each: true })
  @Type(() => MetaAgenteDto)
  metas: MetaAgenteDto[];
}
