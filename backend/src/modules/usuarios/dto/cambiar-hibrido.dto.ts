import { IsBoolean, IsIn, IsInt, Max, Min, ValidateIf } from 'class-validator';

export const UNIDADES_DURACION_HIBRIDO = ['dias', 'semanas', 'meses', 'anios'] as const;
export type UnidadDuracionHibrido = (typeof UNIDADES_DURACION_HIBRIDO)[number];

export class CambiarHibridoDto {
  @IsBoolean()
  hibrido!: boolean;

  /** Obligatorios solo al activar: cuánto va a durar el híbrido. Al desactivar
   *  (`hibrido: false`) se ignoran — apagarlo no necesita duración.
   *  Tope en 3650 (~10 años en días, la unidad más chica): de sobra para un
   *  plazo operativo, y bien dentro del rango de la columna `smallint`
   *  (hasta 32767) que lo guarda — sin este @Max, un valor mayor pasa la
   *  validación y revienta el INSERT con un error crudo de Postgres. */
  @ValidateIf((dto: CambiarHibridoDto) => dto.hibrido)
  @IsInt()
  @Min(1)
  @Max(3650)
  duracionCantidad?: number;

  @ValidateIf((dto: CambiarHibridoDto) => dto.hibrido)
  @IsIn(UNIDADES_DURACION_HIBRIDO)
  duracionUnidad?: UnidadDuracionHibrido;
}
