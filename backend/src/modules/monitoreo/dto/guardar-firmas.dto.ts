import {
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
  ArrayMinSize,
} from 'class-validator';
import { Type } from 'class-transformer';

const ROLES_FIRMA = ['trabajador_evaluado', 'soma', 'monitorista'] as const;

export class FirmaCapturaDto {
  @IsIn(ROLES_FIRMA)
  rolFirmante: (typeof ROLES_FIRMA)[number];

  @IsString()
  imagenBase64: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  nombreFirmante?: string;

  @IsOptional()
  @IsString()
  @MaxLength(15)
  dniFirmante?: string;
}

export class GuardarFirmasDto {
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => FirmaCapturaDto)
  firmas: FirmaCapturaDto[];
}

export class FirmasPendienteDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  nombreSoma?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  nombreMonitorista?: string;
}
