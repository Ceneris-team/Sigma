import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsInt,
  IsNotEmpty,
  IsString,
  IsUUID,
  Matches,
  Min,
  ValidateNested,
} from 'class-validator';

export class ConfigMensualItemDto {
  @IsUUID('4')
  sede_id: string;

  @IsInt()
  @Min(0)
  headcount: number;

  @IsInt()
  @Min(0)
  dias_traslado: number;

  @IsInt()
  @Min(0)
  dias_induccion: number;
}

export class GuardarConfigMensualDto {
  @IsNotEmpty()
  @IsString()
  @Matches(/^\d{4}-\d{2}$/, { message: 'anio_mes debe tener formato YYYY-MM.' })
  anio_mes: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => ConfigMensualItemDto)
  items: ConfigMensualItemDto[];
}
