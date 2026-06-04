import {
  IsArray,
  ArrayNotEmpty,
  IsInt,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import { Type } from 'class-transformer';

export class GuardarAlcanceServicioDto {
  @IsString()
  @MinLength(2)
  @MaxLength(150)
  tipoMonitoreo: string;

  @IsArray()
  @ArrayNotEmpty({ message: 'Seleccione al menos un agente de monitoreo.' })
  @IsUUID('4', { each: true })
  agenteIds: string[];

  @Type(() => Number)
  @Min(1)
  @Max(9999)
  @IsInt()
  cantidadPuntos: number;

  @IsString()
  @MinLength(10)
  entregablesEsperados: string;
}
