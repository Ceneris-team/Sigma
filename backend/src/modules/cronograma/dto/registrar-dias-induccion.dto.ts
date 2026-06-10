import {
  ArrayMinSize,
  ArrayNotEmpty,
  IsArray,
  IsDateString,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

/**
 * DTO para registrar uno o varios días de inducción en un proyecto (HU-17).
 *
 * El tipo_dia siempre es 'induccion' — fijado en el servicio,
 * no lo envía el cliente para evitar que registre otros tipos por este endpoint.
 *
 * Reglas (alineadas con la HU):
 *   - CA #1: Permite bulk insert (varias fechas en una sola llamada)
 *   - CA #3: Fechas deben estar dentro de [fecha_inicio, fecha_fin] del proyecto
 *   - CA #4: No se permiten duplicados: mismo proyecto + misma fecha + tipo 'induccion'
 */
export class RegistrarDiasInduccionDto {
  /**
   * Lista de fechas ISO 8601 ("YYYY-MM-DD") a registrar como días de inducción.
   * Se permite enviar varias fechas en una sola llamada (bulk insert).
   * Cada fecha debe estar dentro del rango [fecha_inicio, fecha_fin] del proyecto.
   */
  @IsArray({ message: 'fechas debe ser un arreglo.' })
  @ArrayNotEmpty({ message: 'Debes ingresar al menos una fecha.' })
  @ArrayMinSize(1, { message: 'Debes ingresar al menos una fecha.' })
  @IsDateString({}, { each: true, message: 'Cada fecha debe tener formato YYYY-MM-DD.' })
  fechas: string[];

  /**
   * Notas opcionales que aplican a todos los días registrados en este lote.
   * La Líder de Proyecto puede aclarar el tipo de inducción realizada.
   */
  @IsOptional()
  @IsString()
  @MaxLength(500, { message: 'Las notas no pueden superar los 500 caracteres.' })
  notas?: string;
}
