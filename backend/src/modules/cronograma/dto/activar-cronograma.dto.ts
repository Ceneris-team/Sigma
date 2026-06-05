import {
  IsDateString,
  IsInt,
  IsNotEmpty,
  IsOptional,
  IsString,
  Min,
} from 'class-validator';

/**
 * DTO para activar el cronograma base de un proyecto (HU-47 / HU-51).
 * El proyecto ya fue creado en HU-12; aquí se completa la cabecera
 * y se proyectan los bloques automáticamente.
 */
export class ActivarCronogramaDto {
  /**
   * Fecha de inicio tentativa del proyecto completo (incluyendo traslado).
   * Debe ser ISO 8601: "YYYY-MM-DD"
   */
  @IsNotEmpty({ message: 'La fecha de inicio es obligatoria.' })
  @IsDateString({}, { message: 'La fecha de inicio debe tener formato YYYY-MM-DD.' })
  fecha_inicio: string;

  /**
   * Fecha de fin tentativa del proyecto.
   * Debe ser posterior o igual a la fecha de inicio.
   */
  @IsNotEmpty({ message: 'La fecha de fin es obligatoria.' })
  @IsDateString({}, { message: 'La fecha de fin debe tener formato YYYY-MM-DD.' })
  fecha_fin: string;

  /**
   * URL del sustento documental (acta / requerimiento) cargado como PDF.
   * Se obtiene después de subir el archivo al storage y recibir la URL.
   */
  @IsNotEmpty({ message: 'El sustento documental es obligatorio.' })
  @IsString()
  sustento_doc_url: string;

  /**
   * Nombre original del archivo PDF para mostrar en la UI.
   */
  @IsNotEmpty({ message: 'El nombre del documento es obligatorio.' })
  @IsString()
  sustento_doc_nombre: string;

  /** Días de traslado para este proyecto (opcional; si no se envía, usa la sede). */
  @IsOptional()
  @IsInt({ message: 'dias_traslado debe ser un número entero.' })
  @Min(0, { message: 'dias_traslado no puede ser negativo.' })
  dias_traslado?: number;

  /** Días de inducción para este proyecto (opcional; si no se envía, usa la sede). */
  @IsOptional()
  @IsInt({ message: 'dias_induccion debe ser un número entero.' })
  @Min(0, { message: 'dias_induccion no puede ser negativo.' })
  dias_induccion?: number;
}