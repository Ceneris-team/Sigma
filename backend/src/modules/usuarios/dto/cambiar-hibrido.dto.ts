import { IsBoolean, IsIn, IsInt, Min, ValidateIf } from 'class-validator';

export const UNIDADES_DURACION_HIBRIDO = ['dias', 'semanas', 'meses', 'anios'] as const;
export type UnidadDuracionHibrido = (typeof UNIDADES_DURACION_HIBRIDO)[number];

export class CambiarHibridoDto {
  @IsBoolean()
  hibrido!: boolean;

  /** Obligatorios solo al activar: cuánto va a durar el híbrido. Al desactivar
   *  (`hibrido: false`) se ignoran — apagarlo no necesita duración. */
  @ValidateIf((dto: CambiarHibridoDto) => dto.hibrido)
  @IsInt()
  @Min(1)
  duracionCantidad?: number;

  @ValidateIf((dto: CambiarHibridoDto) => dto.hibrido)
  @IsIn(UNIDADES_DURACION_HIBRIDO)
  duracionUnidad?: UnidadDuracionHibrido;
}
