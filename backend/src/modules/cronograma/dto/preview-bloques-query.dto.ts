import { IsDateString, IsNotEmpty, IsUUID } from 'class-validator';

/**
 * Query params para calcular el preview de bloques sin persistir.
 * El frontend llama este endpoint en tiempo real al cambiar sede o fecha_inicio.
 *
 * GET /cronograma/proyectos/:proyectoId/preview-bloques
 *      ?sede_id=<uuid>&fecha_inicio=YYYY-MM-DD
 */
export class PreviewBloquesQueryDto {
  @IsNotEmpty({ message: 'El ID de sede es obligatorio.' })
  @IsUUID('4', { message: 'sede_id debe ser un UUID válido.' })
  sede_id: string;

  @IsNotEmpty({ message: 'La fecha de inicio es obligatoria.' })
  @IsDateString({}, { message: 'fecha_inicio debe tener formato YYYY-MM-DD.' })
  fecha_inicio: string;

  @IsNotEmpty({ message: 'La fecha de fin es obligatoria.' })
  @IsDateString({}, { message: 'fecha_fin debe tener formato YYYY-MM-DD.' })
  fecha_fin: string;
}