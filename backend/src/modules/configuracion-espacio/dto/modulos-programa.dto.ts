import { ArrayUnique, IsArray, IsBoolean, IsString, Length } from 'class-validator';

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
