import { IsBoolean, IsIn, IsInt, IsOptional, IsString, IsUUID, Max, MaxLength, Min, MinLength } from 'class-validator';
import { Transform } from 'class-transformer';
export const TIPOS_RETENCION = ['fichas', 'fotos', 'documentos'] as const;
export type TipoRetencion = typeof TIPOS_RETENCION[number];
export class PoliticaRetencionDto {
  @IsInt() @Min(1) @Max(36500) dias: number;
  @IsBoolean() activa: boolean;
  @IsInt() @Min(0) version: number;
}
export class MotivoRetencionDto {
  @Transform(({ value }) => typeof value === 'string' ? value.trim() : value)
  @IsString() @MinLength(3) @MaxLength(2000) motivo: string;
}
export class BloqueoRetencionDto extends MotivoRetencionDto {
  @IsOptional() @IsIn(TIPOS_RETENCION) tipo?: TipoRetencion;
  @IsOptional() @IsUUID() recursoRegistroId?: string;
  @IsOptional() @IsUUID() proyectoId?: string;
}
