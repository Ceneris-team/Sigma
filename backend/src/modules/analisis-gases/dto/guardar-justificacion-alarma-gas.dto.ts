import { IsIn, IsString, Matches, MaxLength, MinLength } from 'class-validator';

/**
 * Justificación de una alarma concreta de "Análisis de datos" (CV): por qué el
 * gas llegó a ese nivel en ese tramo. Texto vacío = borrar.
 *
 * La alarma no está guardada en ninguna tabla —se recalcula sobre las
 * lecturas—, así que se identifica por dónde empezó: gas, nivel, sentido e
 * instante de la primera lectura que cruzó.
 */
export class GuardarJustificacionAlarmaGasDto {
  @IsString()
  @MinLength(1)
  @MaxLength(60)
  equipo: string;

  @IsString()
  @MinLength(1)
  @MaxLength(20)
  gas: string;

  /** `alta` = nivel de evacuación; `baja` = punto de ajuste. */
  @IsIn(['alta', 'baja'])
  nivel: 'alta' | 'baja';

  /** `bajo` = salida por deficiencia (el O₂); `sobre` = por acumulación. */
  @IsIn(['sobre', 'bajo'])
  sentido: 'sobre' | 'bajo';

  /** Primera lectura que cruzó: `YYYY-MM-DDTHH:mm:ss`. */
  @IsString()
  @Matches(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/)
  inicio: string;

  @IsString()
  @MaxLength(2000)
  texto: string;
}
