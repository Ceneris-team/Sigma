import { IsOptional, IsString, MaxLength } from 'class-validator';

/** El código SAP no se edita aquí: es la clave del registro (ver personal-sap.service.ts). */
export class ActualizarPersonalSapDto {
  @IsOptional()
  @IsString()
  @MaxLength(200)
  nombreCompletoSap?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  puesto?: string;

  @IsOptional()
  @IsString()
  @MaxLength(150)
  gerenciaGeneral?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  gerencia?: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  superintendencia?: string;
}
