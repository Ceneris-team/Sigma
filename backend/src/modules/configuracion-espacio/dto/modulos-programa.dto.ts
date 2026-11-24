import {
  ArrayUnique,
  IsArray,
  IsBoolean,
  IsString,
  Length,
} from 'class-validator';

/** Conjunto COMPLETO de módulos encendidos: lo que no esté en la lista se apaga. */
export class FijarModulosDto {
  @IsArray()
  @ArrayUnique()
  @IsString({ each: true })
  @Length(1, 60, { each: true })
  activos!: string[];
}

export class CambiarModuloDto {
  @IsBoolean()
  activo!: boolean;
}

/** El owner configura el contrato de un plan para esta organización. */
export class FijarPoliticaModulosDto {
  @IsString()
  @Length(1, 40)
  plan!: string;

  @IsArray()
  @ArrayUnique()
  @IsString({ each: true })
  @Length(1, 60, { each: true })
  permitidos!: string[];
}
