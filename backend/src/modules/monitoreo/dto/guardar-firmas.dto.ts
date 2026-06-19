import {
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateNested,
  ArrayMinSize,
} from 'class-validator';
import { Type } from 'class-transformer';

const ROLES_FIRMA = ['trabajador_evaluado', 'soma', 'monitorista', 'cliente'] as const;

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

  /** Monitorista del proyecto que realizó la medición (para avance en Reportes de Campo). */
  @IsOptional()
  @IsUUID()
  monitoristaPersonalId?: string;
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

  @IsOptional()
  @IsString()
  @MaxLength(200)
  nombreCliente?: string;
}
