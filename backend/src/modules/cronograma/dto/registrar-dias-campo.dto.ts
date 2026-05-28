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
 * DTO para registrar uno o varios días de campo en un proyecto (HU-15).
 *
 * El tipo_dia siempre es 'campo' — fijado en el servicio,
 * no lo envía el cliente para evitar que registre otros tipos por este endpoint.
 */
export class RegistrarDiasCampoDto {
  /**
   * Lista de fechas ISO 8601 ("YYYY-MM-DD") a registrar como días de campo.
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
   * El monitorista / líder puede aclarar condiciones especiales del día.
   */
  @IsOptional()
  @IsString()
  @MaxLength(500, { message: 'Las notas no pueden superar los 500 caracteres.' })
  notas?: string;
}