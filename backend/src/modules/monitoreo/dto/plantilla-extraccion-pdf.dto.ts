import { Type } from 'class-transformer';
import {
  ArrayMaxSize, ArrayMinSize, IsArray, IsBoolean, IsIn, IsOptional, IsString, IsUUID,
  Length, ValidateNested,
} from 'class-validator';

class ReglaPdfDto {
  @IsString()
  @Length(1, 80)
  campo: string;

  @IsString()
  @Length(1, 120)
  rotulo: string;

  @IsBoolean()
  lineaSiguiente: boolean;
}

export class GuardarPlantillaPdfDto {
  @IsUUID()
  agenteId: string;

  @IsString()
  @Length(1, 100)
  marca: string;

  @IsString()
  @Length(1, 100)
  modelo: string;

  @IsArray()
  @ArrayMaxSize(8)
  @IsString({ each: true })
  @Length(1, 100, { each: true })
  identificadores: string[];

  @IsIn(['.', ','])
  separadorDecimal: '.' | ',';

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => ReglaPdfDto)
  reglas: ReglaPdfDto[];

  @IsBoolean()
  activa: boolean;
}

export class ExtraerPlantillaPdfDto {
  @IsUUID()
  agenteId: string;

  @IsOptional()
  @IsUUID()
  fichaId?: string;
}
