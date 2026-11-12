import { IsNumber, IsOptional, IsString, MaxLength, Min } from 'class-validator';

/** Límites editables de un gas en "Análisis de datos" (CV). `null` = sin límite. */
export class GuardarUmbralGasDto {
  @IsOptional()
  @IsNumber()
  limiteInferior: number | null = null;

  @IsOptional()
  @IsNumber()
  limiteSuperior: number | null = null;

  /** Alarma alta: nivel de evacuación (SSOst0026 §6.1.5.A). */
  @IsOptional()
  @IsNumber()
  evacuacion: number | null = null;

  /** Margen de alerta por debajo del punto de ajuste. */
  @IsOptional()
  @IsNumber()
  holgura: number | null = null;

  @IsOptional()
  @IsNumber()
  stel: number | null = null;

  @IsOptional()
  @IsNumber()
  twa: number | null = null;

  @IsNumber()
  @Min(0)
  umbralCambio: number;

  /** HU-12: margen bajo cero antes de marcar deriva. Sin enviarlo se conserva el guardado. */
  @IsOptional()
  @IsNumber()
  @Min(0)
  toleranciaDeriva?: number;

  /** Fuente aprobada para los límites vigentes de este programa. */
  @IsOptional()
  @IsString()
  @MaxLength(120)
  fuenteNorma?: string | null;
}
