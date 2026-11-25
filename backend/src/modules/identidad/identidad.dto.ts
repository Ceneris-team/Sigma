import { IsHexColor, IsOptional, IsString, MaxLength } from 'class-validator';

export class IdentidadDto {
  @IsString()
  @MaxLength(2800000)
  @IsOptional()
  logo: string | null = null;

  @IsString()
  @MaxLength(160)
  encabezado = '';

  @IsString()
  @MaxLength(160)
  pie = '';

  @IsHexColor()
  primario = '#2563eb';

  @IsHexColor()
  secundario = '#475569';
}
export type Identidad = IdentidadDto;
