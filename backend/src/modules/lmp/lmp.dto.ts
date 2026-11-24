import {
  IsBoolean,
  IsIn,
  IsNumber,
  IsString,
  IsUUID,
  Length,
  Matches,
  Max,
  Min,
} from 'class-validator';
import { CAMPOS_LMP } from './lmp.reglas';
export class CrearNormaLmpDto {
  @IsString() @Length(1, 80) @Matches(/\S/) codigo: string;
  @IsString() @Length(1, 80) @Matches(/\S/) version: string;
  @IsString() @Matches(/^[a-z0-9][a-z0-9_-]{0,59}$/) agenteClave: string;
  @IsString() @Length(1, 100) @Matches(/\S/) parametro: string;
  @IsString() @Matches(CAMPOS_LMP) campo: string;
  @IsString() @Length(1, 30) @Matches(/\S/) unidad: string;
  @IsIn(['maximo', 'minimo']) comparador: 'maximo' | 'minimo';
  @IsNumber({ maxDecimalPlaces: 8 })
  @Min(-999999999999)
  @Max(999999999999)
  valor: number;
  @IsString() @Length(3, 2000) @Matches(/\S/) fuente: string;
}
export class ConfigurarLmpDto {
  @IsUUID() normaId: string;
  @IsNumber({ maxDecimalPlaces: 8 })
  @Min(-999999999999)
  @Max(999999999999)
  valor: number;
  @IsBoolean() activo: boolean;
}
export class EstadoNormaLmpDto {
  @IsBoolean() activo: boolean;
}
