import { IsNumber, IsOptional, Min } from 'class-validator';

/** Límites editables de un gas en "Análisis de datos" (CV). `null` = sin límite. */
export class GuardarUmbralGasDto {
  @IsOptional()
  @IsNumber()
  limiteInferior: number | null = null;

  @IsOptional()
  @IsNumber()
  limiteSuperior: number | null = null;

  @IsOptional()
  @IsNumber()
  stel: number | null = null;

  @IsOptional()
  @IsNumber()
  twa: number | null = null;

  @IsNumber()
  @Min(0)
  umbralCambio: number;
}
