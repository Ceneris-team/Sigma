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
 * DTO para registrar uno o varios días de gabinete en un proyecto (HU-18).
 *
 * El tipo_dia siempre es 'gabinette' — fijado en el servicio,
 * no lo envía el cliente para evitar que registre otros tipos por este endpoint.
 *
 * Reglas (alineadas con la HU):
 *   - CA #1: Permite bulk insert (varias fechas en una sola llamada)
 *   - CA #3: Fechas deben estar dentro de [fecha_inicio, fecha_fin] del proyecto
 *   - CA #4: No se permiten duplicados: mismo proyecto + misma fecha + tipo 'gabinette'
 */
export class RegistrarDiasGabineteDto {
  /**
   * Lista de fechas ISO 8601 ("YYYY-MM-DD") a registrar como días de gabinete.
   * Se permite enviar varias fechas en una sola llamada (bulk insert).
   * Cada fecha debe estar dentro del rango [fecha_inicio, fecha_fin] del proyecto.
   * Por convención, estos días suelen registrarse DESPUÉS de los días de campo
   * (análisis post-monitoreo y elaboración de informes técnicos).
   */
  @IsArray({ message: 'fechas debe ser un arreglo.' })
  @ArrayNotEmpty({ message: 'Debes ingresar al menos una fecha.' })
  @ArrayMinSize(1, { message: 'Debes ingresar al menos una fecha.' })
  @IsDateString({}, { each: true, message: 'Cada fecha debe tener formato YYYY-MM-DD.' })
  fechas: string[];

  /**
   * Notas opcionales que aplican a todos los días registrados en este lote.
   * La Líder de Proyecto puede aclarar la tarea de gabinete realizada.
   */
  @IsOptional()
  @IsString()
  @MaxLength(500, { message: 'Las notas no pueden superar los 500 caracteres.' })
  notas?: string;
}
