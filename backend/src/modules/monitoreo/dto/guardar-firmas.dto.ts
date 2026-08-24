import {
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateNested,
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
  /** Puede llegar vacío: guardar el borrador solo con el monitorista asignado
   *  (o sin cambios en las firmas) es un caso válido del panel de firmas. */
  @IsArray()
  @ValidateNested({ each: true })
  @Type(() => FirmaCapturaDto)
  firmas: FirmaCapturaDto[];

  /** Monitorista del proyecto que realizó la medición (para avance en Reportes de Campo). */
  @IsOptional()
  @IsUUID()
  monitoristaPersonalId?: string;

  /** Nombre del monitorista que llenó la ficha, cuando no hay `personalId` que
   *  enlazar (no figura en el roster del proyecto). Antes esta identidad viajaba
   *  dentro de su firma, pero la imagen dejó de ser obligatoria: sin este campo
   *  la ficha quedaba sin monitorista y nunca podía pasar a Informes. */
  @IsOptional()
  @IsString()
  @MaxLength(200)
  nombreMonitorista?: string;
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
