import { IsIn, IsOptional, IsString } from 'class-validator';

export class QueryHeadcountsDto {
  @IsOptional()
  @IsString()
  area?: string;

  @IsOptional()
  @IsString()
  subArea?: string;

  @IsOptional()
  @IsString()
  frente?: string;

  @IsOptional()
  @IsString()
  guardiaSap?: string;

  @IsOptional()
  @IsString()
  turno?: string;

  @IsOptional()
  @IsString()
  grupo?: string;

  @IsOptional()
  @IsString()
  contrato?: string;

  @IsOptional()
  @IsString()
  busqueda?: string;

  @IsOptional()
  @IsIn(['true', 'false'])
  activo?: string;
}
