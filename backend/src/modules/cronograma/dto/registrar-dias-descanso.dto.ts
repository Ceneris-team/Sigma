import {
  ArrayMinSize,
  ArrayNotEmpty,
  IsArray,
  IsDateString,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

/**
 * DTO para registrar uno o varios días de descanso (régimen laboral) en un proyecto (HU-19).
 *
 * El tipo_dia siempre es 'descanso' — fijado en el servicio.
 * Reglas (alineadas con la HU):
 *   - CA #1: Permite bulk insert (varias fechas en una sola llamada)
 *   - CA #3: Fechas deben estar dentro de [fecha_inicio, fecha_fin] del proyecto
 *   - CA #4: No se permiten duplicados: mismo proyecto + misma fecha + tipo 'descanso'
 *
 * Los días de descanso se registran según el régimen laboral del personal
 * (ej. 14x7, 21x7, 7x7) para respetar los turnos de trabajo y planificar
 * la disponibilidad del equipo.
 */
export class RegistrarDiasDescansoDto {
  @IsArray({ message: 'fechas debe ser un arreglo.' })
  @ArrayNotEmpty({ message: 'Debes ingresar al menos una fecha.' })
  @ArrayMinSize(1, { message: 'Debes ingresar al menos una fecha.' })
  @IsDateString({}, { each: true, message: 'Cada fecha debe tener formato YYYY-MM-DD.' })
  fechas: string[];

  /**
   * Régimen laboral asociado a estos días (HU-19 punto 1).
   * Opcional — si no se proporciona, el día se registra sin régimen
   * (modo "manual" para personal eventual o casos especiales).
   */
  @IsOptional()
  @IsUUID('4', { message: 'regimenId debe ser un UUID válido.' })
  regimenId?: string;

  /**
   * Notas opcionales que aplican a todos los días registrados en este lote.
   * La Líder de Proyecto puede aclarar el turno o el personal afectado.
   */
  @IsOptional()
  @IsString()
  @MaxLength(500, { message: 'Las notas no pueden superar los 500 caracteres.' })
  notas?: string;
}
